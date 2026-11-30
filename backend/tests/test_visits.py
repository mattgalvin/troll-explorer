from typing import Any

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.visits.models import PUBLISHED, Photo, Visit
from tests.lightroom_fakes import API, PHOTOS, counts, lr, save


@pytest.fixture
def troll(connected: TestClient, album: respx.Route) -> dict[str, Any]:
    """A saved troll whose visit has photos a3 (cover) and a1."""
    response = save(connected, country="Denmark", title="First", story="Story")
    created: dict[str, Any] = response.json()
    return created


def visit_url(troll: dict[str, Any], suffix: str = "") -> str:
    return f"/api/visits/{troll['visits'][0]['id']}{suffix}"


def chosen(*ids: str, cover: str | None = None, **captions: str) -> dict[str, Any]:
    return {
        "photos": [{"asset_id": i, "caption": captions.get(i)} for i in ids],
        "cover_asset_id": cover,
    }


def summary(visit: dict[str, Any]) -> list[tuple[str, bool, str | None]]:
    return [(p["asset_id"], p["is_cover"], p["caption"]) for p in visit["photos"]]


def serve(album: respx.Route, photos: list[Any]) -> None:
    """Change what the album now contains."""
    album.mock(side_effect=None, return_value=lr({"resources": photos}))


NEW_VISIT = {"album_id": "sallie", "visit_date": "2026-06-01", "photo_ids": ["a2"]}


# --- Access ------------------------------------------------------------------

ROUTES = [
    ("GET", "/api/trolls"),
    ("PUT", "/api/trolls/order"),
    ("PATCH", "/api/trolls/1"),
    ("DELETE", "/api/trolls/1"),
    ("PUT", "/api/trolls/1/location"),
    ("POST", "/api/trolls/1/visits"),
    ("GET", "/api/visits"),
    ("GET", "/api/visits/x"),
    ("PATCH", "/api/visits/x"),
    ("DELETE", "/api/visits/x"),
    ("PUT", "/api/visits/x/photos"),
    ("PUT", "/api/visits/x/album"),
    ("POST", "/api/visits/x/check-photos"),
]


@pytest.mark.parametrize(("method", "path"), ROUTES)
def test_signed_out_visitors_get_nothing(
    client: TestClient, router: respx.MockRouter, method: str, path: str
) -> None:
    assert client.request(method, path, json={}).status_code == 401
    assert not router.calls


@pytest.mark.parametrize(("method", "path"), [r for r in ROUTES if r[0] != "GET"])
def test_changes_need_the_csrf_token(connected: TestClient, method: str, path: str) -> None:
    del connected.headers["X-CSRF-Token"]
    assert connected.request(method, path, json={}).status_code == 403


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", "/api/visits/nope", None),
        ("PATCH", "/api/visits/nope", {"visit_date": "2026-01-01"}),
        ("DELETE", "/api/visits/nope", None),
        ("PUT", "/api/visits/nope/photos", {"photos": []}),
        ("PUT", "/api/visits/nope/album", {"album_id": "pete"}),
        ("POST", "/api/visits/nope/check-photos", None),
        ("PATCH", "/api/trolls/9", {"name": "x", "latitude": 0, "longitude": 0}),
        ("DELETE", "/api/trolls/9", None),
        ("PUT", "/api/trolls/9/location", {"latitude": 0, "longitude": 0}),
        ("POST", "/api/trolls/9/visits", NEW_VISIT),
    ],
)
def test_unknown_items(
    connected: TestClient, method: str, path: str, body: dict[str, Any] | None
) -> None:
    assert connected.request(method, path, json=body).status_code == 404


# --- Trolls ------------------------------------------------------------------


def test_editing_a_troll(connected: TestClient, troll: dict[str, Any]) -> None:
    url = f"/api/trolls/{troll['id']}"
    change = {"name": "Pete", "latitude": 1.5, "longitude": 2.5, "status": "damaged"}
    updated = connected.patch(url, json=change).json()
    assert (updated["name"], updated["latitude"], updated["status"]) == ("Pete", 1.5, "damaged")
    assert updated["country"] is None  # the whole set of details is replaced
    assert updated["visits"] == troll["visits"]
    assert connected.patch(url, json={**change, "name": " "}).status_code == 422
    assert connected.get(url).json()["name"] == "Pete"


def test_moving_a_troll_changes_only_its_location(
    connected: TestClient, troll: dict[str, Any]
) -> None:
    url = f"/api/trolls/{troll['id']}/location"
    photo = troll["visits"][0]["photos"][0]
    assert (photo["latitude"], photo["longitude"]) == (55.004, 12.004)
    moved = connected.put(url, json={"latitude": 55.004, "longitude": 12.004}).json()
    assert moved == {**troll, "latitude": 55.004, "longitude": 12.004}
    visit = connected.get(visit_url(troll)).json()
    assert (visit["troll_latitude"], visit["troll_longitude"]) == (55.004, 12.004)
    for bad in ({"latitude": 91, "longitude": 0}, {"latitude": 1}):
        assert connected.put(url, json=bad).status_code == 422
    assert connected.get(f"/api/trolls/{troll['id']}").json()["latitude"] == 55.004


def test_a_visited_troll_cannot_be_deleted(
    connected: TestClient, app: FastAPI, troll: dict[str, Any]
) -> None:
    url = f"/api/trolls/{troll['id']}"
    assert connected.delete(url).status_code == 409
    assert counts(app) == (1, 1, 2)
    assert connected.delete(visit_url(troll)).status_code == 204
    assert counts(app) == (1, 0, 0)  # the troll stays, the photo references go
    assert connected.get("/api/trolls").json()[0]["visited"] is False
    assert connected.get("/api/trolls/used-albums").json() == {}
    assert connected.delete(url).status_code == 204
    assert counts(app) == (0, 0, 0)


def test_adding_a_visit_to_an_unvisited_troll(
    connected: TestClient, app: FastAPI, troll: dict[str, Any]
) -> None:
    url = f"/api/trolls/{troll['id']}/visits"
    assert connected.post(url, json=NEW_VISIT).status_code == 409  # one visit for now
    connected.delete(visit_url(troll))
    added = connected.post(url, json=NEW_VISIT)
    assert added.status_code == 201, added.text
    body = added.json()
    assert body["name"] == "Big Pete" and body["country"] == "Denmark"
    [visit] = body["visits"]
    assert (visit["album_id"], visit["state"]) == ("sallie", "draft")
    assert summary(visit) == [("a2", True, None)]
    assert counts(app) == (1, 1, 1)


def test_a_new_visit_cannot_use_another_trolls_album(
    connected: TestClient, troll: dict[str, Any]
) -> None:
    other = save(connected, album_id="sallie", photo_ids=[]).json()
    connected.delete(visit_url(other))
    response = connected.post(
        f"/api/trolls/{other['id']}/visits", json={**NEW_VISIT, "album_id": "pete"}
    )
    assert response.status_code == 409 and response.json()["troll_id"] == troll["id"]


def test_the_troll_list_gives_the_cover_photo(
    connected: TestClient, app: FastAPI, troll: dict[str, Any]
) -> None:
    def cover() -> str | None:
        found = connected.get("/api/trolls").json()[0]["cover"]
        if found is None:
            return None
        assert (found["width"], found["height"]) == (600, 400)
        return str(found["asset_id"])

    assert cover() == "a3"
    connected.put(visit_url(troll, "/photos"), json=chosen("a3", "a1", cover="a1"))
    assert cover() == "a1"
    with Session(app.state.engine) as db:
        db.scalars(select(Photo).where(Photo.asset_id == "a1")).one().available = False
        db.commit()
    assert cover() is None  # a photo known to be missing is not offered
    connected.put(visit_url(troll, "/photos"), json=chosen())
    assert cover() is None
    connected.delete(visit_url(troll))
    assert cover() is None


# --- Order -------------------------------------------------------------------


def names(client: TestClient) -> list[str]:
    return [t["name"] for t in client.get("/api/trolls").json()]


def test_a_new_troll_goes_first_and_the_owner_can_reorder(
    connected: TestClient, troll: dict[str, Any]
) -> None:
    second = save(connected, album_id="sallie", name="Sallie", photo_ids=[]).json()
    assert names(connected) == ["Sallie", "Big Pete"]

    order = {"troll_ids": [troll["id"], second["id"]]}
    assert connected.put("/api/trolls/order", json=order).status_code == 204
    assert names(connected) == ["Big Pete", "Sallie"]
    states = [t["state"] for t in connected.get("/api/trolls").json()]
    assert states == ["draft", "draft"]

    # Deleting keeps the others in order, and a later troll still goes first
    connected.delete(f"/api/visits/{second['visits'][0]['id']}")
    assert connected.get("/api/trolls").json()[1]["state"] is None
    connected.delete(f"/api/trolls/{second['id']}")
    save(connected, album_id="sallie", name="Ann", photo_ids=[])
    assert names(connected) == ["Ann", "Big Pete"]


@pytest.mark.parametrize("change", ["missing", "repeated", "unknown", "empty"])
def test_an_order_must_name_every_troll_once(
    connected: TestClient, troll: dict[str, Any], change: str
) -> None:
    other = save(connected, album_id="sallie", name="Sallie", photo_ids=[]).json()["id"]
    first = troll["id"]
    ids = {
        "missing": [first],
        "repeated": [first, other, first],
        "unknown": [first, other, 99],
        "empty": [],
    }[change]
    response = connected.put("/api/trolls/order", json={"troll_ids": ids})
    assert response.status_code == 409
    assert "changed" in response.json()["detail"]
    assert names(connected) == ["Sallie", "Big Pete"]


# --- Visits ------------------------------------------------------------------


def test_listing_sorting_and_filtering(
    connected: TestClient, app: FastAPI, troll: dict[str, Any]
) -> None:
    save(
        connected,
        album_id="sallie",
        name="Sallie",
        visit_date="2027-01-01",
        country="denmark",
        photo_ids=[],
    )

    def listed(**query: str) -> list[str]:
        found = connected.get("/api/visits", params=query).json()
        return [v["troll_name"] for v in found["visits"]]

    everything = connected.get("/api/visits").json()
    assert everything["countries"] == ["Denmark"]
    first = everything["visits"][1]
    assert (first["cover"]["asset_id"], first["photo_count"], first["state"]) == ("a3", 2, "draft")
    assert listed() == ["Sallie", "Big Pete"]  # the troll order: the new one is first
    assert listed(sort="newest") == ["Sallie", "Big Pete"]
    assert listed(sort="oldest") == ["Big Pete", "Sallie"]
    other = next(t["id"] for t in connected.get("/api/trolls").json() if t["name"] == "Sallie")
    reorder = {"troll_ids": [troll["id"], other]}
    assert connected.put("/api/trolls/order", json=reorder).status_code == 204
    assert listed() == ["Big Pete", "Sallie"]
    assert listed(sort="newest") == ["Sallie", "Big Pete"]
    assert listed(country="DENMARK") == ["Big Pete", "Sallie"]
    assert listed(country="Norway") == []
    assert listed(state="published") == []
    with Session(app.state.engine) as db:
        db.scalars(select(Visit).where(Visit.troll_id == troll["id"])).one().state = PUBLISHED
        db.commit()
    assert listed(state="published") == ["Big Pete"]
    assert listed(state="draft") == ["Sallie"]
    assert connected.get("/api/visits", params={"sort": "random"}).status_code == 422


def test_editing_a_visit(connected: TestClient, troll: dict[str, Any]) -> None:
    change = {"visit_date": "2025-12-31", "title": " ", "story": "New"}
    updated = connected.patch(visit_url(troll), json=change).json()
    assert (updated["visit_date"], updated["title"], updated["story"]) == (
        "2025-12-31",
        None,
        "New",
    )
    assert updated["photos"] == troll["visits"][0]["photos"]
    assert connected.patch(visit_url(troll), json={"story": "x"}).status_code == 422


# --- Photos ------------------------------------------------------------------


def test_reordering_captions_and_cover_keep_references(
    connected: TestClient, troll: dict[str, Any], album: respx.Route
) -> None:
    before = {p["asset_id"]: p["id"] for p in troll["visits"][0]["photos"]}
    reads = album.call_count
    body = chosen("a1", "a3", cover="a3", a1="  By the tree ")
    updated = connected.put(visit_url(troll, "/photos"), json=body).json()
    assert summary(updated) == [("a1", False, "By the tree"), ("a3", True, None)]
    assert {p["asset_id"]: p["id"] for p in updated["photos"]} == before
    assert album.call_count == reads  # nothing new, so Lightroom is not needed


def test_adding_and_removing_photos(
    connected: TestClient, app: FastAPI, troll: dict[str, Any]
) -> None:
    updated = connected.put(visit_url(troll, "/photos"), json=chosen("a2", "a1")).json()
    assert summary(updated) == [("a2", True, None), ("a1", False, None)]
    assert counts(app) == (1, 1, 2)
    emptied = connected.put(visit_url(troll, "/photos"), json=chosen()).json()
    assert emptied["photos"] == [] and counts(app) == (1, 1, 0)


def test_a_photo_that_left_the_album_may_stay_but_not_be_added(
    connected: TestClient, troll: dict[str, Any], router: respx.MockRouter, album: respx.Route
) -> None:
    serve(album, PHOTOS[1:2])  # only a2 is in the album now
    kept = connected.put(visit_url(troll, "/photos"), json=chosen("a1", "a2"))
    assert kept.status_code == 200, kept.text
    refused = connected.put(visit_url(troll, "/photos"), json=chosen("a1", "a2", "a3"))
    assert refused.status_code == 422
    assert [p["asset_id"] for p in connected.get(visit_url(troll)).json()["photos"]] == ["a1", "a2"]


@pytest.mark.parametrize(
    "body",
    [
        chosen("a1", "a1"),
        chosen("a1", cover="a3"),
        chosen("a1", a1="x" * 501),
        chosen("not-in-album"),
    ],
)
def test_invalid_selections_change_nothing(
    connected: TestClient, troll: dict[str, Any], body: dict[str, Any]
) -> None:
    assert connected.put(visit_url(troll, "/photos"), json=body).status_code == 422
    assert connected.get(visit_url(troll)).json()["photos"] == troll["visits"][0]["photos"]


def test_changing_album_clears_photos(
    connected: TestClient, app: FastAPI, troll: dict[str, Any]
) -> None:
    same = connected.put(visit_url(troll, "/album"), json={"album_id": "pete"}).json()
    assert len(same["photos"]) == 2
    moved = connected.put(visit_url(troll, "/album"), json={"album_id": "sallie"}).json()
    assert moved["album_id"] == "sallie" and moved["photos"] == []
    assert (moved["story"], moved["visit_date"]) == ("Story", "2026-05-01")
    assert counts(app) == (1, 1, 0)
    unknown = connected.put(visit_url(troll, "/album"), json={"album_id": "nope"})
    assert unknown.status_code == 404


def test_cannot_change_to_a_used_album(connected: TestClient, troll: dict[str, Any]) -> None:
    other = save(connected, album_id="sallie", photo_ids=[]).json()
    response = connected.put(visit_url(troll, "/album"), json={"album_id": "sallie"})
    assert response.status_code == 409 and response.json()["troll_id"] == other["id"]
    assert len(connected.get(visit_url(troll)).json()["photos"]) == 2


# --- Missing photos ----------------------------------------------------------


def availability(response: httpx.Response) -> dict[str, bool]:
    return {p["asset_id"]: p["available"] for p in response.json()["photos"]}


def test_missing_photos_are_reported_and_recover(
    connected: TestClient, troll: dict[str, Any], router: respx.MockRouter, album: respx.Route
) -> None:
    serve(album, PHOTOS[1:2])
    gone = router.get(f"{API}/catalogs/cat/assets/a3").respond(404)
    still = router.get(f"{API}/catalogs/cat/assets/a1").mock(return_value=lr({"id": "a1"}))
    check = connected.post(visit_url(troll, "/check-photos"))
    assert availability(check) == {"a3": False, "a1": True}
    assert gone.called and still.called
    assert availability(connected.get(visit_url(troll))) == {"a3": False, "a1": True}
    serve(album, PHOTOS)
    assert availability(connected.post(visit_url(troll, "/check-photos"))) == {
        "a3": True,
        "a1": True,
    }


def test_a_deleted_album_does_not_condemn_existing_photos(
    connected: TestClient, troll: dict[str, Any], router: respx.MockRouter, album: respx.Route
) -> None:
    album.mock(side_effect=None, return_value=httpx.Response(404))
    router.get(url__regex=rf"{API}/catalogs/cat/assets/a\d$").mock(return_value=lr({}))
    check = connected.post(visit_url(troll, "/check-photos"))
    assert availability(check) == {"a3": True, "a1": True}


def test_photos_from_another_catalog_are_unavailable(
    connected: TestClient, app: FastAPI, troll: dict[str, Any]
) -> None:
    with Session(app.state.engine) as db:
        for photo in db.scalars(select(Photo)):
            photo.catalog_id = "old"
        db.commit()
    check = connected.post(visit_url(troll, "/check-photos"))
    assert availability(check) == {"a3": False, "a1": False}


def test_an_unreachable_lightroom_changes_nothing(
    connected: TestClient, troll: dict[str, Any], router: respx.MockRouter, album: respx.Route
) -> None:
    serve(album, [])
    router.get(url__regex=rf"{API}/catalogs/cat/assets/a\d$").respond(503)
    assert connected.post(visit_url(troll, "/check-photos")).status_code == 502
    assert availability(connected.get(visit_url(troll))) == {"a3": True, "a1": True}
