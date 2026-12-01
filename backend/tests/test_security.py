"""Checks that cover the application as a whole, so that new routes cannot escape them."""

import re
import stat
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings
from app.db import build_engine
from app.main import create_app
from tests.conftest import ORIGIN, FakeGoogle

# Everything a signed-out visitor may ask for. Any other route must refuse them.
OPEN = {
    ("GET", "/api/config"),
    ("GET", "/api/health"),
    ("GET", "/api/public/images/{photo_id}/{size}"),
    ("GET", "/api/public/map"),
    ("GET", "/api/public/visits"),
    ("GET", "/api/public/visits/{visit_id}"),
    ("GET", "/auth/google/callback"),
    ("GET", "/auth/google/start"),
}
CHANGING = {"POST", "PUT", "PATCH", "DELETE"}


def private_routes(app: FastAPI) -> list[tuple[str, str]]:
    """Every route not listed as open, with its parameters filled in."""
    found = {
        (method.upper(), path)
        for path, methods in app.openapi()["paths"].items()
        for method in methods
    }
    assert found >= OPEN, "a route listed as open no longer exists"
    return sorted(
        (method, re.sub(r"\{size\}", "640", path).replace("{", "").replace("}", ""))
        for method, path in found - OPEN
    )


def test_every_private_route_refuses_a_signed_out_request(app: FastAPI, client: TestClient) -> None:
    routes = private_routes(app)
    assert len(routes) > 20
    for method, path in routes:
        assert client.request(method, path).status_code == 401, f"{method} {path}"


@pytest.mark.parametrize("headers", [{}, {"X-CSRF-Token": "wrong"}])
def test_every_change_needs_the_csrf_token(
    app: FastAPI, client: TestClient, fake_google: FakeGoogle, headers: dict[str, str]
) -> None:
    fake_google.sign_in(client)
    changing = [route for route in private_routes(app) if route[0] in CHANGING]
    assert len(changing) > 10
    for method, path in changing:
        response = client.request(method, path, headers=headers)
        assert response.status_code == 403, f"{method} {path}"


@pytest.mark.parametrize("path", ["/api/config", "/api/trolls", "/api/nothing"])
def test_answers_carry_protective_headers(client: TestClient, path: str) -> None:
    headers = client.get(path).headers
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["x-frame-options"] == "DENY"
    assert headers["referrer-policy"] == "same-origin"
    assert headers["cache-control"] == "no-store"


def test_the_interactive_api_page_is_off_unless_asked_for(settings: Settings) -> None:
    for enabled, expected in ((False, 404), (True, 200)):
        app = create_app(settings.model_copy(update={"api_docs": enabled}))
        with TestClient(app, base_url=ORIGIN) as client:
            assert client.get("/api/docs").status_code == expected
            assert client.get("/api/openapi.json").status_code == 200


@pytest.mark.parametrize("existing", [False, True])
def test_only_the_owner_can_read_the_database_file(tmp_path: Path, existing: bool) -> None:
    database = tmp_path / "data" / "private.db"
    if existing:
        database.parent.mkdir()
        database.touch(mode=0o644)
    engine = build_engine(f"sqlite:///{database}")
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    engine.dispose()
    assert stat.S_IMODE(database.stat().st_mode) == 0o600


def test_database_errors_do_not_repeat_stored_values(tmp_path: Path) -> None:
    engine = build_engine(f"sqlite:///{tmp_path / 'errors.db'}")
    with engine.connect() as connection, pytest.raises(SQLAlchemyError) as failure:
        connection.execute(text("SELECT * FROM missing WHERE secret = :v"), {"v": "do-not-log"})
    engine.dispose()
    assert "do-not-log" not in str(failure.value)
