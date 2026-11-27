import logging
import sys
import time
from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from joserfc.jwk import RSAKey
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.login import LoginAttempts, RateLimiter
from app.auth.models import User, UserSession
from app.config import Settings
from app.db import utc_now
from app.main import create_app
from tests.conftest import ORIGIN, OWNER, FakeGoogle

SESSION = "__Host-session"


def count(app: FastAPI, model: type[User] | type[UserSession]) -> int:
    with Session(app.state.engine) as db:
        return db.scalar(select(func.count()).select_from(model)) or 0


def csrf(client: TestClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.get("/api/me").json()["csrf_token"]}


def test_start_sends_the_browser_to_google(client: TestClient, fake_google: FakeGoogle) -> None:
    query = fake_google.start(client)
    assert query["client_id"] == "client-id"
    assert query["redirect_uri"] == f"{ORIGIN}/auth/google/callback"
    assert query["scope"] == "openid email"
    assert query["code_challenge_method"] == "S256"


def test_owner_can_sign_in(client: TestClient, app: FastAPI, fake_google: FakeGoogle) -> None:
    query = fake_google.start(client)
    response = client.get(
        "/auth/google/callback", params={"code": "auth-code", "state": query["state"]}
    )
    assert (response.status_code, response.headers["location"]) == (303, "/")
    cookie = next(c for c in response.headers.get_list("set-cookie") if c.startswith(SESSION))
    for flag in ("HttpOnly", "Secure", "SameSite=lax", "Path=/", "Max-Age=2592000"):
        assert flag in cookie
    assert fake_google.challenge_matches(query["code_challenge"])
    me = client.get("/api/me")
    assert me.status_code == 200
    assert me.json()["email"] == OWNER
    assert me.headers["cache-control"] == "no-store"
    with Session(app.state.engine) as db:
        stored = db.scalars(select(UserSession)).one()
        assert client.cookies[SESSION] != stored.token_hash  # only the hash is kept


def test_owner_email_ignores_case(client: TestClient, fake_google: FakeGoogle) -> None:
    fake_google.claims = {"email": OWNER.upper()}
    assert fake_google.sign_in(client).headers["location"] == "/"


@pytest.mark.parametrize(
    "claims",
    [{"email": "someone@example.com"}, {"email_verified": False}, {"email_verified": None}],
)
def test_other_accounts_are_refused_and_leave_no_record(
    client: TestClient, app: FastAPI, fake_google: FakeGoogle, claims: dict[str, Any]
) -> None:
    fake_google.claims = claims
    response = fake_google.sign_in(client)
    assert response.headers["location"] == "/?error=not_allowed"
    assert (count(app, User), count(app, UserSession)) == (0, 0)
    assert client.get("/api/me").status_code == 401


@pytest.mark.parametrize(
    "claims",
    [
        {"aud": "another-client"},
        {"iss": "https://evil.example"},
        {"exp": int(time.time()) - 3600},
        {"exp": None},
        {"nonce": "wrong"},
        {"nonce": None},
        {"sub": None},
        {"email": None},
    ],
)
def test_untrustworthy_id_tokens_are_rejected(
    client: TestClient, app: FastAPI, fake_google: FakeGoogle, claims: dict[str, Any]
) -> None:
    fake_google.claims = claims
    assert fake_google.sign_in(client).headers["location"] == "/?error=failed"
    assert count(app, User) == 0


def test_a_token_signed_with_another_key_is_rejected(
    client: TestClient, fake_google: FakeGoogle
) -> None:
    fake_google.signing_key = RSAKey.generate_key(2048, parameters={"kid": "test-key"})
    assert fake_google.sign_in(client).headers["location"] == "/?error=failed"


def test_a_google_error_is_reported(client: TestClient, fake_google: FakeGoogle) -> None:
    fake_google.token_status = 400
    assert fake_google.sign_in(client).headers["location"] == "/?error=failed"


def test_cancelling_at_google(client: TestClient, fake_google: FakeGoogle) -> None:
    query = fake_google.start(client)
    response = client.get(
        "/auth/google/callback", params={"error": "access_denied", "state": query["state"]}
    )
    assert response.headers["location"] == "/?error=cancelled"
    assert not fake_google.token_requests


def test_wrong_state_is_rejected(client: TestClient, fake_google: FakeGoogle) -> None:
    fake_google.start(client)
    response = client.get("/auth/google/callback", params={"code": "c", "state": "wrong"})
    assert response.headers["location"] == "/?error=expired"
    assert not fake_google.token_requests


def test_callback_from_another_browser_is_rejected(
    client: TestClient, fake_google: FakeGoogle
) -> None:
    query = fake_google.start(client)
    client.cookies.clear()
    response = client.get("/auth/google/callback", params={"code": "c", "state": query["state"]})
    assert response.headers["location"] == "/?error=expired"


def test_a_sign_in_cannot_be_replayed(client: TestClient, fake_google: FakeGoogle) -> None:
    query = fake_google.start(client)
    key = client.cookies["__Host-login"]
    params = {"code": "c", "state": query["state"]}
    client.get("/auth/google/callback", params=params)
    client.cookies.set("__Host-login", key)
    replay = client.get("/auth/google/callback", params=params)
    assert replay.headers["location"] == "/?error=expired"
    assert len(fake_google.token_requests) == 1


def test_signing_in_again_replaces_the_session(
    client: TestClient, app: FastAPI, fake_google: FakeGoogle
) -> None:
    fake_google.sign_in(client)
    fake_google.sign_in(client)
    assert (count(app, User), count(app, UserSession)) == (1, 1)


def test_sign_in_not_configured(settings: Settings) -> None:
    unconfigured = settings.model_copy(update={"owner_email": ""})
    with TestClient(create_app(unconfigured), base_url=ORIGIN, follow_redirects=False) as client:
        response = client.get("/auth/google/start")
    assert response.headers["location"] == "/?error=not_configured"


@pytest.mark.parametrize(
    ("method", "path"), [("GET", "/api/me"), ("PATCH", "/api/me"), ("POST", "/auth/logout")]
)
def test_private_routes_need_a_session(client: TestClient, method: str, path: str) -> None:
    assert client.request(method, path, json={"display_name": "x"}).status_code == 401
    client.cookies.set(SESSION, "made-up")
    assert client.request(method, path, json={"display_name": "x"}).status_code == 401


@pytest.mark.parametrize("headers", [{}, {"X-CSRF-Token": "wrong"}])
@pytest.mark.parametrize(("method", "path"), [("PATCH", "/api/me"), ("POST", "/auth/logout")])
def test_changes_need_the_csrf_token(
    client: TestClient,
    fake_google: FakeGoogle,
    method: str,
    path: str,
    headers: dict[str, str],
) -> None:
    fake_google.sign_in(client)
    response = client.request(method, path, json={"display_name": "x"}, headers=headers)
    assert response.status_code == 403
    assert client.get("/api/me").json()["display_name"] is None


def test_sign_out_ends_the_session_on_the_server(
    client: TestClient, app: FastAPI, fake_google: FakeGoogle
) -> None:
    fake_google.sign_in(client)
    token = client.cookies[SESSION]
    assert client.post("/auth/logout", headers=csrf(client)).status_code == 204
    assert count(app, UserSession) == 0
    client.cookies.set(SESSION, token)
    assert client.get("/api/me").status_code == 401


def test_sessions_expire(client: TestClient, app: FastAPI, fake_google: FakeGoogle) -> None:
    fake_google.sign_in(client)
    with Session(app.state.engine) as db:
        db.scalars(select(UserSession)).one().expires_at = utc_now() - timedelta(seconds=1)
        db.commit()
    assert client.get("/api/me").status_code == 401


def test_changing_the_owner_ends_access(
    client: TestClient, app: FastAPI, fake_google: FakeGoogle
) -> None:
    fake_google.sign_in(client)
    app.state.settings.owner_email = "new-owner@example.com"
    assert client.get("/api/me").status_code == 401


def test_display_name_is_saved_tidied_and_cleared(
    client: TestClient, fake_google: FakeGoogle
) -> None:
    fake_google.sign_in(client)
    headers = csrf(client)

    def save(name: str | None) -> tuple[int, Any]:
        response = client.patch("/api/me", json={"display_name": name}, headers=headers)
        return response.status_code, response.json().get("display_name")

    assert save("  Troll Hunter ") == (200, "Troll Hunter")
    fake_google.sign_in(client)  # kept across sign-ins
    headers = csrf(client)
    assert client.get("/api/me").json()["display_name"] == "Troll Hunter"
    assert save("   ") == (200, None)
    assert save("x" * 81)[0] == 422
    assert save("two\nlines")[0] == 422


def test_sign_in_is_rate_limited(settings: Settings) -> None:
    limited = settings.model_copy(update={"sign_in_attempts_per_minute": 2})
    with TestClient(create_app(limited), base_url=ORIGIN, follow_redirects=False) as client:
        codes = [client.get("/auth/google/start").status_code for _ in range(3)]
    assert codes == [303, 303, 429]


def test_rate_limit_window_passes(monkeypatch: pytest.MonkeyPatch) -> None:
    now = [100.0]
    monkeypatch.setattr("app.auth.login.time.monotonic", lambda: now[0])
    limiter = RateLimiter(1, 60)
    assert limiter.allow("a") and not limiter.allow("a") and limiter.allow("b")
    now[0] += 61
    assert limiter.allow("a")


def test_login_attempts_expire_and_are_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    attempts = LoginAttempts(capacity=2)
    first, _ = attempts.start()
    second, _ = attempts.start()
    attempts.start()
    assert attempts.take(first) is None
    monkeypatch.setattr("app.auth.login.time.monotonic", lambda: 10**12)
    assert attempts.take(second) is None


def test_logs_hold_no_codes_secrets_or_email(
    client: TestClient, fake_google: FakeGoogle, capsys: pytest.CaptureFixture[str]
) -> None:
    handler = logging.getLogger().handlers[0]
    assert isinstance(handler, logging.StreamHandler)
    handler.setStream(sys.stdout)  # the app was built before this test's capture began
    fake_google.sign_in(client)
    fake_google.claims = {"email": "intruder@example.com"}
    fake_google.sign_in(client)
    output = capsys.readouterr().out
    assert "Owner signed in" in output and "not the owner account" in output
    # httpx test-client lines record the full test URL; only the application's lines matter
    ours = "\n".join(line for line in output.splitlines() if '"logger": "app.' in line)
    for secret in ("auth-code", "client-secret", OWNER, "intruder@example.com"):
        assert secret not in ours
