"""A published visit with photos to export, and helpers for looking at the result."""

import asyncio
import json
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.export.site import Report, export_site
from tests.lightroom_fakes import API, PICTURE, save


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
