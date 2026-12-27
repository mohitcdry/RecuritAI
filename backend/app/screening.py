"""The score out of 100. A fixed formula sets it, a language model only explains it."""

import re
from datetime import date

from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import providers
from app.db import engine
from app.models import Application, Job, Resume
from app.worker import app as queue

WEIGHTS = {"essential": 45, "similarity": 25, "experience": 15, "education": 10, "preferred": 5}
# bge-small gives unrelated texts about 0.5 and very close ones about 0.85. Tune these with real shortlists.
SIMILARITY_LOW, SIMILARITY_HIGH = 0.5, 0.85


class Experience(BaseModel):
    title: str = ""
    company: str = ""
    start: str | None = Field(None, description="YYYY-MM")
    end: str | None = Field(None, description="YYYY-MM, or null if this is the current job")
    summary: str = ""


class Education(BaseModel):
    degree: str = ""
    institution: str = ""
    year: str = ""

    @field_validator("year", mode="before")
    @classmethod
    def as_text(cls, value):
        return "" if value is None else str(value)


class Parsed(BaseModel):
    skills: list[str] = []
    experience: list[Experience] = []
    education: list[Education] = []
    certificates: list[str] = []
    languages: list[str] = []


def month_number(value, default):
    match = re.match(r"(\d{4})(?:-(\d{1,2}))?", value or "")
    return int(match[1]) * 12 + int(match[2] or 1) - 1 if match else default


def years_of_experience(experience: list[Experience]) -> float:
    """Counts each month once, even when two jobs overlap."""
    today = date.today().year * 12 + date.today().month - 1
    months = set()
    for job in experience:
        start = month_number(job.start, None)
        if start is not None and start >= 1950 * 12:
            months.update(range(start, min(month_number(job.end, today), today) + 1))
    return round(len(months) / 12, 1)


def matching_text(parsed: Parsed) -> str:
    """What the resume says about the work, without name, contacts, companies or colleges."""
    jobs = [f"{job.title}. {job.summary}" for job in parsed.experience]
    degrees = [item.degree for item in parsed.education]
    return "\n".join([", ".join(parsed.skills), *jobs, *degrees, ", ".join(parsed.certificates)])


def split_skills(skills, text):
    """A skill such as "FastAPI or Django" is found when the resume has one of them."""

    def mentioned(skill):
        return re.search(rf"(?<![a-z0-9]){re.escape(skill)}(?![a-z0-9+#])", text.lower())

    found = [s for s in skills if any(mentioned(option) for option in re.split(r"\s+or\s+", s.lower()))]
    return found, [s for s in skills if s not in found]


def education_marks(parsed: Parsed) -> int:
    degrees = " ".join(item.degree for item in parsed.education).lower()
    if re.search(r"bachelor|master|phd|doctor|mba|\b[bm]\.?(sc|a|tech|e|eng|ba|com|bs|ca|it)\b|\bbca\b|\bbit\b|\bbbs\b", degrees):
        marks = 8
    elif re.search(r"diploma|\+2|higher secondary|a.?level|associate", degrees):
        marks = 5
    else:
        marks = 3 if degrees.strip() else 0
    return marks + min(len(parsed.certificates), 2)


def score(job: Job, parsed: Parsed, text: str, similarity: float) -> dict:
    essential, essential_missing = split_skills(job.essential_skills, text)
    preferred, preferred_missing = split_skills(job.preferred_skills, text)
    years = years_of_experience(parsed.experience)

    def share(found, wanted):
        return len(found) / len(wanted) if wanted else 1

    closeness = min(max((similarity - SIMILARITY_LOW) / (SIMILARITY_HIGH - SIMILARITY_LOW), 0), 1)
    marks = {
        "essential": round(WEIGHTS["essential"] * share(essential, job.essential_skills)),
        "similarity": round(WEIGHTS["similarity"] * closeness),
        "experience": round(WEIGHTS["experience"] * (min(years / job.min_years, 1) if job.min_years else 1)),
        "education": education_marks(parsed),
        "preferred": round(WEIGHTS["preferred"] * share(preferred, job.preferred_skills)),
    }
    return {
        "marks": marks,
        "weights": WEIGHTS,
        "years": years,
        "similarity": round(similarity, 3),
        "essential_found": essential,
        "essential_missing": essential_missing,
        "preferred_found": preferred,
        "preferred_missing": preferred_missing,
    }


def embed_job(job: Job):
    skills = ", ".join([*job.essential_skills, *job.preferred_skills])
    job.embedding = providers.embed(f"{job.title}\n{skills}\n{job.description}")


def score_application(db: Session, application: Application):
    resume, job = application.resume, application.job
    if resume.embedding is None or job.embedding is None:
        application.score = application.score_parts = application.explanation = None
        return
    parsed = Parsed.model_validate(resume.parsed or {})
    text = matching_text(parsed) if resume.parsed else resume.extracted_text
    db.flush()
    distance = db.scalar(
        select(Resume.embedding.cosine_distance(Job.embedding)).join_from(Resume, Job, Job.id == job.id).where(Resume.id == resume.id)
    )
    application.score_parts = score(job, parsed, text, 1 - distance)
    application.score = sum(application.score_parts["marks"].values())
    application.explanation = None


class Explanation(BaseModel):
    explanation: str = Field(max_length=1000)


@queue.task(name="explain_score")
def explain_score(application_id: int):
    with Session(engine) as db:
        application = db.get(Application, application_id)
        if not application or application.score is None:
            return
        parts, parsed = application.score_parts, Parsed.model_validate(application.resume.parsed or {})
        facts = {
            "job": application.job.title,
            "score": application.score,
            "score_parts": parts,
            "years_asked_for": application.job.min_years,
            "work": [{"title": job.title, "summary": job.summary} for job in parsed.experience],
            "degrees": [item.degree for item in parsed.education],
        }
        try:
            answer = providers.chat(
                "explain",
                "Explain to a recruiter in at most three short plain sentences why this resume got this score. "
                "Use only the facts given. Do not change or question the score. Call the person 'the candidate'.",
                providers.remove_personal_details(str(facts), application.candidate.name),
                Explanation,
                is_real=application.resume.is_real,
            )
        except providers.ProviderError:
            return
        db.refresh(application, ["score_parts"])
        if application.score_parts == parts:  # HR may have corrected the resume while the model was writing
            application.explanation = answer.explanation
            db.commit()
