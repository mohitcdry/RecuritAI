"""Make an account from the command line, for example the first admin:

docker compose exec api python -m app.create_user "Your Name" you@example.com admin
"""

import sys
from getpass import getpass

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.auth import NewUser, create_user
from app.db import engine

if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    try:
        body = NewUser(name=sys.argv[1], email=sys.argv[2], role=sys.argv[3], password=getpass("Password (10 or more characters): "))
        with Session(engine) as db:
            create_user(db, body)
            db.commit()
    except ValidationError as error:
        sys.exit("\n".join(f"{item['loc'][0]}: {item['msg']}" for item in error.errors()))
    except HTTPException as error:
        sys.exit(error.detail)
    print("Account created")
