"""Sign-in, sign-out and the owner's account."""

import logging
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select

from app.auth import google
from app.auth.login import ATTEMPT_SECONDS
from app.auth.models import User
from app.auth.sessions import (
    SESSION_COOKIE,
    CurrentSession,
    Database,
    create_session,
    delete_session,
)
from app.db import utc_now

router = APIRouter(tags=["account"])
logger = logging.getLogger(__name__)

LOGIN_COOKIE = "__Host-login"


def limit_sign_in(request: Request) -> None:
    client = request.client.host if request.client else "unknown"
    if not request.app.state.sign_in_limiter.allow(client):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many sign-in attempts. Wait a minute and try again.",
            headers={"Retry-After": "60"},
        )


def _back_to_app(error: str | None = None) -> RedirectResponse:
    response = RedirectResponse(
        f"/?error={error}" if error else "/", status_code=status.HTTP_303_SEE_OTHER
    )
    response.delete_cookie(LOGIN_COOKIE, secure=True, httponly=True, samesite="lax")
    return response


@router.get("/auth/google/start", dependencies=[Depends(limit_sign_in)])
def start_sign_in(request: Request) -> RedirectResponse:
    settings = request.app.state.settings
    if not settings.sign_in_configured:
        return _back_to_app("not_configured")
    key, attempt = request.app.state.login_attempts.start()
    response = RedirectResponse(
        google.authorization_url(settings, attempt.state, attempt.nonce, attempt.verifier),
        status_code=status.HTTP_303_SEE_OTHER,
    )
    response.set_cookie(
        LOGIN_COOKIE,
        key,
        max_age=ATTEMPT_SECONDS,
        secure=True,
        httponly=True,
        samesite="lax",  # sent on the top-level redirect back from Google
    )
    return response


@router.get("/auth/google/callback", dependencies=[Depends(limit_sign_in)])
async def finish_sign_in(
    request: Request, db: Database, code: str = "", state: str = "", error: str = ""
) -> RedirectResponse:
    settings = request.app.state.settings
    attempt = request.app.state.login_attempts.take(request.cookies.get(LOGIN_COOKIE, ""))
    if attempt is None or not secrets.compare_digest(state.encode(), attempt.state.encode()):
        logger.warning("Sign-in rejected: missing, expired or mismatched state")
        return _back_to_app("expired")
    if error or not code:
        logger.info("Sign-in cancelled or refused at Google")
        return _back_to_app("cancelled")
    try:
        identity = await google.fetch_identity(settings, code, attempt.nonce, attempt.verifier)
    except google.SignInError as failure:
        logger.warning("Sign-in failed: %s", failure)
        return _back_to_app("failed")
    if not (identity.email_verified and settings.is_owner(identity.email)):
        logger.warning("Sign-in refused: not the owner account")
        return _back_to_app("not_allowed")

    # The database calls below are quick local SQLite work
    user = db.scalar(select(User).where(User.google_sub == identity.subject))
    if user is None:
        user = User(google_sub=identity.subject)
        db.add(user)
    user.email = identity.email
    user.last_sign_in_at = utc_now()
    if previous := request.cookies.get(SESSION_COOKIE):
        delete_session(db, previous)
    token = create_session(db, user, settings.session_days)
    db.commit()
    logger.info("Owner signed in")

    response = _back_to_app()
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=settings.session_days * 86400,
        secure=True,
        httponly=True,
        samesite="lax",
    )
    return response


class Account(BaseModel):
    email: str
    display_name: str | None
    csrf_token: str


class AccountUpdate(BaseModel):
    display_name: str | None = Field(max_length=80)

    @field_validator("display_name", mode="before")
    @classmethod
    def tidy(cls, value: object) -> object:
        if isinstance(value, str):
            value = value.strip() or None
            if value and not value.isprintable():
                raise ValueError("The name contains characters that cannot be shown")
        return value


def _account(session: CurrentSession, response: Response) -> Account:
    response.headers["Cache-Control"] = "no-store"
    return Account(
        email=session.user.email,
        display_name=session.user.display_name,
        csrf_token=session.csrf_token,
    )


@router.get("/api/me")
def read_account(session: CurrentSession, response: Response) -> Account:
    return _account(session, response)


@router.patch("/api/me")
def update_account(
    change: AccountUpdate, session: CurrentSession, db: Database, response: Response
) -> Account:
    session.user.display_name = change.display_name
    db.commit()
    return _account(session, response)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def sign_out(request: Request, _: CurrentSession, db: Database, response: Response) -> None:
    delete_session(db, request.cookies[SESSION_COOKIE])
    db.commit()
    response.delete_cookie(SESSION_COOKIE, secure=True, httponly=True, samesite="lax")
