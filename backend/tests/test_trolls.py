import asyncio
from typing import Any

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.trolls.models import Troll
from app.visits.models import Photo, Visit
from tests.lightroom_fakes import API, asset, lr


def located(id: str, day: str, latitude: float, longitude: float) -> dict[str, Any]:
    return asset(
        id,
        captureDate=f"{day}T10:00:00",
        location={"latitude": latitude, "longitude": longitude},
        importSource={"originalWidth": 600, "originalHeight": 400},
    )


PHOTOS = [
    located("a1", "2026-05-02", 55.0, 12.0),
    located("a2", "2026-05-01", 55.002, 12.002),
    located("a3", "2026-05-03", 55.004, 12.004),
    asset("a4"),
]


@pytest.fixture
def album(router: respx.MockRouter) -> respx.Route:
    """The "pete" album, served in two pages."""

    def answer(request: httpx.Request) -> httpx.Response:
        if "page" in request.url.params:
            return lr({"resources": PHOTOS[2:]})
        assert request.url.params["limit"] == "500"
        return lr(
            {
                "base": f"{API}/catalogs/cat/",
                "resources": PHOTOS[:2],
                "links": {"next": {"href": "albums/pete/assets?page=2"}},
            }
        )

    route = router.get(url__regex=rf"{API}/catalogs/cat/albums/(pete|sallie)/assets")
    route.mock(side_effect=answer)
    return route


def new_troll(**changes: Any) -> dict[str, Any]:
    return {
        "album_id": "pete",
        "name": "Big Pete",
        "latitude": 55.002,
        "longitude": 12.002,
        "visit_date": "2026-05-01",
        "photo_ids": ["a3", "a1"],
    } | changes


def save(client: TestClient, **changes: Any) -> httpx.Response:
    response: httpx.Response = client.post("/api/trolls/with-visit", json=new_troll(**changes))
    return response


def counts(app: FastAPI) -> tuple[int, int, int]:
    with Session(app.state.engine) as db:
        troll, visit, photo = (
            db.scalar(select(func.count()).select_from(model)) or 0
            for model in (Troll, Visit, Photo)
        )
    return troll, visit, photo


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/lightroom/albums/pete/summary"),
        ("GET", "/api/trolls/used-albums"),
        ("GET", "/api/trolls/1"),
        ("POST", "/api/trolls/duplicate-check"),
        ("POST", "/api/trolls/with-visit"),
    ],
)
def test_signed_out_visitors_get_nothing(
    client: TestClient, router: respx.MockRouter, method: str, path: str
) -> None:
    assert client.request(method, path, json=new_troll()).status_code == 401
    assert not router.calls


@pytest.mark.parametrize("path", ["/api/trolls/duplicate-check", "/api/trolls/with-visit"])
def test_posts_need_the_csrf_token(connected: TestClient, app: FastAPI, path: str) -> None:
    del connected.headers["X-CSRF-Token"]
    assert connected.post(path, json=new_troll()).status_code == 403
    assert counts(app) == (0, 0, 0)


def test_summary_prefills_from_the_whole_album(connected: TestClient, album: respx.Route) -> None:
    summary = connected.get("/api/lightroom/albums/pete/summary").json()
    assert summary["name"] == "Big Pete"
    assert summary["visit_date"] == "2026-05-01"  # earliest, not first listed
    assert (summary["latitude"], summary["longitude"]) == (55.002, 12.002)
    assert [p["id"] for p in summary["photos"]] == ["a1", "a2", "a3", "a4"]
    assert "latitude" not in summary["photos"][0]
    assert summary["troll_id"] is None
    assert album.call_count == 2


def test_summary_of_an_empty_album_leaves_values_blank(
    connected: TestClient, router: respx.MockRouter
) -> None:
    router.get(url__regex=r".*/albums/pete/assets").mock(return_value=lr({"resources": []}))
    summary = connected.get("/api/lightroom/albums/pete/summary").json()
    assert summary["visit_date"] is None and summary["latitude"] is None
    assert summary["photos"] == []


@pytest.mark.parametrize("album_id", ["unknown", "trolls"])
def test_only_albums_can_be_used(connected: TestClient, app: FastAPI, album_id: str) -> None:
    assert connected.get(f"/api/lightroom/albums/{album_id}/summary").status_code == 404
    assert save(connected, album_id=album_id).status_code == 404
    assert counts(app) == (0, 0, 0)


def test_saving_creates_a_troll_with_a_draft_visit(
    connected: TestClient, app: FastAPI, album: respx.Route
) -> None:
    response = save(
        connected,
        name="  Big Pete ",
        description="A troll",
        country=" Denmark ",
        region="",
        year_built=2019,
        official_url="https://example.com/pete",
        status="active",
        title="First visit",
        story="We **walked**.",
    )
    assert response.status_code == 201, response.text
    troll = response.json()
    assert (troll["name"], troll["country"], troll["region"]) == ("Big Pete", "Denmark", None)
    [visit] = troll["visits"]
    assert (visit["state"], visit["visit_date"]) == ("draft", "2026-05-01")
    assert [(p["asset_id"], p["is_cover"]) for p in visit["photos"]] == [
        ("a3", True),  # selection order is kept; the first selected is the cover
        ("a1", False),
    ]
    assert counts(app) == (1, 1, 2)
    with Session(app.state.engine) as db:
        first = db.scalars(select(Photo).order_by(Photo.position)).first()
        assert first and (first.catalog_id, first.latitude, first.width) == ("cat", 55.004, 600)
        stored = db.scalars(select(Visit)).one()
        assert stored.album_id == "pete" and stored.published_at is None
    assert connected.get(f"/api/trolls/{troll['id']}").json() == troll
    assert connected.get("/api/trolls/used-albums").json() == {"pete": troll["id"]}
    summary = connected.get("/api/lightroom/albums/pete/summary").json()
    assert summary["troll_id"] == troll["id"]


def test_a_chosen_cover_and_a_visit_without_photos(
    connected: TestClient, album: respx.Route
) -> None:
    chosen = save(connected, cover_photo_id="a1").json()["visits"][0]["photos"]
    assert [p["is_cover"] for p in chosen] == [False, True]
    empty = save(connected, album_id="sallie", photo_ids=[])
    assert empty.status_code == 201 and empty.json()["visits"][0]["photos"] == []


def test_empty_optional_fields_are_accepted(connected: TestClient, album: respx.Route) -> None:
    fields = ("description", "country", "region", "year_built", "official_url", "title", "story")
    response = save(connected, **dict.fromkeys(fields))
    assert response.status_code == 201, response.text


def test_only_name_location_and_date_are_required(
    connected: TestClient, album: respx.Route
) -> None:
    minimal = {k: v for k, v in new_troll().items() if k != "photo_ids"}
    assert connected.post("/api/trolls/with-visit", json=minimal).status_code == 201


@pytest.mark.parametrize(
    "changes",
    [
        {"country": "x" * 81},
        {"description": "x" * 5001},
        {"name": "   "},
        {"name": "x" * 121},
        {"latitude": None},
        {"latitude": 91},
        {"longitude": -181},
        {"visit_date": None},
        {"visit_date": "2026-02-30"},
        {"year_built": 1600},
        {"official_url": "javascript:alert(1)"},
        {"status": "lost"},
        {"story": "x" * 20001},
        {"photo_ids": ["a1", "a1"]},
        {"photo_ids": ["a1"], "cover_photo_id": "a2"},
        {"photo_ids": ["not-in-album"]},
        {"album_id": "bad/id"},
    ],
)
def test_invalid_input_creates_nothing(
    connected: TestClient, app: FastAPI, album: respx.Route, changes: dict[str, Any]
) -> None:
    assert save(connected, **changes).status_code == 422
    assert counts(app) == (0, 0, 0)


def test_a_lightroom_failure_creates_nothing(
    connected: TestClient, app: FastAPI, router: respx.MockRouter
) -> None:
    router.get(url__regex=r".*/albums/pete/assets").mock(return_value=httpx.Response(503))
    assert save(connected).status_code == 502
    assert counts(app) == (0, 0, 0)


def test_a_database_failure_creates_nothing(
    connected: TestClient,
    app: FastAPI,
    album: respx.Route,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The troll and visit insert first; the photos then fail on a repeated public ID
    monkeypatch.setattr("app.trolls.routes.secrets.token_urlsafe", lambda _: "same")
    with pytest.raises(Exception, match="UNIQUE"):
        save(connected)
    assert counts(app) == (0, 0, 0)


def test_an_album_makes_only_one_troll(
    connected: TestClient, app: FastAPI, album: respx.Route
) -> None:
    first = save(connected).json()
    second = save(connected, name="Another")
    assert second.status_code == 409
    assert second.json()["troll_id"] == first["id"]
    assert counts(app) == (1, 1, 2)


def test_simultaneous_saves_make_only_one_troll(
    connected: TestClient, app: FastAPI, album: respx.Route
) -> None:
    async def twice() -> list[int]:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="https://localhost:8443",
            cookies=dict(connected.cookies),
            headers={"X-CSRF-Token": connected.headers["X-CSRF-Token"]},
        ) as browser:
            answers = await asyncio.gather(
                *(browser.post("/api/trolls/with-visit", json=new_troll()) for _ in range(5))
            )
        return sorted(a.status_code for a in answers)

    assert asyncio.run(twice()) == [201, 409, 409, 409, 409]
    assert counts(app) == (1, 1, 2)


def test_duplicate_check(connected: TestClient, album: respx.Route) -> None:
    def check(name: str, latitude: float) -> list[dict[str, Any]]:
        query = {"name": name, "latitude": latitude, "longitude": 12.002}
        found: list[dict[str, Any]] = connected.post(
            "/api/trolls/duplicate-check", json=query
        ).json()
        return found

    assert check("Big Pete", 55.002) == []
    save(connected)
    [near] = check("Someone", 55.003)
    assert near["nearby"] and not near["similar_name"] and near["distance_metres"] == 111
    [named] = check("big pete", 10)
    assert named["similar_name"] and not named["nearby"]
    assert check("Someone", 10) == []


def test_unknown_troll(connected: TestClient) -> None:
    assert connected.get("/api/trolls/99").status_code == 404
