import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app import auth, decisions, interview, jobs, outreach, reporting, talent, worker
from app.db import engine


@asynccontextmanager
async def lifespan(_):
    with worker.app.open():
        yield


app = FastAPI(title="RecuritAI", lifespan=lifespan)
for module in (auth, jobs, talent, outreach, interview, decisions, reporting):
    app.include_router(module.router)


@app.get("/api/health")
def health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logging.exception("Health check could not reach the database")
        raise HTTPException(503, "The database is not answering")
    return {"status": "ok"}
