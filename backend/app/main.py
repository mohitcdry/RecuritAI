import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app import auth, company, decisions, interview, jobs, outreach, reporting, talent, worker
from app.db import engine


@asynccontextmanager
async def lifespan(_):
    with worker.app.open():
        yield


app = FastAPI(title="RecuritAI", lifespan=lifespan)
for module in (auth, company, jobs, talent, outreach, interview, decisions, reporting):
    app.include_router(module.router)


def plain_words(error):
    names = [part for part in error["loc"][1:] if isinstance(part, str)]
    limits, kind = error.get("ctx", {}), error["type"]
    messages = {
        "missing": "fill this in",
        "string_too_long": f"use at most {limits.get('max_length')} characters",
        "too_long": f"at most {limits.get('max_length')}",
        "too_short": f"add at least {limits.get('min_length')}",
        "greater_than_equal": f"use {limits.get('ge')} or more",
        "less_than_equal": f"use {limits.get('le')} or less",
        "int_parsing": "use a whole number",
    }
    if kind == "string_too_short":
        shortest = limits.get("min_length", 1)
        messages[kind] = "fill this in" if shortest == 1 else f"use at least {shortest} characters"
    field = names[-1].replace("_", " ").capitalize() if names else "The form"
    return f"{field}: {messages.get(kind, 'this does not look right')}."


@app.exception_handler(RequestValidationError)
def wrong_input(_, error: RequestValidationError):
    return JSONResponse({"detail": " ".join(dict.fromkeys(plain_words(item) for item in error.errors()))}, 422)


@app.get("/api/health")
def health():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logging.exception("Health check could not reach the database")
        raise HTTPException(503, "The database is not answering")
    return {"status": "ok"}
