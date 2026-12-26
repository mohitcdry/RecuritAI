import hashlib
import hmac
import os
import secrets
import time
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.audit import log
from app.db import get_db
from app.models import AuditEntry, Login, User

router = APIRouter(prefix="/api")
HTTPS = os.environ.get("APP_BASE_URL", "").startswith("https")
LOGIN_HOURS = 12

# shortcut: failed logins are counted in memory, move them to the database if the API ever runs as several processes
failed_logins: dict[str, list[float]] = {}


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
        return user

    return check


def show(user):
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "active": user.active}


class Credentials(BaseModel):
    email: str
    password: str = Field(max_length=200)


@router.post("/login")
def login(body: Credentials, response: Response, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    recent = [at for at in failed_logins.get(email, []) if at > time.time() - 900]
    if len(recent) >= 10:
        raise HTTPException(429, "Too many wrong passwords. Try again in 15 minutes.")
    user = db.scalar(select(User).where(User.email == email))
    stored = user.password_hash if user else NO_USER  # same work either way, so timing does not reveal accounts
    if not hmac.compare_digest(stored, hash_password(body.password, stored.split("$")[0])) or not user or not user.active:
        failed_logins[email] = recent + [time.time()]
        raise HTTPException(401, "Wrong email or password")
    failed_logins.pop(email, None)
    token = secrets.token_urlsafe(32)
    db.execute(delete(Login).where(Login.expires_at < func.now()))
    db.add(Login(token_hash=sha256(token), user_id=user.id, expires_at=datetime.now(UTC) + timedelta(hours=LOGIN_HOURS)))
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


Role = Literal["recruiter", "admin", "hiring_manager"]


class NewUser(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(pattern=r"^\S+@\S+\.\S+$", max_length=200)
    password: str = Field(min_length=10, max_length=200)
    role: Role


class UserChange(BaseModel):
    role: Role | None = None
    active: bool | None = None
    password: str | None = Field(None, min_length=10, max_length=200)


def create_user(db, body: NewUser):
    email = body.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "There is already an account with this email")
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
    log(db, admin, "account created", f"user {user.id}", role=user.role)
    db.commit()
    return show(user)


@router.patch("/users/{user_id}")
def change_user(user_id: int, body: UserChange, admin: User = Depends(require("admin")), db: Session = Depends(get_db)):
    user = db.get(User, user_id) or missing("account")
    if user.id == admin.id and (body.role or body.active is False):
        raise HTTPException(400, "You cannot change your own role or turn off your own account")
    if body.role:
        user.role = body.role
    if body.active is not None:
        user.active = body.active
    if body.password:
        user.password_hash = hash_password(body.password)
    if body.password or body.active is False:
        db.execute(delete(Login).where(Login.user_id == user.id))
    log(db, admin, "account changed", f"user {user.id}", role=body.role, active=body.active, new_password=bool(body.password))
    db.commit()
    return show(user)


def missing(what):
    raise HTTPException(404, f"This {what} does not exist")


@router.get("/audit", dependencies=[Depends(require("admin"))])
def entries(before: int | None = None, db: Session = Depends(get_db)):
    query = select(AuditEntry).order_by(AuditEntry.id.desc()).limit(100)
    if before:
        query = query.where(AuditEntry.id < before)
    return [
        {
            "id": e.id,
            "at": e.created_at,
            "user": e.user.name if e.user else "Candidate or system",
            "action": e.action,
            "subject": e.subject,
            "details": e.details,
        }
        for e in db.scalars(query)
    ]
