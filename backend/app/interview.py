"""The candidate's side. No login, only the secret link, which locks to one browser once the interview starts."""

import logging
import secrets
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import providers
from app.audit import log
from app.auth import HTTPS, sha256
from app.db import engine, get_db
from app.models import Application, Company, Interview, Turn, User
from app.providers import STORAGE
from app.screening import Parsed
from app.worker import app as queue

router = APIRouter(prefix="/api/interview/{token}")
PLAN = {5: {"core": 2, "resume": 1}, 10: {"core": 3, "resume": 2}}
KEEP_AUDIO_DAYS = 30
VOICE_SECONDS = 90  # the clock starts by itself when the browser never says that the voice has finished
FIX_SECONDS = 90  # how long the last spoken answer can be corrected before the report is written
MAX_AUDIO_BYTES = 10 * 1024 * 1024
AUDIO_TYPES = {"audio/webm": ".webm", "video/webm": ".webm", "audio/mp4": ".mp4", "audio/ogg": ".ogg", "audio/wav": ".wav"}
DEFAULT_CORE = [
    "Tell me about a piece of work you are proud of. What was your part in it?",
    "Tell me about a time something went wrong at work or in a project. What did you do?",
    "How do you make sure your work is correct before you hand it over?",
]
DEFAULT_RESUME = [
    "Which skill on your resume have you used the most, and how did you use it?",
    "What did you learn in your most recent job or project that would help you here?",
]
WELCOME = "Hello, and welcome. I am the AI interviewer. Take your time with each answer, and I will reply when you pause."
CLOSING = "That was the last question. Thank you for your time. A recruiter will read your answers and contact you."


class Questions(BaseModel):
    questions: list[str] = Field(min_length=1)


@queue.task(name="plan_interview", priority=10)
def plan_interview(interview_id: int):
    """Plans the questions and records the AI voice before the candidate arrives."""
    with Session(engine) as db:
        interview = db.get(Interview, interview_id)
        if not interview or interview.questions:
            return
        application = interview.application
        parsed = Parsed.model_validate(application.resume.parsed or {})
        wanted = PLAN[interview.minutes]["resume"]
        about_resume = []
        if parsed.experience or parsed.skills:
            facts = {
                "job": application.job.title,
                "job_skills": application.job.essential_skills,
                "work": [{"title": job.title, "summary": job.summary} for job in parsed.experience],
                "skills": parsed.skills,
            }
            try:
                answer = providers.chat(
                    "questions",
                    f"Write {wanted} interview questions about this person's own work, one or two short spoken sentences each. "
                    "Ask for concrete examples that matter for the job. Never ask about age, family, health, religion, "
                    "nationality or other private things. Speak to the person as 'you'.",
                    providers.remove_personal_details(str(facts), application.candidate.name),
                    Questions,
                    is_real=application.resume.is_real,
                )
                about_resume = [question.strip()[:400] for question in answer.questions if question.strip()][:wanted]
            except providers.ProviderError:
                logging.warning("Interview %s uses the standard resume questions", interview_id)
        db.refresh(interview)
        if not interview.questions:  # the candidate may have started in the meantime
            set_questions(interview, about_resume)
            db.commit()
        for text in [WELCOME, *interview.questions, CLOSING]:
            providers.speak(text)


def set_questions(interview, about_resume=()):
    plan = PLAN[interview.minutes]
    core = [*interview.application.job.core_questions, *DEFAULT_CORE][: plan["core"]]
    interview.questions = core + [*about_resume, *DEFAULT_RESUME][: plan["resume"]]


def find(token: str, db: Session = Depends(get_db)) -> Interview:
    # The row stays locked until the request ends, so a double click cannot answer twice.
    interview = db.scalar(select(Interview).where(Interview.token_hash == sha256(token)).with_for_update())
    if not interview or (not interview.consented_at and interview.expires_at < datetime.now(UTC)):
        raise HTTPException(404, "This link does not work any more. Ask the recruiter for a new one.")
    return interview


def cookie_name(interview):
    return f"interview_{interview.id}"


def is_this_browser(interview, request):
    return interview.browser_hash == sha256(request.cookies.get(cookie_name(interview), ""))


def running(request: Request, interview: Interview = Depends(find)) -> Interview:
    if not interview.consented_at or interview.completed_at:
        raise HTTPException(409, "This interview is not running")
    if not is_this_browser(interview, request):
        raise HTTPException(403, "This interview was started in another browser")
    return interview


def clock_start(turn):
    """The clock runs only while the candidate can answer, not while the AI thinks, makes its voice or speaks."""
    limit = turn.created_at + timedelta(seconds=VOICE_SECONDS)
    return min(turn.voice_ended_at or limit, limit)


def seconds_left(interview):
    now = datetime.now(UTC)
    turns = [turn for turn in interview.turns if turn.kind != "closing"]
    used = sum(max(0, ((turn.answered_at or now) - clock_start(turn)).total_seconds()) for turn in turns)
    return max(0, round(interview.minutes * 60 - used))


def last_heard(interview) -> Turn | None:
    """The newest answer, if it was spoken. The candidate may correct what speech to text made of it."""
    answered = [turn for turn in interview.turns if turn.answer]
    return answered[-1] if answered and answered[-1].audio_path else None


def can_correct(interview):
    if not interview.completed_at:
        return True
    in_time = datetime.now(UTC) - interview.completed_at < timedelta(seconds=FIX_SECONDS)
    return in_time and interview.report_status == "writing" and not interview.ended_early


def show(interview, request, db):
    job, company = interview.application.job, db.get(Company, 1)
    state = {
        "job_title": job.title,
        "minutes": interview.minutes,
        "keep_audio_days": KEEP_AUDIO_DAYS,
        "company": company.name,
        "contact": company.contact_email or db.get(User, job.created_by).email,
        "reply_days": company.reply_days,
    }
    heard = is_this_browser(interview, request) and can_correct(interview) and last_heard(interview)
    state["heard"] = {"turn_id": heard.id, "text": heard.answer} if heard else None
    if interview.completed_at:
        return state | {"state": "done"}
    if interview.human_requested_at:
        return state | {"state": "human_requested", "human_at": interview.human_at, "can_undo": can_undo(interview)}
    if not interview.consented_at:
        return state | {"state": "new"}
    if not is_this_browser(interview, request):
        return state | {"state": "other_browser"}
    turn = interview.turns[-1]
    return state | {
        "state": "running",
        "question_count": len(interview.questions),
        "seconds_left": seconds_left(interview),
        "clock_runs": clock_start(turn) <= datetime.now(UTC),
        "turn": {"id": turn.id, "number": turn.question_index + 1, "lead_in": turn.lead_in, "text": turn.text},
    }


@router.get("")
def read(request: Request, interview: Interview = Depends(find), db: Session = Depends(get_db)):
    return show(interview, request, db)


@router.post("/start")
def start(request: Request, response: Response, interview: Interview = Depends(find), db: Session = Depends(get_db)):
    """The candidate has agreed on the consent page. The clock starts now."""
    if interview.completed_at or interview.human_requested_at:
        raise HTTPException(409, "This interview cannot be started")
    if interview.consented_at:
        return show(interview, request, db)
    if not interview.questions:
        set_questions(interview)
    browser = secrets.token_urlsafe(32)
    interview.browser_hash, interview.consented_at = sha256(browser), datetime.now(UTC)
    interview.turns.append(Turn(kind="question", question_index=0, lead_in=WELCOME, text=interview.questions[0]))
    log(db, None, "consent given, interview started", f"application {interview.application_id}")
    db.commit()
    name = cookie_name(interview)
    response.set_cookie(name, browser, max_age=86400, httponly=True, samesite="lax", secure=HTTPS)
    request.cookies[name] = browser
    return show(interview, request, db)


@router.post("/ready")
def voice_ended(request: Request, turn_id: int = Form(), interview: Interview = Depends(running), db: Session = Depends(get_db)):
    """The browser has played the question, so the candidate's time starts."""
    turn = interview.turns[-1]
    if turn.id == turn_id and not turn.voice_ended_at:
        turn.voice_ended_at = datetime.now(UTC)
        db.commit()
    return show(interview, request, db)


@router.post("/correct")
def correct(
    request: Request,
    turn_id: int = Form(),
    text: str = Form(min_length=1, max_length=5000),
    interview: Interview = Depends(find),
    db: Session = Depends(get_db),
):
    """The candidate fixes what speech to text wrote. The first version is kept, and the report says so."""
    if not is_this_browser(interview, request):
        raise HTTPException(403, "This interview was started in another browser")
    turn = last_heard(interview)
    if not turn or turn.id != turn_id or not can_correct(interview):
        raise HTTPException(409, "This answer cannot be changed any more")
    if text.strip() and text.strip() != turn.answer:
        turn.heard, turn.answer = turn.heard or turn.answer, text.strip()
        db.commit()
    return show(interview, request, db)


@router.post("/human")
def ask_for_human(
    request: Request, background: BackgroundTasks, interview: Interview = Depends(find), db: Session = Depends(get_db)
):
    from app.outreach import SITE, email_page, send_email

    if interview.consented_at:
        raise HTTPException(409, "The interview has already started")
    if not interview.human_requested_at:
        interview.human_requested_at = datetime.now(UTC)
        log(db, None, "human interview requested", f"application {interview.application_id}")
        db.commit()
        job = interview.application.job
        background.add_task(
            send_email,
            db.get(User, job.created_by).email,
            f"A candidate asks for a human interview: {job.title}",
            email_page(
                "A candidate wants to talk to a person",
                f"A candidate for {job.title} asks for a human interview.",
                button=("Plan the interview", f"{SITE}/candidates/{interview.application_id}"),
            ),
        )
    return show(interview, request, db)


def can_undo(interview):
    return not interview.human_at and not interview.human_done_at


@router.post("/human/undo")
def take_back_human(request: Request, interview: Interview = Depends(find), db: Session = Depends(get_db)):
    if interview.human_requested_at and not can_undo(interview):
        raise HTTPException(409, "The recruiter has already planned your interview. Please contact them.")
    if interview.human_requested_at:
        interview.human_requested_at = None
        log(db, None, "human interview request taken back", f"application {interview.application_id}")
        db.commit()
    return show(interview, request, db)


class Reply(BaseModel):
    lead_in: str = Field(description="A neutral reaction of at most eight words. No praise and no judgement.")
    follow_up: str | None = Field(description="One short follow-up question, or null if the answer was clear and complete.")


def next_turn(interview: Interview, turn: Turn) -> Turn:
    left = seconds_left(interview)
    may_follow_up = interview.minutes == 10 and turn.kind == "question" and left > 90
    lead_in, follow_up = "Thank you.", None
    try:
        reply = providers.chat(
            "follow_up",
            "You are a calm, polite job interviewer in a spoken interview. React to the candidate's answer. "
            + ("" if may_follow_up else "Set follow_up to null. ")
            + "Never give marks, promises or hints about the result. Never ask about private life.",
            str({"job": interview.application.job.title, "question": turn.text, "answer": turn.answer}),
            Reply,
            is_real=True,  # a person is talking, even if the resume was made up
            live=True,
        )
        lead_in = reply.lead_in.strip()[:300] or lead_in
        follow_up = may_follow_up and reply.follow_up and reply.follow_up.strip()[:300]
    except providers.ProviderError:
        pass
    if follow_up:
        return Turn(kind="follow_up", question_index=turn.question_index, lead_in=lead_in, text=follow_up)
    following = turn.question_index + 1
    if following < len(interview.questions) and left > 0:
        return Turn(kind="question", question_index=following, lead_in=lead_in, text=interview.questions[following])
    return Turn(kind="closing", question_index=turn.question_index, lead_in=lead_in, text=CLOSING)


def finish(db, interview, early):
    from app.decisions import write_report

    interview.completed_at, interview.ended_early, interview.report_status = datetime.now(UTC), early, "writing"
    log(db, None, "interview finished", f"application {interview.application_id}", ended_early=early)
    db.commit()
    spoken = not early and last_heard(interview)
    write_report.configure(schedule_in={"seconds": FIX_SECONDS if spoken else 0}).defer(interview_id=interview.id)


@router.post("/answer")
def answer(
    request: Request,
    background: BackgroundTasks,
    turn_id: int = Form(),
    text: str | None = Form(None, max_length=5000),
    audio: UploadFile | None = File(None),
    interview: Interview = Depends(running),
    db: Session = Depends(get_db),
):
    arrived, turn = datetime.now(UTC), interview.turns[-1]
    if turn.id != turn_id:  # this answer already arrived
        return show(interview, request, db)
    path = None
    if audio:
        extension = AUDIO_TYPES.get((audio.content_type or "").split(";")[0])
        content = audio.file.read(MAX_AUDIO_BYTES + 1)
        if not extension or len(content) > MAX_AUDIO_BYTES:
            raise HTTPException(400, "This recording cannot be used. You can type your answer instead.")
        path = STORAGE / "recordings" / f"{uuid.uuid4()}{extension}"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        try:
            text = providers.transcribe(path)
        except providers.ProviderError:
            path.unlink()
            raise HTTPException(503, "I could not understand the recording. Please try again or type your answer.")
    if not text or not any(letter.isalnum() for letter in text):
        path and path.unlink()
        raise HTTPException(422, "I did not hear an answer. Please try again or type your answer.")
    turn.answer, turn.audio_path, turn.answered_at = text.strip(), path and str(path), arrived
    new = next_turn(interview, turn)
    interview.turns.append(new)
    db.flush()
    background.add_task(db.close)  # voices can wait in line for long, do not hold a connection for them
    for words in (new.lead_in, new.text):  # one after the other, so the question is ready when the first words end
        background.add_task(speak_for, new.id, words)
    if new.kind == "closing":
        said = {"id": new.id, "number": new.question_index + 1, "lead_in": new.lead_in, "text": new.text}
        finish(db, interview, early=False)
        return show(interview, request, db) | {"turn": said}
    db.commit()
    return show(interview, request, db)


@router.post("/end")
def end(request: Request, interview: Interview = Depends(running), db: Session = Depends(get_db)):
    finish(db, interview, early=True)
    return show(interview, request, db)


def speak_for(turn_id: int, words: str):
    def not_answered():
        with Session(engine) as db:
            return not db.scalar(select(Turn.answered_at).where(Turn.id == turn_id))

    return providers.speak(words, not_answered)


@router.get("/speech/{turn_id}/{part}")
def speech(turn_id: int, part: str, request: Request, token: str, db: Session = Depends(get_db)):
    interview = db.scalar(select(Interview).where(Interview.token_hash == sha256(token)))
    turn = db.get(Turn, turn_id)
    if not interview or not is_this_browser(interview, request) or not turn or turn.interview_id != interview.id:
        raise HTTPException(404, "This recording does not exist")
    text = turn.lead_in if part == "lead_in" else turn.text
    db.close()  # making the voice takes a second or two, do not hold a connection for it
    path = speak_for(turn_id, text)
    if not path:
        raise HTTPException(404, "This question is already answered")
    return FileResponse(path, media_type="audio/wav")


@queue.periodic(cron="0 * * * *")
@queue.task(name="delete_old_audio")
def delete_old_audio(timestamp: int):
    """Voice recordings go after 30 days. The transcript and score stay."""
    limit = datetime.now(UTC) - timedelta(days=KEEP_AUDIO_DAYS)
    with Session(engine) as db:
        for turn in db.scalars(select(Turn).where(Turn.audio_path.is_not(None), Turn.answered_at < limit)):
            Path(turn.audio_path).unlink(missing_ok=True)
            turn.audio_path = None
        db.commit()
    for path in (STORAGE / "speech").glob("*"):
        if path.stat().st_mtime < time.time() - KEEP_AUDIO_DAYS * 86400:
            path.unlink(missing_ok=True)
