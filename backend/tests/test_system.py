import json
import logging
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import Settings
from app.db import build_engine
from app.logs import JsonFormatter
from app.main import create_app


def settings_for(path: Path) -> Settings:
    return Settings(_env_file=None, database_url=f"sqlite:///{path}")


def test_health_reports_a_working_database(tmp_path: Path) -> None:
    with TestClient(create_app(settings_for(tmp_path / "test.db"))) as client:
        response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_reports_an_unusable_database(tmp_path: Path) -> None:
    broken = tmp_path / "broken.db"
    broken.mkdir()  # a directory cannot be opened as a database
    with TestClient(create_app(settings_for(broken))) as client:
        response = client.get("/api/health")
    assert response.status_code == 503
    assert response.json() == {"status": "error", "database": "unavailable"}


def test_config_exposes_only_map_settings(tmp_path: Path) -> None:
    with TestClient(create_app(settings_for(tmp_path / "test.db"))) as client:
        body = client.get("/api/config").json()
    assert set(body) == {"map_tile_url", "map_attribution"}


def test_request_log_omits_the_query_string(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    with TestClient(create_app(settings_for(tmp_path / "test.db"))) as client:
        client.get("/api/health?code=very-secret")
    lines = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    request = next(line for line in lines if line["logger"] == "app.request")
    assert request["path"] == "/api/health"
    assert "very-secret" not in json.dumps(
        [line for line in lines if line["logger"].startswith("app")]
    )
    assert isinstance(logging.getLogger().handlers[0].formatter, JsonFormatter)


def test_foreign_keys_are_enforced(tmp_path: Path) -> None:
    engine = build_engine(f"sqlite:///{tmp_path / 'test.db'}")
    with engine.connect() as connection:
        assert connection.execute(text("PRAGMA foreign_keys")).scalar() == 1
    engine.dispose()


def test_migrations_apply_revert_and_match_the_models(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'test.db'}"
    config = Config(Path(__file__).resolve().parents[1] / "alembic.ini")
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, "head")
    command.check(config)  # fails if the models and migrations have drifted apart
    command.downgrade(config, "base")
    command.upgrade(config, "head")
