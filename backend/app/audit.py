from app.models import AuditEntry


def log(db, user, action, subject, **details):
    """Use ids in the subject and details, not names, so nothing personal is left after a delete request."""
    db.add(AuditEntry(user_id=user and user.id, action=action, subject=subject, details=details))
