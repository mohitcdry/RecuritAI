from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.audit import log
from app.auth import missing, require
from app.db import get_db
from app.models import Application, Job, User
from app.screening import embed_job, explain_score, score_application

router = APIRouter(prefix="/api")
recruiter = require("recruiter")
Line = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class JobForm(BaseModel):
    title: Line
    department: str = Field("", max_length=100)
    description: str = Field(min_length=1, max_length=10000)
    essential_skills: list[Line] = Field(min_length=1, max_length=30)
    preferred_skills: list[Line] = Field([], max_length=30)
    min_years: int = Field(0, ge=0, le=40)
    invite_score: int = Field(80, ge=0, le=100)
    core_questions: list[Line] = Field([], max_length=3)
    interview_minutes: Literal[5, 10] = 10
    hiring_manager_id: int | None = None
    is_open: bool = True


def show(job, resumes=0):
    return {name: getattr(job, name) for name in ("id", "created_at", *JobForm.model_fields)} | {"resumes": resumes}


def check_manager(db, user_id):
    if user_id is not None:
        manager = db.get(User, user_id)
        if not manager or manager.role != "hiring_manager":
            raise HTTPException(400, "Choose a hiring manager from the list")


@router.get("/jobs", dependencies=[Depends(recruiter)])
def jobs(db: Session = Depends(get_db)):
    counts = dict(db.execute(select(Application.job_id, func.count()).group_by(Application.job_id)).all())
    found = db.scalars(select(Job).order_by(Job.is_open.desc(), Job.id.desc()))
    return [show(job, counts.get(job.id, 0)) for job in found]


@router.get("/jobs/{job_id}", dependencies=[Depends(recruiter)])
def job(job_id: int, db: Session = Depends(get_db)):
    found = db.get(Job, job_id) or missing("job")
    manager = found.hiring_manager_id and db.get(User, found.hiring_manager_id)
    return show(found, resumes_for(db, job_id)) | {"hiring_manager": manager.name if manager else None}


def resumes_for(db, job_id):
    return db.scalar(select(func.count()).where(Application.job_id == job_id))


@router.delete("/jobs/{job_id}", status_code=204)
def delete_job(job_id: int, user: User = Depends(recruiter), db: Session = Depends(get_db)):
    found = db.get(Job, job_id) or missing("job")
    if resumes_for(db, job_id):
        raise HTTPException(400, "This job has resumes. Close it, or delete the people first.")
    db.delete(found)
    log(db, user, "job deleted", f"job {job_id}")
    db.commit()


@router.post("/jobs", status_code=201)
def add_job(body: JobForm, user: User = Depends(recruiter), db: Session = Depends(get_db)):
    check_manager(db, body.hiring_manager_id)
    job = Job(**body.model_dump(), created_by=user.id)
    embed_job(job)
    db.add(job)
    db.flush()
    log(db, user, "job created", f"job {job.id}")
    db.commit()
    return show(job)


SCORED = ("title", "description", "essential_skills", "preferred_skills", "min_years")


@router.put("/jobs/{job_id}")
def change_job(job_id: int, body: JobForm, user: User = Depends(recruiter), db: Session = Depends(get_db)):
    job = db.get(Job, job_id) or missing("job")
    check_manager(db, body.hiring_manager_id)
    new = body.model_dump()
    rescore = any(getattr(job, name) != new[name] for name in SCORED)
    for name, value in new.items():
        setattr(job, name, value)
    applications = []
    if rescore:
        embed_job(job)
        applications = db.scalars(select(Application).where(Application.job_id == job.id)).all()
        for application in applications:
            score_application(db, application)
    log(db, user, "job changed", f"job {job.id}", rescored=len(applications))
    db.commit()
    for application in applications:
        explain_score.defer(application_id=application.id)
    return show(job)


def stage(application):
    interview = application.interview
    if application.decisions:
        return application.decisions[-1].decision
    if not interview:
        return "not_invited"
    if interview.completed_at:
        return "interviewed"
    if interview.human_done_at:
        return "human_done"
    if interview.human_requested_at:
        return "human_requested"
    return "started" if interview.consented_at else "invited"


# Made-up people use example.com and demo accounts demo.local. Mail there bounces and would hurt our sender name.
NO_MAIL = ("@example.com", ".local")


def email_failed(application):
    """Invited but not started, and the email did not go out although the address looks real."""
    email = application.candidate.email
    return bool(stage(application) == "invited" and not application.interview.emailed_at and email and not email.endswith(NO_MAIL))


def person(application):
    """The same email in the same job is the same person."""
    email = (application.candidate.email or "").strip().lower()
    return application.job_id, email or application.id


def first_of_each(applications):
    first = {}
    for application in sorted(applications, key=lambda a: a.id):
        first.setdefault(person(application), application.id)
    return first


def ready_to_invite(applications):
    """Above the invite score, no invite and no decision yet, and each person once."""
    busy = {person(a) for a in applications if a.interview or a.decisions}
    ready = {}
    for a in applications:
        if a.score is not None and a.score > a.job.invite_score and person(a) not in busy:
            ready.setdefault(person(a), a)
    return list(ready.values())


@router.get("/applications", dependencies=[Depends(recruiter)])
def applications(job_id: int | None = None, db: Session = Depends(get_db)):
    query = (
        select(Application)
        .options(
            joinedload(Application.job),
            joinedload(Application.candidate),
            joinedload(Application.resume),
            joinedload(Application.interview),
            selectinload(Application.decisions),
        )
        .order_by(Application.score.desc().nulls_last(), Application.id)
        .limit(500)  # shortcut: no paging, add it when one list passes 500 people
    )
    if job_id:
        query = query.where(Application.job_id == job_id)
    found = db.scalars(query).all()
    first, ready = first_of_each(found), {a.id for a in ready_to_invite(found)}
    return [
        {
            "id": a.id,
            "job_id": a.job_id,
            "job_title": a.job.title,
            "invite_score": a.job.invite_score,
            "candidate": a.candidate.name,
            "source": a.source,
            "score": a.score,
            "essential": a.score_parts and [len(a.score_parts["essential_found"]), len(a.job.essential_skills)],
            "years": a.score_parts["years"] if a.score_parts and a.resume.parsed else None,
            "resume_status": a.resume.status,
            "stage": stage(a),
            "created_at": a.created_at,
            "duplicate": first[person(a)] != a.id,
            "ready": a.id in ready,
            "invited": a.interview is not None,
            "email_failed": email_failed(a),
            "interviewed": bool(a.interview and (a.interview.completed_at or a.interview.human_done_at)),
            "human_at": a.interview and a.interview.human_at,
            "told": not a.decisions or a.decisions[-1].told_at is not None,
        }
        for a in found
    ]
