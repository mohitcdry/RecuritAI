"""The whole path from job to dashboard, with made-up AI answers but a real database, voice and matching."""

import re
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from docx import Document
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app import decisions, interview, main, providers, talent, talent_pool, worker
from app.auth import NewUser, create_user
from app.db import engine
from app.interview import Questions, Reply
from app.models import Interview, Turn
from app.screening import Education, Experience, Explanation, Parsed

PASSWORD = "a long password"
JOB = {
    "title": "Junior Data Analyst",
    "department": "Finance",
    "description": "Clean sales data, write SQL and build Power BI reports.",
    "essential_skills": ["SQL", "Python"],
    "min_years": 1,
    "invite_score": 60,
}


def test_models_match_the_migrations():
    command.check(Config("alembic.ini"))


def test_health_reports_a_missing_database(monkeypatch):
    monkeypatch.setattr(main, "engine", create_engine("postgresql+psycopg://nobody@127.0.0.1:1/none"))
    with pytest.raises(main.HTTPException) as error:
        main.health()
    assert error.value.status_code == 503


def chat(job, instructions, data, shape, *, is_real, live=False):
    """Stands in for the language models and writes down what they would have seen."""
    seen.append((job, data, is_real))
    if shape is Parsed:
        return Parsed(
            skills=["SQL", "Python"],
            experience=[Experience(title="Data Assistant", company="Bluepeak", start="2024-01", summary="Reports in SQL")],
            education=[Education(degree="BSc Computing", institution="Hillview College")],
        )
    if shape is Explanation:
        return Explanation(explanation="The candidate has both skills.")
    if shape is Questions:
        return Questions(questions=["How did you use SQL?", "What did you automate with Python?"])
    if shape is Reply:
        return Reply(lead_in="I see.", follow_up="What was the result?" if "mistake" in data else None)
    number_of_answers = data.count("'number'")
    mark = {"mark": 4, "quote": "I fixed it"}
    rows = [{"number": n + 1, "relevance": mark, "evidence": mark, "clarity": mark} for n in range(number_of_answers)]
    return decisions.Marks(answers=rows, summary="Good examples.")


seen = []


def run_worker():
    worker.app.run_worker(wait=False, install_signal_handlers=False, listen_notify=False)
    worker.app.open()  # the worker closed the connection that the API part of the test uses


@pytest.fixture(scope="module")
def staff():
    with Session(engine) as db:
        for role in ("recruiter", "admin", "hiring_manager"):
            create_user(db, NewUser(name=role, email=f"{role}@test.local", password=PASSWORD, role=role))
        create_user(db, NewUser(name="Other", email="other@test.local", password=PASSWORD, role="hiring_manager"))
        db.commit()
    with TestClient(main.app):  # opens the queue

        def sign_in(name):
            client = TestClient(main.app)
            assert client.post("/api/login", json={"email": f"{name}@test.local", "password": PASSWORD}).status_code == 200
            return client

        yield {name: sign_in(name) for name in ("recruiter", "admin", "hiring_manager", "other")}


def resume_file(folder, name="Sita Gurung"):
    document = Document()
    document.add_paragraph(name)
    document.add_paragraph("sita.g@mail.test, 9841202345")
    document.add_paragraph("Data Assistant at Bluepeak since 2024. SQL and Python every day, weekly reports for the sales team in Kathmandu.")
    path = Path(folder) / "cv.docx"
    document.save(path)
    return ("files", (path.name, path.read_bytes()))


def test_login_and_roles(staff):
    nobody = TestClient(main.app)
    assert nobody.post("/api/login", json={"email": "admin@test.local", "password": "wrong"}).status_code == 401
    for path in ("/api/me", "/api/users", "/api/audit", "/api/jobs", "/api/applications", "/api/reports", "/api/dashboard"):
        assert nobody.get(path).status_code == 401, path
    for name, path in [("recruiter", "/api/users"), ("recruiter", "/api/audit"), ("hiring_manager", "/api/jobs"),
                       ("hiring_manager", "/api/dashboard"), ("hiring_manager", "/api/applications"), ("admin", "/api/reports")]:
        assert staff[name].get(path).status_code == 403, (name, path)
    assert staff["admin"].patch(f"/api/users/{staff['admin'].get('/api/me').json()['id']}", json={"active": False}).status_code == 400


def test_login_is_blocked_after_ten_wrong_passwords(staff):
    client = TestClient(main.app)
    codes = [client.post("/api/login", json={"email": "guess@test.local", "password": "x"}).status_code for _ in range(11)]
    assert codes == [401] * 10 + [429]


def test_job_to_dashboard(staff, monkeypatch, tmp_path):
    recruiter, manager = staff["recruiter"], staff["hiring_manager"]
    monkeypatch.setattr(providers, "chat", chat)
    mails = []
    monkeypatch.setattr("app.outreach.send_email", lambda to, subject, body: mails.append((to, body)) or True)
    monkeypatch.setattr(interview, "FIX_SECONDS", 0)

    # Job and resume
    managers = {m["name"]: m["id"] for m in recruiter.get("/api/hiring-managers").json()}
    job = recruiter.post("/api/jobs", json=JOB | {"hiring_manager_id": managers["hiring_manager"]}).json()
    bad = ("files", ("notes.pdf", b"not a pdf"))
    upload = recruiter.post(f"/api/jobs/{job['id']}/resumes", files=[resume_file(tmp_path), bad]).json()
    assert upload["added"] == 1 and "notes.pdf" in upload["problems"][0]
    run_worker()
    [row] = recruiter.get(f"/api/applications?job_id={job['id']}").json()
    assert (row["candidate"], row["resume_status"], row["essential"]) == ("Sita Gurung", "done", [2, 2])
    assert row["score"] > 60
    detail = recruiter.get(f"/api/applications/{row['id']}").json()
    assert detail["candidate"]["email"] == "sita.g@mail.test" and detail["explanation"]
    assert sum(detail["score_parts"]["marks"].values()) == detail["score"]
    for _, data, is_real in seen:  # nothing personal left the server, and real is the default
        assert is_real and not re.search(r"sita|gurung|9841", data, re.I)
    assert "Hillview" not in str([data for name, data, _ in seen if name == "explain"])

    # Correcting the details scores again
    parsed = detail["resume"]["parsed"] | {"skills": ["Excel"], "experience": []}
    assert recruiter.put(f"/api/applications/{row['id']}/details", json={"name": "Sita Gurung", "email": "sita.g@mail.test", "parsed": parsed}).status_code == 200
    assert recruiter.get(f"/api/applications/{row['id']}").json()["score_parts"]["essential_found"] == []
    recruiter.put(f"/api/applications/{row['id']}/details", json={"name": "Sita Gurung", "email": "sita.g@mail.test", "parsed": detail["resume"]["parsed"]})
    assert manager.get(f"/api/applications/{row['id']}").status_code == 404  # no interview yet

    # Invite
    first = recruiter.post(f"/api/applications/{row['id']}/invite").json()["link"].rsplit("/", 1)[1]
    [invite] = [recruiter.post(f"/api/applications/{row['id']}/invite").json()]
    token = invite["link"].rsplit("/", 1)[1]
    assert mails[-1][0] == "sita.g@mail.test" and token in mails[-1][1]
    assert recruiter.post(f"/api/jobs/{job['id']}/invite-all").json() == []
    run_worker()

    # Interview
    person, stranger = TestClient(main.app), TestClient(main.app)
    assert person.get(f"/api/interview/{first}").status_code == 404  # replaced by the second invite
    url = f"/api/interview/{token}"
    assert person.get(url).json()["state"] == "new" and person.get(url).json()["contact"] == "recruiter@test.local"
    state = person.post(f"{url}/start").json()
    assert state["question_count"] == 5 and state["state"] == "running"
    assert stranger.get(url).json()["state"] == "other_browser"
    assert stranger.post(f"{url}/answer", data={"turn_id": state["turn"]["id"], "text": "hi"}).status_code == 403
    assert stranger.get(f"{url}/speech/{state['turn']['id']}/text").status_code == 404
    voice = person.get(f"{url}/speech/{state['turn']['id']}/text")
    assert voice.status_code == 200 and voice.content[:4] == b"RIFF"
    assert person.post(f"{url}/answer", data={"turn_id": state["turn"]["id"], "text": " ... "}).status_code == 422

    # The first answer is spoken: our own voice reads it and the offline speech to text hears it
    spoken = providers.speak("I found a mistake in the sales table. I fixed it and told my manager.").read_bytes()
    first_turn = state["turn"]["id"]
    assert not state["clock_runs"] and state["seconds_left"] == 600
    assert person.post(f"{url}/ready", data={"turn_id": first_turn}).json()["clock_runs"]
    answer = person.post(f"{url}/answer", data={"turn_id": first_turn}, files={"audio": ("answer", spoken, "audio/wav")})
    state = answer.json()
    assert state["heard"]["turn_id"] == first_turn and "mistake" in state["heard"]["text"].lower() and not state["clock_runs"]
    fixed = "I found a mistake in the sales table. I fixed it and told my manager Gita."
    assert stranger.post(f"{url}/correct", data={"turn_id": first_turn, "text": fixed}).status_code == 403
    assert person.post(f"{url}/correct", data={"turn_id": first_turn, "text": fixed}).json()["heard"]["text"] == fixed
    assert answer.status_code == 200 and state["turn"]["text"] == "What was the result?"
    again = person.post(f"{url}/answer", data={"turn_id": first_turn, "text": "sent twice"}).json()
    assert again["turn"]["id"] == state["turn"]["id"]
    held, speak = [], providers.speak
    monkeypatch.setattr(providers, "speak", lambda *args: held.append(engine.pool.checkedout()) or speak(*args))
    questions = []
    while state["state"] == "running":
        questions.append(state["turn"]["text"])
        state = person.post(f"{url}/answer", data={"turn_id": state["turn"]["id"], "text": "It was wrong. I fixed it."}).json()
        assert person.post(f"{url}/correct", data={"turn_id": first_turn, "text": "too late"}).status_code == 409
    assert held and not any(held)  # no database connection is kept while a voice is made
    assert questions[-2:] == ["How did you use SQL?", "What did you automate with Python?"]
    assert state["turn"]["text"] == interview.CLOSING
    assert person.get(url).json()["state"] == "done"
    assert person.post(f"{url}/answer", data={"turn_id": 1, "text": "more"}).status_code == 409
    with Session(engine) as db:
        heard = db.get(Turn, first_turn)
        assert heard.answer == fixed and "mistake" in heard.heard.lower() and Path(heard.audio_path).exists()

    # Report
    run_worker()
    report = recruiter.get(f"/api/applications/{row['id']}").json()["interview"]
    assert (report["report_status"], report["score"], report["suggestion"]) == ("done", 80, "report_to_recruiter")
    assert len(report["answers"]) == 5 and report["answers"][0]["follow_up"] == "What was the result?"
    assert (report["answered"], report["planned"], report["not_asked"]) == (5, 5, [])
    assert report["answers"][0]["corrected"] and report["answers"][0]["answer"] == fixed
    assert report["answers"][0]["follow_up_answer"] == "It was wrong. I fixed it."
    assert all(is_real for name, _, is_real in seen if name in ("report", "follow_up"))
    assert {to for to, _ in mails[-2:]} == {"recruiter@test.local", "hiring_manager@test.local"} and "Sita" not in str(mails[-2:])

    # Hiring manager reads and comments, only on their own jobs
    seen_by_manager = manager.get(f"/api/applications/{row['id']}").json()
    assert seen_by_manager["candidate"]["email"] == "sita.g@mail.test" and seen_by_manager["score"] == row["score"]
    page = manager.get(f"/api/applications/{row['id']}/resume/page").json()
    assert page["kind"] == "word" and page["blocks"][0] == {"kind": "text", "text": "Sita Gurung"}
    assert "Sita%20Gurung%20resume.docx" in manager.get(f"/api/applications/{row['id']}/resume").headers["content-disposition"]
    for path in ("resume", "resume/page"):
        assert staff["other"].get(f"/api/applications/{row['id']}/{path}").status_code == 404
        assert staff["admin"].get(f"/api/applications/{row['id']}/{path}").status_code == 403
    assert manager.post(f"/api/applications/{row['id']}/comments", json={"text": "Good fit", "recommend": "yes"}).status_code == 201
    [note] = manager.get(f"/api/applications/{row['id']}").json()["comments"]
    assert recruiter.put(f"/api/comments/{note['id']}", json={"text": "no"}).status_code == 404  # not their comment
    assert manager.put(f"/api/comments/{note['id']}", json={"text": "Not now", "recommend": "no"}).status_code == 200
    [note] = recruiter.get(f"/api/applications/{row['id']}").json()["comments"]
    assert (note["text"], note["recommend"], note["edited"], note["mine"]) == ("Not now", "no", True, False)
    assert manager.delete(f"/api/comments/{note['id']}").status_code == 204
    [line] = manager.get("/api/reports").json()
    assert line["averages"] == {"relevance": 4, "evidence": 4, "clarity": 4} and line["commented"] is False
    assert manager.post(f"/api/applications/{row['id']}/decision", json={"decision": "hired"}).status_code == 403
    assert staff["other"].get(f"/api/applications/{row['id']}").status_code == 404
    assert staff["other"].get("/api/reports").json() == []

    # Decision
    decide = lambda **body: recruiter.post(f"/api/applications/{row['id']}/decision", json=body).status_code
    assert decide(decision="rejected") == 400  # an override without a reason
    assert decide(decision="rejected", reason="Not free until summer") == 201
    assert decide(decision="hired") == 201
    tell = lambda **body: recruiter.post(f"/api/applications/{row['id']}/tell", json=body).json()
    assert recruiter.get(f"/api/applications?job_id={job['id']}").json()[0]["told"] is False
    assert tell(text="Dear Sita,\n<b>Welcome</b>") == {"emailed": True} and "&lt;b&gt;" in mails[-1][1]
    assert recruiter.get(f"/api/applications?job_id={job['id']}").json()[0]["told"] is True
    assert recruiter.delete(f"/api/jobs/{job['id']}").status_code == 400  # it has a resume

    # Dashboard
    numbers = recruiter.get(f"/api/dashboard?job_id={job['id']}&department=Finance&days=30").json()
    wanted = {"open_jobs": 1, "resumes": 1, "above_invite_score": 1, "invited": 1, "interviewed": 1, "shortlisted": 1,
              "hired": 1, "overridden": 0, "report_to_recruiter": 1, "days_to_hire": 0.0}
    assert {key: numbers[key] for key in wanted} == wanted
    assert numbers["gender"] == [{"group": None, "resumes": 1, "invited": 1, "rate": 1.0, "ratio": None, "ok": None}]
    actions = {entry["action"] for entry in staff["admin"].get("/api/audit").json()}
    assert {"job created", "consent given, interview started", "decision made", "resume opened", "resume downloaded", "signed in",
            "sign-in failed"} <= actions
    [made] = staff["admin"].get("/api/audit?action=resume downloaded").json()
    assert (made["user"], made["subject"]) == ("hiring_manager", "Sita Gurung, Junior Data Analyst")
    assert staff["admin"].get("/api/audit?until=2020-01-01T00:00:00Z").json() == []

    # Old recordings go, and deleting a person removes everything
    with Session(engine) as db:
        turn = db.get(Turn, first_turn)
        recording = Path(turn.audio_path)
        turn.answered_at = text("now() - interval '31 days'")
        db.commit()
    interview.delete_old_audio(0)
    assert not recording.exists()
    candidate = detail["candidate"]["id"]
    assert recruiter.delete(f"/api/candidates/{candidate}").status_code == 204
    with Session(engine) as db:
        assert db.query(Interview).count() == 0 and db.query(Turn).count() == 0
    assert not list((providers.STORAGE / "resumes").iterdir())
    [made] = staff["admin"].get("/api/audit?action=resume downloaded").json()
    assert made["subject"].endswith("(deleted)")
    assert recruiter.delete(f"/api/jobs/{job['id']}").status_code == 204


def test_the_same_person_is_invited_once(staff, monkeypatch, tmp_path):
    monkeypatch.setattr(providers, "chat", chat)
    recruiter = staff["recruiter"]
    job = recruiter.post("/api/jobs", json=JOB).json()
    for _ in range(2):
        recruiter.post(f"/api/jobs/{job['id']}/resumes", files=[resume_file(tmp_path)])
    run_worker()
    rows = sorted(recruiter.get(f"/api/applications?job_id={job['id']}").json(), key=lambda r: r["id"])
    assert [r["duplicate"] for r in rows] == [False, True] and [r["ready"] for r in rows] == [True, False]
    assert recruiter.get(f"/api/applications/{rows[1]['id']}").json()["same_person"] == [rows[0]["id"]]
    assert [i["application_id"] for i in recruiter.post(f"/api/jobs/{job['id']}/invite-all").json()] == [rows[0]["id"]]
    assert recruiter.post(f"/api/jobs/{job['id']}/invite-all").json() == []
    for row in rows:
        recruiter.delete(f"/api/candidates/{recruiter.get(f'/api/applications/{row['id']}').json()['candidate']['id']}")


def test_a_failed_invite_email_is_sent_again(staff, monkeypatch, tmp_path):
    monkeypatch.setattr(providers, "chat", chat)
    mails, works = [], []
    monkeypatch.setattr("app.outreach.send_email", lambda to, subject, body: bool(works) and not mails.append(body))
    recruiter = staff["recruiter"]
    job = recruiter.post("/api/jobs", json=JOB).json()
    recruiter.post(f"/api/jobs/{job['id']}/resumes", files=[resume_file(tmp_path)])
    run_worker()
    row = lambda: recruiter.get(f"/api/applications?job_id={job['id']}").json()[0]
    again = lambda: recruiter.post(f"/api/jobs/{job['id']}/invite-all?again=true").json()
    assert not row()["email_failed"] and again() == []  # nobody was invited yet
    [first] = recruiter.post(f"/api/jobs/{job['id']}/invite-all").json()
    assert not first["emailed"] and row()["email_failed"] and recruiter.get(f"/api/applications/{row()['id']}").json()["email_failed"]
    works.append(True)
    [second] = again()
    assert second["emailed"] and second["link"] in mails[0] and not row()["email_failed"] and again() == []
    opened = [TestClient(main.app).get(f"/api/interview/{one['link'].rsplit('/', 1)[1]}").status_code for one in (first, second)]
    assert opened == [404, 200]
    recruiter.delete(f"/api/candidates/{recruiter.get(f'/api/applications/{row()['id']}').json()['candidate']['id']}")


def test_own_password_and_reset_link(staff, monkeypatch):
    mails = []
    monkeypatch.setattr("app.outreach.send_email", lambda to, subject, body: mails.append((to, body)) or True)
    admin, new = staff["admin"], TestClient(main.app)
    made = admin.post("/api/users", json={"name": "New", "email": "new@test.local", "password": PASSWORD, "role": "recruiter"}).json()
    sign_in = lambda password: new.post("/api/login", json={"email": "new@test.local", "password": password}).status_code
    assert made["must_change_password"] and sign_in(PASSWORD) == 200
    assert new.get("/api/jobs").status_code == 403  # the admin knows this password, so it only opens the change page
    change = lambda **body: new.post("/api/me/password", json=body).status_code
    assert change(current="wrong", password="my own password") == 400 and change(current=PASSWORD, password=PASSWORD) == 400
    assert change(current=PASSWORD, password="my own password") == 200 and new.get("/api/jobs").status_code == 200

    assert new.post("/api/forgot", json={"email": "nobody@test.local"}).status_code == 204 and not mails
    assert new.post("/api/forgot", json={"email": "New@test.local"}).status_code == 204
    token = re.search(r"/reset/([\w-]+)", mails[-1][1])[1]
    reset = lambda: new.post("/api/reset", json={"token": token, "password": "another password"}).status_code
    assert reset() == 204 and reset() == 400  # works once
    assert new.get("/api/me").status_code == 401 and sign_in("another password") == 200
    assert admin.patch(f"/api/users/{made['id']}", json={"email": "admin@test.local"}).status_code == 409
    assert admin.patch(f"/api/users/{made['id']}", json={"name": "Newer"}).json()["name"] == "Newer"
    assert staff["recruiter"].put("/api/company", json={"name": "X"}).status_code == 403
    assert admin.put("/api/company", json={"name": "Acme", "contact_email": "hr@acme.test", "reply_days": 5}).status_code == 200
    assert TestClient(main.app).get("/api/company").json() == {"name": "Acme", "contact_email": "hr@acme.test", "reply_days": 5}


def test_talent_pool_without_any_ai(staff, monkeypatch):
    """With no keys the app still ranks people, and marks their resumes for a manual look."""
    recruiter = staff["recruiter"]

    class Pool(TestClient):
        def __init__(self, **_):
            super().__init__(talent_pool.app)

    monkeypatch.setattr(talent.httpx2, "Client", Pool)
    job = recruiter.post("/api/jobs", json=JOB | {"invite_score": 50}).json()
    assert recruiter.post(f"/api/jobs/{job['id']}/import").json() == {"added": 20}
    assert recruiter.post(f"/api/jobs/{job['id']}/import").json() == {"added": 0}
    run_worker()
    rows = recruiter.get(f"/api/applications?job_id={job['id']}").json()
    assert len(rows) == 20 and all(row["resume_status"] == "needs_look" and row["score"] is not None for row in rows)
    assert rows[0]["score"] >= rows[-1]["score"] and rows[0]["essential"] == [2, 2]
    numbers = recruiter.get(f"/api/dashboard?job_id={job['id']}").json()
    assert [g["group"] for g in numbers["gender"]] == ["woman", "man", "other", None]
    assert numbers["gender"][2]["resumes"] is None  # only one person


def test_human_interview_and_expired_link(staff, monkeypatch):
    recruiter = staff["recruiter"]
    [first, second, *_] = [r["id"] for r in recruiter.get("/api/applications").json() if r["stage"] == "not_invited"]
    link = recruiter.post(f"/api/applications/{first}/invite").json()
    assert link["emailed"] is False  # example.com
    person = TestClient(main.app)
    url = f"/api/interview/{link['link'].rsplit('/', 1)[1]}"
    assert person.post(f"{url}/human").json()["state"] == "human_requested"
    assert person.post(f"{url}/start").status_code == 409
    assert person.post(f"{url}/human/undo").json()["state"] == "new"
    assert person.post(f"{url}/human").json()["can_undo"]
    plan = lambda **body: recruiter.put(f"/api/applications/{first}/human", json=body)
    assert plan(at="2027-01-05T10:00:00+05:45").json() == {"emailed": False}
    assert person.post(f"{url}/human/undo").status_code == 409 and person.get(url).json()["human_at"]
    assert plan(done=True).status_code == 400 and plan(done=True, notes="Good talk").status_code == 200
    assert recruiter.get(f"/api/applications/{first}").json()["stage"] == "human_done"
    assert recruiter.put(f"/api/applications/{second}/human", json={}).status_code == 400
    url = f"/api/interview/{recruiter.post(f'/api/applications/{second}/invite').json()['link'].rsplit('/', 1)[1]}"
    with engine.begin() as connection:
        connection.execute(text("UPDATE interviews SET expires_at = now() - interval '1 minute' WHERE application_id = :id"), {"id": second})
    assert person.get(url).status_code == 404
