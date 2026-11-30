"""The static site export: what is written, what is refused and what is fetched."""

import asyncio
import json
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.config import Settings
from app.export import __main__ as command
from app.export.checks import check_site
from app.export.errors import ExportError
from app.export.site import Report, export_site
from app.trolls.models import Troll
from app.visits.models import Visit
from tests.conftest import OWNER
from tests.lightroom_fakes import API, CLEAN, PICTURE, save


@pytest.fixture
def rendition(router: respx.MockRouter) -> respx.Route:
    route = router.get(url__regex=rf"{API}/catalogs/cat/assets/a\d/renditions/\w+")
    route.mock(return_value=httpx.Response(200, content=PICTURE))
    return route


@pytest.fixture
def paths(tmp_path: Path) -> tuple[Path, Path]:
    return tmp_path / "site", tmp_path / "cache"


def create(client: TestClient, publish: bool = True, **changes: Any) -> dict[str, Any]:
    response = save(client, **changes)
    assert response.status_code == 201, response.text
    visit: dict[str, Any] = response.json()["visits"][0]
    if publish:
        assert client.post(f"/api/visits/{visit['id']}/publish").status_code == 200
    return visit


@pytest.fixture
def published(connected: TestClient, album: respx.Route) -> dict[str, Any]:
    return create(connected, country="Denmark", story="Our walk", title="Spring")


def export(app: FastAPI, paths: tuple[Path, Path], **options: Any) -> Report:
    settings: Settings = app.state.settings
    return asyncio.run(
        export_site(app.state.engine, settings, app.state.library, *paths, **options)
    )


def read(paths: tuple[Path, Path], name: str) -> Any:
    return json.loads((paths[0] / name).read_text())


def files(folder: Path) -> set[str]:
    return {p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()}


def expected(*visits: dict[str, Any]) -> set[str]:
    names = {"data/gallery.json", "data/map.json", "data/config.json"}
    for visit in visits:
        names.add(f"data/visits/{visit['id']}.json")
        names |= {
            f"images/{photo['id']}-{size}.jpg"
            for photo in visit["photos"]
            for size in ("640", "2048")
        }
    return names


# --- What is written ---------------------------------------------------------


def test_writes_the_public_view_of_published_visits(
    app: FastAPI,
    connected: TestClient,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    report = export(app, paths)
    assert (report.visits, report.photos, report.fetched, report.reused) == (1, 2, 4, 0)
    assert files(paths[0]) == expected(published)
    assert report.bytes == sum(p.stat().st_size for p in paths[0].rglob("*") if p.is_file())

    # The same answers as the application's public pages
    visit = read(paths, f"data/visits/{published['id']}.json")
    assert visit == connected.get(f"/api/public/visits/{published['id']}").json()
    assert read(paths, "data/map.json") == connected.get("/api/public/map").json()
    assert read(paths, "data/config.json") == connected.get("/api/config").json()
    listing = connected.get("/api/public/visits").json()
    gallery = read(paths, "data/gallery.json")
    assert gallery["countries"] == listing["countries"] == ["Denmark"]
    assert gallery["trolls"] == listing["trolls"]
    entry = gallery["visits"][0]
    assert entry.pop("troll_id") == visit["troll"]["id"]
    assert entry == listing["visits"][0]

    for photo in visit["photos"]:
        for size in ("640", "2048"):
            assert (paths[0] / f"images/{photo['id']}-{size}.jpg").read_bytes() == CLEAN
    assert {str(call.request.url).rsplit("/", 1)[1] for call in rendition.calls} == {
        "640",
        "2048",
    }


def test_drafts_and_private_values_never_appear(
    app: FastAPI,
    connected: TestClient,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    draft = create(connected, publish=False, album_id="sallie", name="Secret Sallie")
    export(app, paths)
    assert files(paths[0]) == expected(published)
    everything = b"".join(p.read_bytes() for p in paths[0].rglob("*") if p.is_file())
    for private in (draft["id"], draft["photos"][0]["id"], "Secret Sallie", OWNER, "sallie"):
        assert private.encode() not in everything
    for key in ("asset_id", "album_id", "catalog_id", "email", "user_id", "state"):
        assert f'"{key}"'.encode() not in everything


def test_unpublished_and_stray_files_go(
    app: FastAPI,
    connected: TestClient,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    other = create(connected, album_id="sallie", name="Sallie", visit_date="2027-01-01")
    export(app, paths)
    assert files(paths[0]) == expected(published, other)
    (paths[0] / "stray.txt").write_text("left over")

    connected.post(f"/api/visits/{other['id']}/unpublish")
    export(app, paths)
    assert files(paths[0]) == expected(published)
    assert [v["id"] for v in read(paths, "data/gallery.json")["visits"]] == [published["id"]]
    # Nor are copies of its photos kept
    assert files(paths[1]) == {
        name.removeprefix("images/") for name in expected(published) if name.startswith("images/")
    }


def test_an_empty_site_must_be_asked_for(app: FastAPI, paths: tuple[Path, Path]) -> None:
    with pytest.raises(ExportError, match="--allow-empty"):
        export(app, paths)
    assert not paths[0].exists()
    assert export(app, paths, allow_empty=True).visits == 0
    assert files(paths[0]) == expected()


# --- Fetching and the cache --------------------------------------------------


def test_photos_are_fetched_once_unless_refreshed(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    export(app, paths)
    again = export(app, paths)
    assert (again.fetched, again.reused, rendition.call_count) == (0, 4, 4)
    refreshed = export(app, paths, refresh_images=True)
    assert (refreshed.fetched, refreshed.reused, rendition.call_count) == (4, 0, 8)


def test_cached_photos_need_no_lightroom_connection(
    app: FastAPI,
    connected: TestClient,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    export(app, paths)
    connected.delete("/api/lightroom/connection")
    assert export(app, paths).reused == 4
    with pytest.raises(ExportError, match="Connect your Lightroom account"):
        export(app, paths, refresh_images=True)
    assert not paths[0].exists()


def test_a_damaged_copy_is_fetched_again(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    export(app, paths)
    sorted(paths[1].iterdir())[0].write_bytes(PICTURE)  # holds metadata
    report = export(app, paths)
    assert (report.fetched, report.reused) == (1, 3)


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(403),
        httpx.Response(500),
        httpx.Response(200, content=b"not a picture"),
    ],
)
def test_a_failed_photo_leaves_no_output(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
    answer: httpx.Response,
) -> None:
    export(app, paths)  # an earlier good export must not survive either
    rendition.mock(return_value=answer)
    with pytest.raises(ExportError, match="Could not fetch photo 1 of Big Pete"):
        export(app, paths, refresh_images=True)
    assert not paths[0].exists()
    assert not paths[0].with_name("site.partial").exists()
    assert len(files(paths[1])) == 4  # the copies are kept for next time


def test_every_deleted_photo_is_named(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    rendition.mock(return_value=httpx.Response(404))
    with pytest.raises(ExportError) as failure:
        export(app, paths)
    assert "photo 1 of Big Pete" in str(failure.value)
    assert "photo 2 of Big Pete" in str(failure.value)
    assert not paths[0].exists()


def test_waits_when_rate_limited(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
    no_waiting: list[float],
) -> None:
    limited = httpx.Response(429, headers={"Retry-After": "90"})
    rendition.side_effect = [limited] + [httpx.Response(200, content=PICTURE)] * 4
    messages: list[str] = []
    assert export(app, paths, report=messages.append).fetched == 4
    assert 90 in no_waiting
    assert "Lightroom is limiting requests. Waiting 90 seconds." in messages


def test_gives_up_if_the_limit_does_not_lift(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    rendition.mock(return_value=httpx.Response(429, headers={"Retry-After": "90"}))
    with pytest.raises(ExportError, match="limiting requests"):
        export(app, paths)
    assert rendition.call_count == 6


def test_another_adobe_account_is_refused(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    from app.visits.models import Photo

    with Session(app.state.engine) as db:
        db.execute(update(Photo).values(catalog_id="another-catalog"))
        db.commit()
    with pytest.raises(ExportError, match="does not hold"):
        export(app, paths)
    assert rendition.call_count == 0


def test_changes_during_the_export_stop_it(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    def withdraw(_: httpx.Request) -> httpx.Response:
        with Session(app.state.engine) as db:
            db.execute(update(Visit).values(state="draft"))
            db.commit()
        return httpx.Response(200, content=PICTURE)

    rendition.mock(side_effect=withdraw)
    with pytest.raises(ExportError, match="changed during the export"):
        export(app, paths)
    assert not paths[0].exists()


# --- Output checks -----------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "kind"),
    [
        (OWNER.upper(), "owner email"),
        ("adobe-secret", "Adobe client secret"),
        ("google-subject-1", "Google account ID"),
    ],
)
def test_a_private_value_in_the_text_stops_the_export(
    app: FastAPI,
    connected: TestClient,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
    value: str,
    kind: str,
) -> None:
    connected.patch(
        f"/api/visits/{published['id']}",
        json={"visit_date": "2026-05-01", "story": f"Note: {value}"},
    )
    with pytest.raises(ExportError) as failure:
        export(app, paths)
    assert f"contains a private value ({kind})" in str(failure.value)
    assert value not in str(failure.value)  # the message does not repeat it
    assert not paths[0].exists()


def test_short_identifiers_match_only_whole_values(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> None:
    with Session(app.state.engine) as db:
        db.execute(update(Troll).values(description="A pete and a cat", region="Sjælland"))
        db.commit()
    export(app, paths)  # "pete" and "cat" are identifiers here, but also ordinary words
    with Session(app.state.engine) as db:
        db.execute(update(Troll).values(region="pete"))
        db.commit()
    with pytest.raises(ExportError, match="Lightroom album ID"):
        export(app, paths)


@pytest.mark.parametrize(
    ("damage", "problem"),
    [
        (lambda root, image: (root / "notes.txt").write_text("x"), "notes.txt: unexpected file"),
        (lambda root, image: image.write_bytes(PICTURE), "free of metadata"),
        (lambda root, image: image.unlink(), "missing"),
        (
            lambda root, image: (root / "images/other-640.jpg").write_bytes(CLEAN),
            "not used by any visit",
        ),
        (lambda root, image: (root / "link").symlink_to(image), "links are not allowed"),
        (lambda root, image: (root / "data/map.json").write_text("{"), "cannot be read"),
        (lambda root, image: (root / "data/gallery.json").unlink(), "cannot be read"),
    ],
)
def test_the_checks_find_damaged_output(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
    damage: Any,
    problem: str,
) -> None:
    export(app, paths)
    check_site(paths[0], [])
    damage(paths[0], sorted((paths[0] / "images").iterdir())[0])
    with pytest.raises(ExportError, match=problem):
        check_site(paths[0], [])


def test_the_site_size_is_limited(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("app.export.site.SIZE_WARNING", 10)
    messages: list[str] = []
    export(app, paths, report=messages.append)
    assert any(message.startswith("Warning") for message in messages)
    monkeypatch.setattr("app.export.checks.SIZE_LIMIT", 10)
    with pytest.raises(ExportError, match="the limit is"):
        export(app, paths)
    assert not paths[0].exists()


# --- The command -------------------------------------------------------------


def test_the_command_reports_success_and_failure(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(command, "get_settings", lambda: app.state.settings)
    monkeypatch.setattr(command, "OUTPUT", paths[0])
    monkeypatch.setattr(command, "CACHE", paths[1])
    capsys.readouterr()
    assert command.main([]) == 0
    assert "Exported 1 visits and 2 photos" in capsys.readouterr().out
    rendition.mock(return_value=httpx.Response(404))
    assert command.main(["--refresh-images"]) == 1
    assert "Export failed." in capsys.readouterr().err


def test_the_command_explains_an_unprepared_database(
    settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    empty = settings.model_copy(update={"database_url": f"sqlite:///{tmp_path / 'empty.db'}"})
    monkeypatch.setattr(command, "get_settings", lambda: empty)
    monkeypatch.setattr(command, "OUTPUT", tmp_path / "site")
    assert command.main([]) == 1
    assert "database could not be read" in capsys.readouterr().err
