"""How many of a recruiter's own top 10 are also in the system's top 10 (target 80%).

Put the recruiter's ten emails in a text file in backend/data, one per line, then:
docker compose exec api python -m app.agreement JOB_NUMBER data/top10.txt
"""

import sys
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import engine
from app.models import Application, Candidate

if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    human = {line.strip().lower() for line in Path(sys.argv[2]).read_text().splitlines() if line.strip()}
    if not human:
        sys.exit("The file is empty")
    with Session(engine) as db:
        query = select(Candidate.email).join(Application).where(Application.job_id == int(sys.argv[1]), Application.score.is_not(None))
        system = {email.lower() for email in db.scalars(query.order_by(Application.score.desc()).limit(len(human))) if email}
    print(f"Agreement: {len(human & system)} of {len(human)} ({len(human & system) / len(human):.0%})")
    print("Only the recruiter chose:", ", ".join(sorted(human - system)) or "nobody")
