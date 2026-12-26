import html
import logging
import os
import secrets
from datetime import UTC, datetime, timedelta

import httpx2
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit import log
from app.auth import missing, require, sha256
from app.db import get_db
from app.interview import plan_interview
from app.models import Application, Interview, Job, User
from app.talent import interview_files

router = APIRouter(prefix="/api")
SITE = os.environ.get("APP_BASE_URL", "http://localhost:5173").rstrip("/")
LINK_DAYS = 7


def send_email(to: str | None, subject: str, body: str) -> bool:
    """Returns False when the email could not be sent, so the caller can say so."""
    key, sender = os.environ.get("BREVO_API_KEY"), os.environ.get("MAIL_FROM")
    # Made-up people use example.com. Mail there bounces and would hurt our sender name.
    if not (key and sender and to) or to.endswith("@example.com"):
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
    sent = send_email(
        application.candidate.email,
        f"Your interview for {job.title}",
        f"<p>Hello {html.escape(application.candidate.name)},</p>"
        f"<p>We would like to invite you to an interview for {html.escape(job.title)}.</p>"
        f"<p>It is a {job.interview_minutes} minute spoken interview in English with an AI interviewer. "
        "You need a microphone and a quiet place. You can also ask for a human interview on the first page.</p>"
        f'<p><a href="{link}">Open your interview</a></p>'
        f"<p>The link is only for you. It works once and expires after {LINK_DAYS} days.</p>",
    )
    return {"application_id": application.id, "candidate": application.candidate.name, "link": link, "emailed": sent}


@router.post("/applications/{application_id}/invite")
def invite_one(application_id: int, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    return invite(db, user, db.get(Application, application_id) or missing("application"))


@router.post("/jobs/{job_id}/invite-all")
def invite_all(job_id: int, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    """Invites everybody above the invite score who has no invite and no decision yet."""
    job = db.get(Job, job_id) or missing("job")
    query = select(Application).where(Application.job_id == job.id, Application.score > job.invite_score)
    waiting = [a for a in db.scalars(query).all() if not a.interview and not a.decisions]
    return [invite(db, user, application) for application in waiting]
