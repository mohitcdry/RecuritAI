"""The rules that need no database."""

import httpx2
import pytest

from app import providers
from app.decisions import FOLLOWS, Marks, build_report, missing_quotes, suggest
from app.models import Job
from app.reporting import fairness
from app.screening import Education, Experience, Parsed, education_marks, score, split_skills, years_of_experience
from app.main import plain_words
from app.talent import guess_name
from app.voice_test import wrong_words


class Answer(providers.BaseModel):
    word: str


@pytest.fixture
def calls(monkeypatch):
    """All keys are set, every provider fails, and the addresses called are written down."""
    called = []

    def post(url, **_):
        called.append(url)
        raise httpx2.ConnectError("no internet in tests")

    monkeypatch.setattr(providers.httpx2, "post", post)
    monkeypatch.setattr(providers.time, "sleep", lambda _: None)
    for key in ("GROQ_API_KEY", "OPENROUTER_API_KEY", "GEMINI_API_KEY", "NVIDIA_API_KEY"):
        monkeypatch.setenv(key, "test")
    return called


@pytest.mark.parametrize("job", ["parse", "explain", "questions", "report", "follow_up"])
def test_real_data_only_goes_to_groq(calls, job):
    with pytest.raises(providers.ProviderError):
        providers.chat(job, "", "", Answer, is_real=True)
    assert calls and all(url.startswith("https://api.groq.com/") for url in calls)


def test_made_up_data_may_use_the_free_models(calls):
    with pytest.raises(providers.ProviderError):
        providers.chat("parse", "", "", Answer, is_real=False, live=True)
    assert all("generativelanguage.googleapis.com" in url for url in calls[:3])
    assert all("nvidia.com" in url or "openrouter.ai" in url for url in calls[3:9])  # the six free fallbacks
    assert all(url.startswith("https://api.groq.com/") for url in calls[9:]) and len(calls) > 9


def test_answer_inside_a_code_block_and_a_bad_answer(monkeypatch):
    replies = iter(["sorry, no", '```json\n{"word": "yes"}\n```'])

    def post(url, **_):
        body = {"choices": [{"message": {"content": next(replies)}}]}
        return httpx2.Response(200, json=body, request=httpx2.Request("POST", url))

    monkeypatch.setattr(providers.httpx2, "post", post)
    monkeypatch.setenv("GROQ_API_KEY", "test")
    assert providers.chat("report", "", "", Answer, is_real=True).word == "yes"


def test_personal_details_are_removed():
    text = "Sita Gurung\nsita@mail.com, +977 984-1202345, 9841202345\nlinkedin.com/in/sita\nAnalyst 2021 - 2024, 03/2020 - 05/2021"
    safe = providers.remove_personal_details(text, "Sita Gurung")
    for secret in ("Sita", "Gurung", "mail.com", "984", "linkedin"):
        assert secret.lower() not in safe.lower()
    assert "2021 - 2024" in safe and "03/2020 - 05/2021" in safe


def test_skills_match_whole_words():
    assert split_skills(["Java", "C", "C++", "SQL"], "JavaScript, C++ and sql.") == (["C++", "SQL"], ["Java", "C"])
    assert split_skills(["FastAPI or Django", "Go or Rust"], "Django framework, good") == (["FastAPI or Django"], ["Go or Rust"])


def test_overlapping_jobs_count_once():
    jobs = [Experience(start="2020-01", end="2020-12"), Experience(start="2020-07", end="2021-06"), Experience(start=None)]
    assert years_of_experience(jobs) == 1.5


def test_score_adds_up():
    job = Job(essential_skills=["SQL", "Python"], preferred_skills=[], min_years=2)
    parsed = Parsed(
        experience=[Experience(start="2020-01", end="2020-12")],
        education=[Education(degree="BSc Computing")],
        certificates=["One"],
    )
    result = score(job, parsed, "SQL", 0.9)
    assert result["marks"] == {"essential": 22, "similarity": 25, "experience": 8, "education": 9, "preferred": 5}


@pytest.mark.parametrize(
    "degree, marks",
    [("BSc Statistics", 8), ("Master of Arts", 8), ("BBS", 8), ("BE Computer", 8), ("Diploma in IT", 5), ("SLC", 3), ("", 0)],
)
def test_education(degree, marks):
    assert education_marks(Parsed(education=[Education(degree=degree)])) == marks


@pytest.mark.parametrize(
    "points, band",
    [(100, "direct_hire"), (86, "direct_hire"), (85, "report_to_recruiter"), (71, "report_to_recruiter"),
     (70, "review"), (50, "review"), (49, "talent_pool"), (0, "talent_pool")],
)
def test_score_bands(points, band):
    assert suggest(points) == band and band in FOLLOWS


def marks(quote, value=4):
    one = {"mark": value, "quote": quote}
    return Marks.model_validate({"summary": "s", "answers": [{"number": 1, "relevance": one, "evidence": one, "clarity": one}]})


def test_report_checks_quotes_and_unanswered_questions():
    items = [{"number": 1, "question": "q", "follow_up": None, "answer": "I fixed the table, twice."},
             {"number": 2, "question": "q", "follow_up": None, "answer": ""}]
    report, total = build_report(items, marks("Fixed the table twice"), ended_early=False)
    assert total == 80 and missing_quotes(report) == 0  # the clock ran out, so question 2 does not count
    report, total = build_report(items, marks("I built a rocket"), ended_early=True)
    assert total == 40 and missing_quotes(report) == 3  # walked away, so question 2 counts as 0
    both = [items[0] | {"follow_up": "f", "follow_up_answer": "It took an hour."}]
    assert missing_quotes(build_report(both, marks("It took an hour"), False)[0]) == 0  # a quote may come from the follow-up
    with pytest.raises(ValueError):
        build_report([items[0], items[1] | {"answer": "yes"}], marks("yes"), False)


def test_four_fifths_rule():
    rows = [{"group": "woman", "resumes": 96, "invited": 24}, {"group": "man", "resumes": 126, "invited": 44},
            {"group": None, "resumes": 26, "invited": 6}]
    women, men, unknown = fairness(rows)
    assert round(women["ratio"], 2) == 0.72 and women["ok"] is False
    assert men["ok"] is True and unknown["ok"] is None
    assert fairness([{"group": "man", "resumes": 30, "invited": 0}])[0]["ok"] is None


def test_one_person_is_not_a_group():
    rows = [{"group": "woman", "resumes": 9, "invited": 3}, {"group": "man", "resumes": 8, "invited": 3}, {"group": "other", "resumes": 1, "invited": 1}]
    women, men, other = fairness(rows)
    assert women["ok"] and men["ok"]  # 1 of 1 used to count as 100% and made everybody else look unfair
    assert other == {"group": "other", "resumes": None, "invited": None, "rate": None, "ratio": None, "ok": None}


@pytest.mark.parametrize(
    "error, words",
    [({"loc": ("body", "core_questions"), "type": "too_long", "ctx": {"max_length": 3}}, "Core questions: at most 3."),
     ({"loc": ("body", "essential_skills", 0), "type": "string_too_short", "ctx": {"min_length": 1}}, "Essential skills: fill this in."),
     ({"loc": ("body", "password"), "type": "string_too_short", "ctx": {"min_length": 10}}, "Password: use at least 10 characters."),
     ({"loc": ("body", "email"), "type": "string_pattern_mismatch"}, "Email: this does not look right.")],
)
def test_error_messages_are_plain(error, words):
    assert plain_words(error) == words


def test_small_helpers():
    assert guess_name("\nMaya Tamang\nKathmandu") == "Maya Tamang"
    assert guess_name("Curriculum Vitae\nMaya") is None
    assert wrong_words("i like clean data".split(), "i like green data today".split()) == 2


def test_no_voice_for_a_question_that_is_already_answered(monkeypatch):
    monkeypatch.setattr(providers, "make_voice", lambda text: pytest.fail("a voice was made"))
    assert providers.speak("Nobody will hear these words.", lambda: False) is None


def test_the_processor_makes_the_voice_when_the_card_cannot(monkeypatch, tmp_path):
    class Voice:
        def __init__(self, gpu):
            self.gpu = gpu

        def create(self, text, **_):
            if self.gpu:
                raise RuntimeError("out of memory")
            return "processor", 24000

    monkeypatch.setattr(providers, "GPU_VOICE", tmp_path)
    monkeypatch.setattr(providers, "kokoro", Voice)
    assert providers.make_voice("Hello.") == ("processor", 24000)


def test_email_page_makes_text_safe():
    from app.outreach import email_page

    page = email_page("Hi", "<b>x</b>", facts=[("Job", "R&D")], button=("Open", "https://a.test/?a=1&b=2"), company="A <i>")
    assert "&lt;b&gt;x" in page and "R&amp;D" in page and "A &lt;i&gt;" in page and page.count("https://a.test/?a=1&amp;b=2") == 3
    assert "<b>" not in page and "RecuritAI" in email_page("Hi", "text").split("</h1>")[0]
