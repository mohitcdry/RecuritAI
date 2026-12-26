"""What candidates see about who is hiring. An admin sets it once."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.audit import log
from app.auth import require
from app.db import get_db
from app.models import Company, User

router = APIRouter(prefix="/api")


class CompanyForm(BaseModel):
    name: str = Field("", max_length=100)
    contact_email: str | None = Field(None, pattern=r"^\S+@\S+\.\S+$", max_length=200)
    reply_days: int = Field(7, ge=1, le=90)


@router.get("/company")
def read(db: Session = Depends(get_db)):
    """Open to everybody, because candidates have no login."""
    return CompanyForm.model_validate(db.get(Company, 1), from_attributes=True)


@router.put("/company")
def save(body: CompanyForm, admin: User = Depends(require("admin")), db: Session = Depends(get_db)):
    company = db.get(Company, 1)
    company.name, company.contact_email, company.reply_days = body.name.strip(), body.contact_email, body.reply_days
    log(db, admin, "company details changed", "company")
    db.commit()
