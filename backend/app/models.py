from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import ARRAY, CheckConstraint, DateTime, ForeignKey, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    type_annotation_map = {str: Text, list[str]: ARRAY(Text), datetime: DateTime(timezone=True), dict: JSONB, list: JSONB}


def one_of(column, *values):
    allowed = ", ".join(f"'{value}'" for value in values)
    return CheckConstraint(f"{column} IN ({allowed})", name=f"{column}_check")


def parent(target, **options):
    return mapped_column(ForeignKey(target, ondelete="CASCADE"), index=True, **options)


now = func.now()


class User(Base):
    __tablename__ = "users"
    __table_args__ = (one_of("role", "recruiter", "admin", "hiring_manager"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    role: Mapped[str]
    active: Mapped[bool] = mapped_column(server_default=text("true"))
    # Set when an admin chose the password, so only the owner knows it after the first sign-in.
    must_change_password: Mapped[bool] = mapped_column(server_default=text("false"))
    reset_hash: Mapped[str | None]
    reset_expires_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = mapped_column(server_default=now)


class Login(Base):
    __tablename__ = "logins"

    token_hash: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[int] = parent("users.id")
    expires_at: Mapped[datetime]


class Company(Base):
    """One row: what candidates see about who is hiring."""

    __tablename__ = "company"
    __table_args__ = (CheckConstraint("id = 1", name="company_one_row_check"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(server_default="")
    contact_email: Mapped[str | None]
    reply_days: Mapped[int] = mapped_column(server_default=text("7"))


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint("invite_score BETWEEN 0 AND 100", name="jobs_invite_score_check"),
        CheckConstraint("interview_minutes IN (5, 10)", name="jobs_interview_minutes_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]
    department: Mapped[str] = mapped_column(server_default="")
    description: Mapped[str]
    essential_skills: Mapped[list[str]] = mapped_column(server_default=text("'{}'"))
    preferred_skills: Mapped[list[str]] = mapped_column(server_default=text("'{}'"))
    min_years: Mapped[int] = mapped_column(server_default=text("0"))
    core_questions: Mapped[list[str]] = mapped_column(server_default=text("'{}'"))
    invite_score: Mapped[int] = mapped_column(server_default=text("80"))
    interview_minutes: Mapped[int] = mapped_column(server_default=text("10"))
    is_open: Mapped[bool] = mapped_column(server_default=text("true"))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    hiring_manager_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    embedding = mapped_column(Vector(384))
    created_at: Mapped[datetime] = mapped_column(server_default=now)


class Candidate(Base):
    __tablename__ = "candidates"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    email: Mapped[str | None]
    phone: Mapped[str | None]
    # Only for the fairness table. Never shown next to a person and never used for scoring.
    gender: Mapped[str | None]
    age_group: Mapped[str | None]
    pool_id: Mapped[str | None] = mapped_column(unique=True)
    created_at: Mapped[datetime] = mapped_column(server_default=now)


class Resume(Base):
    __tablename__ = "resumes"
    __table_args__ = (one_of("status", "waiting", "done", "needs_look"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = parent("candidates.id")
    file_path: Mapped[str]
    extracted_text: Mapped[str | None]
    parsed: Mapped[dict | None]
    embedding = mapped_column(Vector(384))
    status: Mapped[str] = mapped_column(server_default="waiting")
    # Real people's data may only go to Groq, so anything not marked as test data counts as real.
    is_real: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(server_default=now)


class Application(Base):
    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("job_id", "candidate_id"), one_of("source", "upload", "talent_pool"))

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = parent("jobs.id")
    candidate_id: Mapped[int] = parent("candidates.id")
    resume_id: Mapped[int] = parent("resumes.id")
    source: Mapped[str]
    score: Mapped[int | None]
    score_parts: Mapped[dict | None]
    explanation: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=now)

    job: Mapped[Job] = relationship()
    candidate: Mapped[Candidate] = relationship()
    resume: Mapped[Resume] = relationship()
    interview: Mapped["Interview | None"] = relationship(back_populates="application", passive_deletes=True)
    decisions: Mapped[list["Decision"]] = relationship(order_by="Decision.id", passive_deletes=True)


class Interview(Base):
    __tablename__ = "interviews"
    __table_args__ = (one_of("report_status", "none", "writing", "done", "failed"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = parent("applications.id", unique=True)
    token_hash: Mapped[str] = mapped_column(unique=True)
    expires_at: Mapped[datetime]
    browser_hash: Mapped[str | None]
    minutes: Mapped[int]
    questions: Mapped[list | None]
    invited_at: Mapped[datetime] = mapped_column(server_default=now)
    emailed_at: Mapped[datetime | None]  # empty when the invite email could not be sent
    consented_at: Mapped[datetime | None]
    completed_at: Mapped[datetime | None]
    human_requested_at: Mapped[datetime | None]
    human_at: Mapped[datetime | None]  # the planned time
    human_done_at: Mapped[datetime | None]
    human_notes: Mapped[str] = mapped_column(server_default="")
    ended_early: Mapped[bool] = mapped_column(server_default=text("false"))
    report_status: Mapped[str] = mapped_column(server_default="none")
    report: Mapped[dict | None]
    score: Mapped[int | None]

    application: Mapped[Application] = relationship(back_populates="interview")
    turns: Mapped[list["Turn"]] = relationship(order_by="Turn.id", cascade="all, delete-orphan", passive_deletes=True)


class Turn(Base):
    """One thing the AI interviewer says, and the candidate's answer to it."""

    __tablename__ = "turns"
    __table_args__ = (one_of("kind", "question", "follow_up", "closing"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    interview_id: Mapped[int] = parent("interviews.id")
    kind: Mapped[str]
    question_index: Mapped[int]
    lead_in: Mapped[str]
    text: Mapped[str]
    answer: Mapped[str | None]
    heard: Mapped[str | None]  # what speech to text wrote, kept when the candidate corrected it
    voice_ended_at: Mapped[datetime | None]  # the clock runs from here until the answer
    audio_path: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=now)
    answered_at: Mapped[datetime | None]


class Decision(Base):
    __tablename__ = "decisions"
    __table_args__ = (one_of("decision", "hired", "shortlisted", "rejected", "talent_pool"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = parent("applications.id")
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    decision: Mapped[str]
    suggestion: Mapped[str | None]
    overrides: Mapped[bool]
    reason: Mapped[str]
    told_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = mapped_column(server_default=now)

    user: Mapped[User] = relationship()


class Comment(Base):
    __tablename__ = "comments"
    __table_args__ = (one_of("recommend", "yes", "no"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = parent("applications.id")
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    text: Mapped[str]
    recommend: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=now)
    edited_at: Mapped[datetime | None]

    user: Mapped[User] = relationship()


class AuditEntry(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str]
    subject: Mapped[str]
    details: Mapped[dict]
    created_at: Mapped[datetime] = mapped_column(server_default=now)

    user: Mapped[User | None] = relationship()
