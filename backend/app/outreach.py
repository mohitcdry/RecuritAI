import html
import logging
import os
import secrets
from datetime import UTC, datetime, timedelta

import httpx2
from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit import log
from app.auth import missing, require, sha256
from app.db import get_db
from app.interview import plan_interview
from app.jobs import ready_to_invite
from app.models import Application, Company, Interview, Job, User
from app.talent import interview_files

router = APIRouter(prefix="/api")
SITE = os.environ.get("APP_BASE_URL", "http://localhost:5173").rstrip("/")
LINK_DAYS = 7


def send_email(to: str | None, subject: str, body: str) -> bool:
    """Returns False when the email could not be sent, so the caller can say so."""
    key, sender = os.environ.get("BREVO_API_KEY"), os.environ.get("MAIL_FROM")
    # Made-up people use example.com and demo accounts demo.local. Mail there bounces and would hurt our sender name.
    if not (key and sender and to) or to.endswith(("@example.com", ".local")):
        return False
    message = {"sender": {"name": "RecuritAI", "email": sender}, "to": [{"email": to}], "subject": subject, "htmlContent": body}
    try:
        response = httpx2.post("https://api.brevo.com/v3/smtp/email", json=message, headers={"api-key": key}, timeout=15)
        response.raise_for_status()
        return True
    except httpx2.HTTPError as error:
        status = getattr(getattr(error, "response", None), "status_code", "")
        logging.warning("Email was not sent: %s %s", type(error).__name__, status)
        return False


def invite(db, user, application: Application):
    old = application.interview
    if old and old.completed_at:
        raise HTTPException(400, "This candidate has already done the interview")
    if application.decisions:
        raise HTTPException(400, "A decision has already been made for this candidate")
    old_files = interview_files(old) if old else []
    if old:
        db.delete(old)
        db.flush()
    token = secrets.token_urlsafe(32)
    job = application.job
    interview = Interview(
        application_id=application.id,
        token_hash=sha256(token),
        expires_at=datetime.now(UTC) + timedelta(days=LINK_DAYS),
        minutes=job.interview_minutes,
    )
    db.add(interview)
    log(db, user, "interview invite created", f"application {application.id}")
    db.commit()
    for path in old_files:
        os.path.exists(path) and os.remove(path)
    plan_interview.defer(interview_id=interview.id)
    link = f"{SITE}/interview/{token}"
    company = db.get(Company, 1)
    hiring = f" at {html.escape(company.name)}" if company.name else ""
    contact = html.escape(company.contact_email or user.email)
    sent = send_email(
        application.candidate.email,
        f"Your interview for {job.title}",
        f"<p>Hello {html.escape(application.candidate.name)},</p>"
        f"<p>We would like to invite you to an interview for {html.escape(job.title)}{hiring}.</p>"
        f"<p>It is a {job.interview_minutes} minute spoken interview in English with an AI interviewer. "
        "You need a microphone and a quiet place. You can also ask for a human interview on the first page.</p>"
        f'<p><a href="{link}">Open your interview</a></p>'
        f"<p>The link is only for you. It works once and expires after {LINK_DAYS} days.</p>"
        f"<p>Questions? Write to {contact}.</p>",
    )
    return {"application_id": application.id, "candidate": application.candidate.name, "link": link, "emailed": sent}


@router.post("/applications/{application_id}/invite")
def invite_one(application_id: int, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    return invite(db, user, db.get(Application, application_id) or missing("application"))


@router.post("/jobs/{job_id}/invite-all")
def invite_all(job_id: int, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    """Invites everybody above the invite score who has no invite and no decision yet. The same person only once."""
    job = db.get(Job, job_id) or missing("job")
    everybody = db.scalars(select(Application).where(Application.job_id == job.id)).all()
    return [invite(db, user, application) for application in ready_to_invite(everybody)]


class HumanInterview(BaseModel):
    at: AwareDatetime | None = None
    notes: str = Field("", max_length=5000)
    done: bool = False


@router.put("/applications/{application_id}/human")
def human_interview(
    application_id: int, body: HumanInterview, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)
):
    """Plans a human interview and emails the date, or writes down that it is done."""
    application = db.get(Application, application_id) or missing("application")
    interview = application.interview
    if not interview or not interview.human_requested_at:
        raise HTTPException(400, "This candidate did not ask for a human interview")
    if body.done and not body.notes.strip():
        raise HTTPException(400, "Write a few notes about the interview first")
    new_date = body.at and body.at != interview.human_at
    interview.human_at, interview.human_notes = body.at, body.notes.strip()
    if body.done and not interview.human_done_at:
        interview.human_done_at = datetime.now(UTC)
    log(db, user, "human interview done" if body.done else "human interview planned", f"application {application.id}")
    db.commit()
    if not new_date or body.done:
        return {"emailed": None}
    job = application.job
    sent = send_email(
        application.candidate.email,
        f"Your interview for {job.title}",
        f"<p>Hello {html.escape(application.candidate.name)},</p>"
        f"<p>Your interview with a person for {html.escape(job.title)} is on {body.at:%d %B %Y at %H:%M} ({body.at:%Z}).</p>"
        f"<p>Does this not suit you? Write to {html.escape(user.email)}.</p>",
    )
    return {"emailed": sent}


class Message(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    by_hand: bool = False


@router.post("/applications/{application_id}/tell")
def tell_decision(
    application_id: int, body: Message, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)
):
    """Sends the message about the last decision, or writes down that the recruiter told the candidate in another way."""
    application = db.get(Application, application_id) or missing("application")
    if not application.decisions:
        raise HTTPException(400, "There is no decision yet")
    emailed = not body.by_hand and send_email(
        application.candidate.email,
        f"Your application for {application.job.title}",
        "".join(f"<p>{html.escape(part)}</p>" for part in body.text.splitlines() if part.strip()),
    )
    if emailed or body.by_hand:
        application.decisions[-1].told_at = datetime.now(UTC)
        log(db, user, "candidate told about the decision", f"application {application.id}", by_email=emailed)
        db.commit()
    return {"emailed": emailed}
