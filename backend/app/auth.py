import hashlib
import hmac
import os
import secrets
import time
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.audit import log
from app.db import get_db
from app.models import Application, AuditEntry, Candidate, Job, Login, User

router = APIRouter(prefix="/api")
HTTPS = os.environ.get("APP_BASE_URL", "").startswith("https")
LOGIN_HOURS = 12
RESET_HOURS = 1

# shortcut: failed logins are counted in memory, move them to the database if the API ever runs as several processes
failed_logins: dict[str, list[float]] = {}
asked_resets: dict[int, list[float]] = {}


def sha256(value):
    return hashlib.sha256(value.encode()).hexdigest()


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    return f"{salt}${hashlib.scrypt(password.encode(), salt=salt.encode(), n=2**14, r=8, p=1).hex()}"


NO_USER = hash_password(secrets.token_hex())


def current_user(request: Request, db: Session = Depends(get_db)):
    login = db.get(Login, sha256(request.cookies.get("login", "")))
    user = login and login.expires_at > datetime.now(UTC) and db.get(User, login.user_id)
    if not user or not user.active:
        raise HTTPException(401, "Please sign in")
    return user


def require(*roles):
    def check(user: User = Depends(current_user)):
        if user.role not in roles:
            raise HTTPException(403, "Your account cannot do this")
        if user.must_change_password:
            raise HTTPException(403, "Choose your own password first")
        return user

    return check


def show(user):
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "active": user.active,
            "must_change_password": user.must_change_password}


def last_15_minutes(times):
    return [at for at in times if at > time.time() - 900]


def wrong_passwords(email):
    recent = last_15_minutes(failed_logins.get(email, []))
    if len(recent) >= 10:
        raise HTTPException(429, "Too many wrong passwords. Try again in 15 minutes.")
    return recent


def is_password(user, password):
    stored = user.password_hash if user else NO_USER  # same work either way, so timing does not reveal accounts
    return hmac.compare_digest(stored, hash_password(password, stored.split("$")[0])) and user is not None


def set_password(user, password, *, chosen_by_owner):
    user.password_hash, user.must_change_password = hash_password(password), not chosen_by_owner
    user.reset_hash = user.reset_expires_at = None


class Credentials(BaseModel):
    email: str
    password: str = Field(max_length=200)


@router.post("/login")
def login(body: Credentials, response: Response, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    recent = wrong_passwords(email)
    user = db.scalar(select(User).where(User.email == email))
    if not is_password(user, body.password) or not user.active:
        failed_logins[email] = recent + [time.time()]
        log(db, None, "sign-in failed", f"user {user.id}" if user else "unknown account")
        db.commit()
        raise HTTPException(401, "Wrong email or password")
    failed_logins.pop(email, None)
    token = secrets.token_urlsafe(32)
    db.execute(delete(Login).where(Login.expires_at < func.now()))
    db.add(Login(token_hash=sha256(token), user_id=user.id, expires_at=datetime.now(UTC) + timedelta(hours=LOGIN_HOURS)))
    log(db, user, "signed in", f"user {user.id}")
    db.commit()
    response.set_cookie("login", token, max_age=LOGIN_HOURS * 3600, httponly=True, samesite="lax", secure=HTTPS)
    return show(user)


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    db.execute(delete(Login).where(Login.token_hash == sha256(request.cookies.get("login", ""))))
    db.commit()
    response.delete_cookie("login")


@router.get("/me")
def me(user: User = Depends(current_user)):
    return show(user)


class OwnPassword(BaseModel):
    current: str = Field(max_length=200)
    password: str = Field(min_length=10, max_length=200)


@router.post("/me/password")
def change_own_password(
    body: OwnPassword, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    recent = wrong_passwords(user.email)
    if not is_password(user, body.current):
        failed_logins[user.email] = recent + [time.time()]
        raise HTTPException(400, "Your current password is not right")
    if body.password == body.current:
        raise HTTPException(400, "Choose a password that is different from the current one")
    set_password(user, body.password, chosen_by_owner=True)
    here = sha256(request.cookies.get("login", ""))
    db.execute(delete(Login).where(Login.user_id == user.id, Login.token_hash != here))
    log(db, user, "own password changed", f"user {user.id}")
    db.commit()
    return show(user)


class Forgot(BaseModel):
    email: str = Field(max_length=200)


@router.post("/forgot", status_code=204)
def forgot_password(body: Forgot, background: BackgroundTasks, db: Session = Depends(get_db)):
    """Always the same answer, so nobody can find out who has an account."""
    from app.outreach import SITE, email_page, send_email

    user = db.scalar(select(User).where(User.email == body.email.strip().lower(), User.active))
    recent = last_15_minutes(asked_resets.get(user.id, [])) if user else []
    if not user or len(recent) >= 3:
        return
    asked_resets[user.id] = recent + [time.time()]
    token = secrets.token_urlsafe(32)
    user.reset_hash, user.reset_expires_at = sha256(token), datetime.now(UTC) + timedelta(hours=RESET_HOURS)
    log(db, None, "new password asked for", f"user {user.id}")
    db.commit()
    background.add_task(
        send_email,
        user.email,
        "Choose a new RecuritAI password",
        email_page(
            "Choose a new password",
            "Somebody asked for a new password for your RecuritAI account.",
            button=("Choose a new password", f"{SITE}/reset/{token}"),
            after=[f"The link works once, for {RESET_HOURS} hour. If you did not ask for it, you can ignore this email."],
        ),
    )


class Reset(BaseModel):
    token: str = Field(max_length=100)
    password: str = Field(min_length=10, max_length=200)


@router.post("/reset", status_code=204)
def reset_password(body: Reset, db: Session = Depends(get_db)):
    query = select(User).where(User.reset_hash == sha256(body.token), User.reset_expires_at > func.now(), User.active)
    user = db.scalar(query.with_for_update())
    if not user:
        raise HTTPException(400, "This link does not work any more. Ask for a new one on the sign-in page.")
    set_password(user, body.password, chosen_by_owner=True)
    failed_logins.pop(user.email, None)
    db.execute(delete(Login).where(Login.user_id == user.id))
    log(db, None, "new password chosen by email link", f"user {user.id}")
    db.commit()


Role = Literal["recruiter", "admin", "hiring_manager"]


class NewUser(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(pattern=r"^\S+@\S+\.\S+$", max_length=200)
    password: str = Field(min_length=10, max_length=200)
    role: Role


class UserChange(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    email: str | None = Field(None, pattern=r"^\S+@\S+\.\S+$", max_length=200)
    role: Role | None = None
    active: bool | None = None
    password: str | None = Field(None, min_length=10, max_length=200)


def free_email(db, email, user_id=None):
    email = email.strip().lower()
    if db.scalar(select(User).where(User.email == email, User.id != (user_id or 0))):
        raise HTTPException(409, "There is already an account with this email")
    return email


def create_user(db, body: NewUser):
    email = free_email(db, body.email)
    user = User(name=body.name.strip(), email=email, role=body.role, password_hash=hash_password(body.password))
    db.add(user)
    db.flush()
    return user


@router.get("/users", dependencies=[Depends(require("admin"))])
def users(db: Session = Depends(get_db)):
    return [show(user) for user in db.scalars(select(User).order_by(User.name))]


@router.get("/hiring-managers", dependencies=[Depends(require("recruiter"))])
def hiring_managers(db: Session = Depends(get_db)):
    found = db.scalars(select(User).where(User.role == "hiring_manager", User.active).order_by(User.name))
    return [{"id": user.id, "name": user.name} for user in found]


@router.post("/users", status_code=201)
def add_user(body: NewUser, admin: User = Depends(require("admin")), db: Session = Depends(get_db)):
    user = create_user(db, body)
    user.must_change_password = True
    log(db, admin, "account created", f"user {user.id}", role=user.role)
    db.commit()
    return show(user)


@router.patch("/users/{user_id}")
def change_user(user_id: int, body: UserChange, admin: User = Depends(require("admin")), db: Session = Depends(get_db)):
    user = db.get(User, user_id) or missing("account")
    if user.id == admin.id and (body.role or body.active is False):
        raise HTTPException(400, "You cannot change your own role or turn off your own account")
    renamed = bool(body.name or body.email)
    if body.name:
        user.name = body.name.strip()
    if body.email:
        user.email = free_email(db, body.email, user.id)
        user.reset_hash = user.reset_expires_at = None
    if body.role:
        user.role = body.role
    if body.active is not None:
        user.active = body.active
    if body.password:
        set_password(user, body.password, chosen_by_owner=user.id == admin.id)
    if body.password or body.active is False:
        db.execute(delete(Login).where(Login.user_id == user.id))
    log(db, admin, "account changed", f"user {user.id}", role=body.role, active=body.active, new_password=bool(body.password),
        name_or_email=renamed)
    db.commit()
    return show(user)


def missing(what):
    raise HTTPException(404, f"This {what} does not exist")


def subject_names(db, entries):
    """The log itself only keeps numbers, so nothing personal is left after a delete. The names are looked up here."""
    queries = {
        "user": select(User.id, User.name),
        "job": select(Job.id, Job.title),
        "candidate": select(Candidate.id, Candidate.name),
        "application": select(Application.id, Candidate.name + ", " + Job.title)
        .join(Candidate, Candidate.id == Application.candidate_id)
        .join(Job, Job.id == Application.job_id),
    }
    names = {}
    for kind, query in queries.items():
        subjects = {e.subject for e in entries if e.subject.startswith(f"{kind} ")}
        found = dict(db.execute(query.where(query.selected_columns[0].in_([int(s.split()[1]) for s in subjects]))).all())
        names |= {s: found.get(int(s.split()[1]), f"{s} (deleted)") for s in subjects}
    return names


@router.get("/audit", dependencies=[Depends(require("admin"))])
def entries(
    before: int | None = None,
    user_id: int | None = None,
    action: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    db: Session = Depends(get_db),
):
    query = select(AuditEntry).order_by(AuditEntry.id.desc()).limit(100)
    if before:
        query = query.where(AuditEntry.id < before)
    if user_id:
        query = query.where(AuditEntry.user_id == user_id)
    if action:
        query = query.where(AuditEntry.action == action)
    if since:
        query = query.where(AuditEntry.created_at >= since)
    if until:
        query = query.where(AuditEntry.created_at < until)
    found = db.scalars(query).all()
    names = subject_names(db, found)
    return [
        {
            "id": e.id,
            "at": e.created_at,
            "user": e.user.name if e.user else "Not signed in" if e.action == "sign-in failed" else "Candidate or system",
            "action": e.action,
            "subject": names.get(e.subject, e.subject),
            "details": e.details,
        }
        for e in found
    ]


@router.get("/audit/actions", dependencies=[Depends(require("admin"))])
def actions(db: Session = Depends(get_db)):
    return db.scalars(select(AuditEntry.action).distinct().order_by(AuditEntry.action)).all()
