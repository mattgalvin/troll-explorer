"""Server-side sessions and the dependency that protects private routes."""

import hashlib
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.auth.models import User, UserSession
from app.db import get_db, utc_now

# The __Host- prefix makes browsers require Secure, path "/" and no Domain attribute
SESSION_COOKIE = "__Host-session"
CSRF_HEADER = "X-CSRF-Token"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

Database = Annotated[Session, Depends(get_db)]


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(db: Session, user: User, days: int) -> str:
    """Add a session for the user and return the token for the cookie. The caller commits."""
    db.execute(delete(UserSession).where(UserSession.expires_at <= utc_now()))
    token = secrets.token_urlsafe(32)
    db.add(
        UserSession(
            user=user,
            token_hash=_hash(token),
            csrf_token=secrets.token_urlsafe(32),
            expires_at=utc_now() + timedelta(days=days),
        )
    )
    return token


def delete_session(db: Session, token: str) -> None:
    db.execute(delete(UserSession).where(UserSession.token_hash == _hash(token)))


def require_session(request: Request, db: Database) -> UserSession:
    """401 unless the owner is signed in; 403 for a state change without the CSRF token."""
    token = request.cookies.get(SESSION_COOKIE)
    found = None
    if token:
        found = db.scalar(
            select(UserSession).where(
                UserSession.token_hash == _hash(token), UserSession.expires_at > utc_now()
            )
        )
        # End the read now, which returns the database connection to the pool. Routes go on to
        # wait for Lightroom, and a page of images would otherwise hold every connection while
        # the event loop blocks waiting for one more.
        db.commit()
    # Checked on every request, so changing OWNER_EMAIL ends the old owner's access
    if found is None or not request.app.state.settings.is_owner(found.user.email):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in required")
    if request.method not in SAFE_METHODS:
        sent = request.headers.get(CSRF_HEADER, "")
        if not secrets.compare_digest(sent.encode(), found.csrf_token.encode()):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing or invalid CSRF token")
    return found


CurrentSession = Annotated[UserSession, Depends(require_session)]
