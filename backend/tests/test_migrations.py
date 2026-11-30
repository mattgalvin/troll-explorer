"""Upgrading a database that already holds data."""

from pathlib import Path

from sqlalchemy import inspect, text

from app.db import build_engine
from tests.conftest import migrate

NOW = "'2026-01-01 00:00:00'"


def test_adding_public_ids_keeps_existing_rows(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'test.db'}"
    migrate(url, "0004")
    engine = build_engine(url)
    with engine.begin() as db:
        db.execute(text(f"INSERT INTO users VALUES (1, 's', 'e@x', NULL, {NOW}, {NOW}, {NOW})"))
        for troll in (1, 2):
            db.execute(
                text(
                    "INSERT INTO trolls (id, user_id, name, latitude, longitude, status,"
                    f" created_at, updated_at) VALUES ({troll}, 1, 'T{troll}', 1, 2,"
                    f" 'unknown', {NOW}, {NOW})"
                )
            )
        db.execute(
            text(
                "INSERT INTO visits (id, user_id, troll_id, public_id, album_id, visit_date,"
                f" state, created_at, updated_at) VALUES (1, 1, 1, 'v', 'a', '2026-01-01',"
                f" 'draft', {NOW}, {NOW})"
            )
        )
        db.execute(
            text(
                "INSERT INTO photos (visit_id, public_id, catalog_id, asset_id, position,"
                f" is_cover, available, created_at, updated_at) VALUES (1, 'p', 'c', 'a', 0,"
                f" 1, 1, {NOW}, {NOW})"
            )
        )
    engine.dispose()

    migrate(url)

    engine = build_engine(url)
    with engine.connect() as db:
        ids = db.execute(text("SELECT public_id FROM trolls ORDER BY id")).scalars().all()
        assert len(set(ids)) == 2 and all(len(i) >= 12 for i in ids)
        for table in ("visits", "photos"):
            assert db.execute(text(f"SELECT count(*) FROM {table}")).scalar() == 1
        assert db.execute(text("PRAGMA foreign_key_check")).all() == []
        assert db.execute(text("PRAGMA foreign_keys")).scalar() == 1
    engine.dispose()


def test_removing_the_display_name_keeps_the_owner(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'test.db'}"
    migrate(url, "0005")
    engine = build_engine(url)
    with engine.begin() as db:
        db.execute(text(f"INSERT INTO users VALUES (1, 's', 'e@x', 'Name', {NOW}, {NOW}, {NOW})"))
        db.execute(
            text(
                "INSERT INTO trolls (id, user_id, public_id, name, latitude, longitude,"
                f" status, created_at, updated_at) VALUES (1, 1, 't', 'T', 1, 2, 'unknown',"
                f" {NOW}, {NOW})"
            )
        )
    engine.dispose()

    migrate(url)

    engine = build_engine(url)
    with engine.connect() as db:
        assert "display_name" not in {c["name"] for c in inspect(db).get_columns("users")}
        assert db.execute(text("SELECT email FROM users")).scalar() == "e@x"
        assert db.execute(text("SELECT user_id FROM trolls")).scalar() == 1
        assert db.execute(text("PRAGMA foreign_key_check")).all() == []
    engine.dispose()


def test_trolls_start_newest_visit_first(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'test.db'}"
    migrate(url, "0006")
    engine = build_engine(url)
    with engine.begin() as db:
        db.execute(text(f"INSERT INTO users VALUES (1, 's', 'e@x', {NOW}, {NOW}, {NOW})"))
        for troll, name in enumerate(["old", "zed", "new", "Abe"], start=1):
            db.execute(
                text(
                    "INSERT INTO trolls (id, user_id, public_id, name, latitude, longitude,"
                    f" status, created_at, updated_at) VALUES ({troll}, 1, 't{troll}',"
                    f" '{name}', 1, 2, 'unknown', {NOW}, {NOW})"
                )
            )
        for troll, day in ((1, "2025-01-01"), (3, "2026-01-01")):
            db.execute(
                text(
                    "INSERT INTO visits (user_id, troll_id, public_id, album_id, visit_date,"
                    f" state, created_at, updated_at) VALUES (1, {troll}, 'v{troll}', 'a',"
                    f" '{day}', 'draft', {NOW}, {NOW})"
                )
            )
    engine.dispose()

    migrate(url)

    engine = build_engine(url)
    with engine.connect() as db:
        order = db.execute(text("SELECT name FROM trolls ORDER BY position")).scalars().all()
        assert order == ["new", "old", "Abe", "zed"]
        assert db.execute(text("SELECT count(*) FROM visits")).scalar() == 2
        assert db.execute(text("PRAGMA foreign_key_check")).all() == []
    engine.dispose()
