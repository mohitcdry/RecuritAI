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
from app.jobs import NO_MAIL, email_failed, ready_to_invite
from app.models import Application, Company, Interview, Job, User
from app.talent import interview_files

router = APIRouter(prefix="/api")
SITE = os.environ.get("APP_BASE_URL", "http://localhost:5173").rstrip("/")
LINK_DAYS = 7


def send_email(to: str | None, subject: str, body: str) -> bool:
    """Returns False when the email could not be sent, so the caller can say so."""
    key, sender = os.environ.get("BREVO_API_KEY"), os.environ.get("MAIL_FROM")
    if not (key and sender and to) or to.endswith(NO_MAIL):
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


def email_page(heading, *lines, facts=(), button=None, after=(), company="") -> str:
    """The one look for every email. Pass plain text, it is made safe here. Mail programs only understand tables and inline styles."""
    safe, name = html.escape, html.escape(company or "RecuritAI")
    text = lambda line, style: f'<p style="margin:0 0 14px;{style}">{safe(line)}</p>'
    rows = "".join(
        f'<tr><td style="padding:8px 16px;color:#4c5d63">{safe(label)}</td>'
        f'<td style="padding:8px 16px;font-weight:600">{safe(value)}</td></tr>'
        for label, value in facts
    )
    parts = [f'<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3">{safe(heading)}</h1>']
    parts += [text(line, "") for line in lines]
    if rows:
        parts.append(
            '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
            f'style="margin:6px 0 20px;background:#e6f0f0;border-radius:8px;font-size:15px">{rows}</table>'
        )
    if button:
        words, link = safe(button[0]), safe(button[1])
        parts.append(
            '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 14px"><tr>'
            '<td style="background:#0f5e63;border-radius:8px">'
            f'<a href="{link}" style="display:inline-block;padding:13px 26px;color:#ffffff;font-weight:600;text-decoration:none">{words}</a>'
            "</td></tr></table>"
            '<p style="margin:0 0 20px;font-size:13px;color:#4c5d63">The button does not work? Copy this link: '
            f'<a href="{link}" style="color:#0f5e63;word-break:break-all">{link}</a></p>'
        )
    parts += [text(line, "font-size:14px;color:#4c5d63") for line in after]
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
        '<body style="margin:0;background:#f6f8f8">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8f8"><tr><td align="center" style="padding:24px 12px">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #dce3e4;'
        'border-radius:12px;font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#16252a">'
        f'<tr><td style="padding:18px 28px;background:#0f5e63;border-radius:11px 11px 0 0;color:#ffffff;font-size:18px;font-weight:600">{name}</td></tr>'
        f'<tr><td style="padding:28px 28px 14px">{"".join(parts)}</td></tr>'
        '<tr><td style="padding:14px 28px;border-top:1px solid #dce3e4;font-size:12px;color:#4c5d63">'
        "This email was sent with RecuritAI.</td></tr>"
        "</table></td></tr></table></body></html>"
    )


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
    hiring = f" at {company.name}" if company.name else ""
    sent = send_email(
        application.candidate.email,
        f"Your interview for {job.title}",
        email_page(
            "You are invited to an interview",
            f"Hello {application.candidate.name},",
            f"We would like to invite you to an interview for {job.title}{hiring}.",
            facts=[
                ("Job", job.title),
                ("Interview", "Spoken, in English, with an AI interviewer"),
                ("Length", f"{job.interview_minutes} minutes"),
                ("Open until", f"{interview.expires_at:%d %B %Y}"),
            ],
            button=("Open your interview", link),
            after=[
                "You need a microphone and a quiet place. Headphones help.",
                "Would you like to talk to a person instead? You can ask for that on the first page.",
                "The link is only for you and works once.",
                f"Questions? Write to {company.contact_email or user.email}.",
            ],
            company=company.name,
        ),
    )
    if sent:
        interview.emailed_at = datetime.now(UTC)
        db.commit()
    return {"application_id": application.id, "candidate": application.candidate.name, "link": link, "emailed": sent}


@router.post("/applications/{application_id}/invite")
def invite_one(application_id: int, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    return invite(db, user, db.get(Application, application_id) or missing("application"))


@router.post("/jobs/{job_id}/invite-all")
def invite_all(job_id: int, again: bool = False, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    """Invites everybody above the invite score who has no invite and no decision yet. The same person only once.
    With `again` it invites the people whose invite email could not be sent."""
    job = db.get(Job, job_id) or missing("job")
    everybody = db.scalars(select(Application).where(Application.job_id == job.id)).all()
    chosen = [application for application in everybody if email_failed(application)] if again else ready_to_invite(everybody)
    return [invite(db, user, application) for application in chosen]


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
        email_page(
            "Your interview is planned",
            f"Hello {application.candidate.name},",
            "You will talk to a person, as you asked.",
            facts=[("Job", job.title), ("Date", f"{body.at:%d %B %Y}"), ("Time", f"{body.at:%H:%M} ({body.at:%Z})")],
            after=[f"Does this not suit you? Write to {user.email}."],
            company=db.get(Company, 1).name,
        ),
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
        email_page(
            f"Your application for {application.job.title}",
            *[part for part in body.text.splitlines() if part.strip()],
            company=db.get(Company, 1).name,
        ),
    )
    if emailed or body.by_hand:
        application.decisions[-1].told_at = datetime.now(UTC)
        log(db, user, "candidate told about the decision", f"application {application.id}", by_email=emailed)
        db.commit()
    return {"emailed": emailed}
