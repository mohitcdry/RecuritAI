"""Dashboard numbers, all read from the application_facts view."""

from fastapi import APIRouter, Depends
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth import require
from app.db import get_db
from app.models import Job

router = APIRouter(prefix="/api")

# The parts put together here are fixed text from this file. Values from the user only go in as parameters.
FILTER = """FROM application_facts
WHERE (CAST(:job_id AS int) IS NULL OR job_id = :job_id)
  AND (CAST(:department AS text) IS NULL OR department = :department)
  AND (CAST(:days AS int) IS NULL OR created_at > now() - make_interval(days => :days))"""

TOTALS = f"""SELECT count(*) AS resumes,
  count(*) FILTER (WHERE score > invite_score) AS above_invite_score,
  count(invited_at) AS invited,
  count(started_at) AS started,
  count(completed_at) AS interviewed,
  count(human_requested_at) AS human_requested,
  count(*) FILTER (WHERE decision IN ('shortlisted', 'hired')) AS shortlisted,
  count(*) FILTER (WHERE decision = 'hired') AS hired,
  count(decision) AS decided,
  count(*) FILTER (WHERE overrides) AS overridden,
  count(*) FILTER (WHERE completed_at IS NULL AND ended) AS dropped_off,
  round(CAST(avg(extract(epoch FROM decided_at - created_at) / 86400) FILTER (WHERE decision = 'hired') AS numeric), 1)::float
    AS days_to_hire,
  count(*) FILTER (WHERE interview_score >= 86) AS direct_hire,
  count(*) FILTER (WHERE interview_score BETWEEN 71 AND 85) AS report_to_recruiter,
  count(*) FILTER (WHERE interview_score BETWEEN 50 AND 70) AS review,
  count(*) FILTER (WHERE interview_score < 50) AS talent_pool
{FILTER}"""


SMALLEST_GROUP = 5


def fairness(rows):
    """Four-fifths rule: a group's invite rate should be at least 80% of the highest group's rate.

    Very small groups are left out: one person can be 0% or 100%, and the numbers would point to that person."""
    small = [r for r in rows if r["group"] and r["resumes"] < SMALLEST_GROUP]
    rates = [r["invited"] / r["resumes"] for r in rows if r["group"] and r not in small]
    highest = max(rates, default=0)
    result = []
    for r in rows:
        if r in small:
            result.append({"group": r["group"], "resumes": None, "invited": None, "rate": None, "ratio": None, "ok": None})
            continue
        rate = r["invited"] / r["resumes"]
        ratio = rate / highest if r["group"] and highest else None
        ok = None if ratio is None else ratio >= 0.8
        result.append(dict(r) | {"rate": rate, "ratio": ratio, "ok": ok})
    return result


@router.get("/dashboard", dependencies=[Depends(require("recruiter"))])
def dashboard(job_id: int | None = None, department: str | None = None, days: int | None = None, db: Session = Depends(get_db)):
    values = {"job_id": job_id, "department": department, "days": days}

    def rows(sql):
        return [dict(row) for row in db.execute(text(sql), values).mappings()]

    def groups(column):
        order = "array_position(ARRAY['woman','man','other','under_30','30_to_44','45_and_over'], {0})".format(column)
        return rows(f'SELECT {column} AS "group", count(*) AS resumes, count(invited_at) AS invited {FILTER} GROUP BY 1 ORDER BY {order}')

    open_jobs = select(Job).where(Job.is_open)
    if job_id:
        open_jobs = open_jobs.where(Job.id == job_id)
    if department:
        open_jobs = open_jobs.where(Job.department == department)
    return rows(TOTALS)[0] | {
        "open_jobs": len(db.scalars(open_jobs).all()),
        "sources": rows(f"SELECT source, count(*) AS resumes, count(invited_at) AS invited, "
                        f"count(*) FILTER (WHERE decision = 'hired') AS hired {FILTER} GROUP BY 1 ORDER BY 1"),
        "gender": fairness(groups("gender")),
        "age": fairness(groups("age_group")),
    }
