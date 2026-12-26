"""Three demo accounts and one job, to try everything with made-up people:

docker compose exec api python -m app.demo
"""

import secrets
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import NewUser, create_user
from app.db import engine
from app.models import Job, User
from app.screening import embed_job


def main():
    password = secrets.token_urlsafe(9)
    with Session(engine) as db:
        if db.scalar(select(User).where(User.email == "recruiter@demo.local")):
            sys.exit("The demo accounts already exist. An admin can set a new password on the Accounts page.")
        make = lambda name, role: create_user(db, NewUser(name=name, email=f"{role}@demo.local", role=role, password=password))
        make("Demo Admin", "admin")
        manager = make("Demo Manager", "hiring_manager")
        recruiter = make("Nina Karki", "recruiter")
        job = Job(
            title="Junior Data Analyst",
            department="Finance",
            description="You clean sales data, write SQL queries and build weekly Power BI reports for the finance team. "
            "You find mistakes in data, explain numbers in plain words and automate small tasks with Python.",
            essential_skills=["SQL", "Python", "Excel", "Data cleaning", "Power BI"],
            preferred_skills=["Git", "Statistics", "Tableau", "Report writing", "dbt"],
            min_years=2,
            core_questions=[
                "Tell me about a time you found a mistake in a data set. What did you do?",
                "How would you explain a drop in sales to a manager who does not work with data?",
                "Tell me about a report or dashboard you built. Who used it, and what changed?",
            ],
            created_by=recruiter.id,
            hiring_manager_id=manager.id,
        )
        embed_job(job)
        db.add(job)
        db.commit()
    print(f"Password for all three: {password}")
    print("recruiter@demo.local, hiring_manager@demo.local, admin@demo.local")


if __name__ == "__main__":
    main()
