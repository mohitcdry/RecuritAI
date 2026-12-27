import logging
import os
import re
import uuid
from pathlib import Path
from typing import Literal

import httpx2
import pdfplumber
from docx import Document
from docx.table import Table
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import providers
from app.audit import log
from app.auth import missing, require
from app.db import engine, get_db
from app.decisions import reader, visible
from app.models import Application, Candidate, Interview, Job, Resume, Turn, User
from app.providers import STORAGE
from app.screening import Parsed, embed_job, explain_score, matching_text, score_application
from app.worker import app as queue

router = APIRouter(prefix="/api")
POOL_URL = os.environ.get("TALENT_POOL_URL", "http://talent-pool:8001")
FILE_STARTS = {".pdf": b"%PDF", ".docx": b"PK\x03\x04"}
MAX_BYTES = 5 * 1024 * 1024


def save_resume(content: bytes, extension: str) -> str:
    if extension not in FILE_STARTS or not content.startswith(FILE_STARTS[extension]):
        raise HTTPException(400, "Only PDF and Word (.docx) files work")
    if len(content) > MAX_BYTES:
        raise HTTPException(400, "The file is larger than 5 MB")
    path = STORAGE / "resumes" / f"{uuid.uuid4()}{extension}"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return str(path)


def extract_text(path: str) -> str:
    if path.endswith(".pdf"):
        with pdfplumber.open(path) as pdf:
            text = "\n".join(page.extract_text() or "" for page in pdf.pages[:20])
    else:
        document = Document(path)
        cells = [cell.text for table in document.tables for row in table.rows for cell in row.cells]
        text = "\n".join([paragraph.text for paragraph in document.paragraphs] + cells)
    return text.replace("\x00", "")[:30000]


def guess_name(text: str) -> str | None:
    """Most resumes start with the name. HR can correct it."""
    first = next((line.strip() for line in text.splitlines() if line.strip()), "")
    title = first.lower() in ("curriculum vitae", "resume", "personal details")
    return first if re.fullmatch(r"[^\W\d_]+(?:[ .'-]+[^\W\d_]+){1,4}\.?", first) and len(first) < 60 and not title else None


@queue.task(name="process_resume", priority=5)
def process_resume(application_id: int):
    with Session(engine) as db:
        application = db.get(Application, application_id)
        if not application:
            return
        resume, candidate = application.resume, application.candidate
        if resume.status == "waiting":
            try:
                resume.extracted_text = extract_text(resume.file_path)
            except Exception as error:  # broken files fail in many ways inside the PDF and Word libraries
                logging.warning("Resume %s could not be read: %s", resume.id, type(error).__name__)
                resume.extracted_text = ""
            text = resume.extracted_text
            if len(text.strip()) < 100:  # a scan or an empty file
                resume.status = "needs_look"
                db.commit()
                return
            if application.source == "upload":
                candidate.name = guess_name(text) or candidate.name
                email = re.search(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", text)
                phone = re.search(r"\+?\d[\d ().-]{7,}\d", text)
                candidate.email = candidate.email or (email and email[0].lower())
                candidate.phone = candidate.phone or (phone and phone[0])
            safe_text = providers.remove_personal_details(text, candidate.name)
            db.commit()
            try:
                parsed = providers.chat(
                    "parse",
                    "Copy the facts of this resume into fields. List every skill, tool and method it mentions, also those named only in projects. "
                    "Do not add anything the resume does not say. Leave out what is missing.",
                    safe_text,
                    Parsed,
                    is_real=resume.is_real,
                )
                resume.parsed, resume.status = parsed.model_dump(), "done"
                resume.embedding = providers.embed(matching_text(parsed))
            except providers.ProviderError:
                resume.status = "needs_look"
                resume.embedding = providers.embed(safe_text)
        if application.job.embedding is None:
            embed_job(application.job)
        score_application(db, application)
        db.commit()
        explain_score.defer(application_id=application_id)


def add_application(db, job, candidate, resume, source):
    application = Application(job_id=job.id, candidate_id=candidate.id, resume_id=resume.id, source=source)
    db.add(application)
    db.flush()
    return application


def open_job(db, job_id):
    job = db.get(Job, job_id) or missing("job")
    if not job.is_open:
        raise HTTPException(400, "This job is closed")
    return job


@router.post("/jobs/{job_id}/resumes", status_code=201)
def upload(
    job_id: int,
    files: list[UploadFile] = File(max_length=50),
    is_test: bool = Form(False),
    user: User = Depends(require("recruiter")),
    db: Session = Depends(get_db),
):
    job = open_job(db, job_id)
    added, problems = [], []
    for file in files:
        name = Path(file.filename or "resume")
        try:
            path = save_resume(file.file.read(MAX_BYTES + 1), name.suffix.lower())
        except HTTPException as error:
            problems.append(f"{name.name}: {error.detail}")
            continue
        candidate = Candidate(name=name.stem[:100])
        db.add(candidate)
        db.flush()
        resume = Resume(candidate_id=candidate.id, file_path=path, is_real=not is_test)
        db.add(resume)
        db.flush()
        added.append(add_application(db, job, candidate, resume, "upload").id)
    log(db, user, "resumes uploaded", f"job {job.id}", count=len(added), made_up=is_test)
    db.commit()
    for application_id in added:
        process_resume.defer(application_id=application_id)
    return {"added": len(added), "problems": problems}


class PoolCandidate(BaseModel):
    id: str
    name: str
    email: str | None = None
    phone: str | None = None
    gender: Literal["woman", "man", "other"] | None = None
    age_group: Literal["under_30", "30_to_44", "45_and_over"] | None = None
    is_test: bool = False


@router.post("/jobs/{job_id}/import", status_code=201)
def import_from_pool(job_id: int, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    job, added = open_job(db, job_id), []
    try:
        with httpx2.Client(base_url=POOL_URL, timeout=20) as pool:
            listing = pool.get("/candidates")
            listing.raise_for_status()
            for item in listing.json():
                person = PoolCandidate.model_validate(item)
                candidate = db.scalar(select(Candidate).where(Candidate.pool_id == person.id))
                if not candidate:
                    file = pool.get(f"/candidates/{person.id}/resume")
                    file.raise_for_status()
                    candidate = Candidate(pool_id=person.id, **person.model_dump(exclude={"id", "is_test"}))
                    db.add(candidate)
                    db.flush()
                    path = save_resume(file.content, ".pdf" if file.content.startswith(b"%PDF") else ".docx")
                    db.add(Resume(candidate_id=candidate.id, file_path=path, is_real=not person.is_test))
                    db.flush()
                if db.scalar(select(Application.id).where(Application.job_id == job.id, Application.candidate_id == candidate.id)):
                    continue
                resume = db.scalar(select(Resume).where(Resume.candidate_id == candidate.id).order_by(Resume.id.desc()))
                added.append(add_application(db, job, candidate, resume, "talent_pool").id)
    except (httpx2.HTTPError, ValidationError, ValueError) as error:
        logging.warning("Talent pool import failed: %s", type(error).__name__)
        raise HTTPException(502, "The talent pool is not answering. Nothing was imported.")
    log(db, user, "talent pool imported", f"job {job.id}", count=len(added))
    db.commit()
    for application_id in added:
        process_resume.defer(application_id=application_id)
    return {"added": len(added)}


class Details(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str | None = Field(None, pattern=r"^\S+@\S+\.\S+$", max_length=200)
    phone: str | None = Field(None, max_length=40)
    parsed: Parsed


@router.put("/applications/{application_id}/details")
def correct_details(
    application_id: int, body: Details, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)
):
    application = db.get(Application, application_id) or missing("application")
    candidate, resume = application.candidate, application.resume
    candidate.name, candidate.email, candidate.phone = body.name.strip(), body.email, body.phone
    resume.parsed, resume.status = body.parsed.model_dump(), "done"
    resume.embedding = providers.embed(matching_text(body.parsed))
    same_resume = db.scalars(select(Application).where(Application.resume_id == resume.id)).all()
    for item in same_resume:
        if item.job.embedding is None:
            embed_job(item.job)
        score_application(db, item)
    log(db, user, "resume details corrected", f"application {application.id}")
    db.commit()
    for item in same_resume:
        explain_score.defer(application_id=item.id)


def word_blocks(path):
    """The text of a Word file in reading order, so the browser can show it. The browser itself cannot open Word files."""
    blocks = []
    for item in Document(path).iter_inner_content():
        if isinstance(item, Table):
            rows = [list(dict.fromkeys(cell.text.strip() for cell in row.cells)) for row in item.rows]
            blocks.append({"kind": "table", "rows": rows})
        elif text := item.text.strip():
            style = (item.style and item.style.name) or ""
            kinds = {"Title": "title", "Heading": "heading", "List": "item"}
            blocks.append({"kind": next((kind for start, kind in kinds.items() if style.startswith(start)), "text"), "text": text})
    return blocks


def resume_path(application):
    path = Path(application.resume.file_path)
    return path if path.exists() else missing("file")


@router.get("/applications/{application_id}/resume/page")
def resume_page(application_id: int, user: User = Depends(reader), db: Session = Depends(get_db)):
    """What the resume window needs: the text of a Word file, or the news that it is a PDF."""
    application = visible(db, user, application_id)
    path = resume_path(application)
    log(db, user, "resume opened", f"application {application.id}")
    db.commit()
    if path.suffix == ".pdf":
        return {"kind": "pdf", "blocks": []}
    try:
        return {"kind": "word", "blocks": word_blocks(path)}
    except Exception as error:  # broken files fail in many ways inside the Word library
        logging.warning("Resume %s cannot be shown: %s", application.resume_id, type(error).__name__)
        raise HTTPException(422, "This file cannot be shown here. Download it to open it.")


@router.get("/applications/{application_id}/resume")
def resume_file(application_id: int, show: bool = False, user: User = Depends(reader), db: Session = Depends(get_db)):
    application = visible(db, user, application_id)
    path = resume_path(application)
    if show and path.suffix == ".pdf":
        headers = {"X-Content-Type-Options": "nosniff"}
        return FileResponse(path, media_type="application/pdf", content_disposition_type="inline", headers=headers)
    log(db, user, "resume downloaded", f"application {application.id}")
    db.commit()
    return FileResponse(path, filename=f"{application.candidate.name} resume{path.suffix}")


@router.delete("/candidates/{candidate_id}", status_code=204)
def delete_candidate(candidate_id: int, user: User = Depends(require("recruiter")), db: Session = Depends(get_db)):
    """Deletes everything about a person: resumes, scores, interviews and recordings."""
    candidate = db.get(Candidate, candidate_id) or missing("candidate")
    files = list(db.scalars(select(Resume.file_path).where(Resume.candidate_id == candidate_id)))
    interviews = db.scalars(select(Interview).join(Application).where(Application.candidate_id == candidate_id))
    for interview in interviews:
        files += interview_files(interview)
    db.delete(candidate)
    log(db, user, "candidate deleted", f"candidate {candidate_id}")
    db.commit()
    for path in files:
        Path(path).unlink(missing_ok=True)


def interview_files(interview: Interview):
    turns: list[Turn] = interview.turns
    spoken = [turn.lead_in for turn in turns] + [turn.text for turn in turns] + list(interview.questions or [])
    return [turn.audio_path for turn in turns if turn.audio_path] + [providers.speech_path(text) for text in spoken]
