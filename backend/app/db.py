import os

from sqlalchemy import URL, create_engine
from sqlalchemy.orm import Session

CONNECTION = {
    "host": "db",
    "user": "recuritai",
    "password": os.environ["POSTGRES_PASSWORD"],
}
DATABASE = os.environ.get("POSTGRES_DB", "recuritai")

engine = create_engine(
    URL.create("postgresql+psycopg", CONNECTION["user"], CONNECTION["password"], CONNECTION["host"], database=DATABASE),
    pool_pre_ping=True,
    connect_args={"connect_timeout": 5},
)


def get_db():
    with Session(engine) as db:
        yield db
