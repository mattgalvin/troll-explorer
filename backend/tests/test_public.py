import asyncio
import json
from typing import Any

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import Settings
from app.main import create_app
from app.public.routes import ImageQueue
from tests.conftest import ORIGIN, OWNER
from tests.lightroom_fakes import API, CLEAN, PICTURE, save

PRIVATE = ("a1", "a2", "a3", "pete", "sallie", "cat", OWNER, "google-subject", "access-")


@pytest.fixture
def visitor(app: FastAPI) -> TestClient:
    """A browser with no cookies."""
    return TestClient(app, base_url=ORIGIN)


def create(client: TestClient, **changes: Any) -> dict[str, Any]:
    response = save(client, **changes)
    assert response.status_code == 201, response.text
    visit: dict[str, Any] = response.json()["visits"][0]
    return visit


def publish(client: TestClient, visit: dict[str, Any]) -> httpx.Response:
    response: httpx.Response = client.post(f"/api/visits/{visit['id']}/publish")
    return response


def unpublish(client: TestClient, visit: dict[str, Any]) -> None:
    assert client.post(f"/api/visits/{visit['id']}/unpublish").json()["state"] == "draft"


@pytest.fixture
def draft(connected: TestClient, album: respx.Route) -> dict[str, Any]:
    return create(connected, country="Denmark", story="Our walk", title="Spring")


@pytest.fixture
def rendition(router: respx.MockRouter) -> respx.Route:
    route = router.get(url__regex=rf"{API}/catalogs/cat/assets/a\d/renditions/\w+")
    route.mock(return_value=httpx.Response(200, content=PICTURE))
    return route


def image_url(visit: dict[str, Any], index: int = 0, size: str = "640") -> str:
    return f"/api/public/images/{visit['photos'][index]['id']}/{size}"


def keys(value: Any) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {k for v in value.values() for k in keys(v)}
    if isinstance(value, list):
        return {k for v in value for k in keys(v)}
    return set()


# --- Publishing --------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "action"), [("POST", "publish"), ("POST", "unpublish"), ("GET", "preview")]
)
def test_only_the_owner_can_publish_or_preview(
    visitor: TestClient, draft: dict[str, Any], method: str, action: str
) -> None:
    assert visitor.request(method, f"/api/visits/{draft['id']}/{action}").status_code == 401


@pytest.mark.parametrize("action", ["publish", "unpublish"])
def test_publishing_needs_the_csrf_token(
    connected: TestClient, draft: dict[str, Any], action: str
) -> None:
    del connected.headers["X-CSRF-Token"]
    assert connected.post(f"/api/visits/{draft['id']}/{action}").status_code == 403


def test_publishing_needs_a_photo(connected: TestClient, album: respx.Route) -> None:
    empty = create(connected, photo_ids=[])
    assert publish(connected, empty).status_code == 409
    assert connected.get("/api/public/visits").json()["total"] == 0


def test_a_published_visit_keeps_a_photo_and_its_album(
    connected: TestClient, draft: dict[str, Any]
) -> None:
    publish(connected, draft)
    url = f"/api/visits/{draft['id']}"
    assert connected.put(f"{url}/photos", json={"photos": []}).status_code == 409
    assert connected.put(f"{url}/album", json={"album_id": "sallie"}).status_code == 409
    assert len(connected.get(url).json()["photos"]) == 2
    assert connected.put(f"{url}/album", json={"album_id": "pete"}).status_code == 200


# --- Drafts stay private -----------------------------------------------------


def test_drafts_cannot_be_seen_signed_out(
    visitor: TestClient, draft: dict[str, Any], router: respx.MockRouter, rendition: respx.Route
) -> None:
    before = len(router.calls)
    listing = visitor.get("/api/public/visits").json()
    assert listing == {
        "visits": [],
        "total": 0,
        "page": 1,
        "pages": 1,
        "countries": [],
        "trolls": [],
    }
    assert visitor.get("/api/public/map").json() == []
    assert visitor.get(f"/api/public/visits/{draft['id']}").status_code == 404
    for index in range(2):
        response = visitor.get(image_url(draft, index))
        assert response.status_code == 404
        assert response.headers["cache-control"] == "no-store"
    assert len(router.calls) == before  # nothing was asked of Adobe


def test_publish_then_unpublish(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any], rendition: respx.Route
) -> None:
    published = publish(connected, draft).json()
    assert published["state"] == "published"
    assert visitor.get(f"/api/public/visits/{draft['id']}").status_code == 200
    image = visitor.get(image_url(draft))
    assert image.content == CLEAN
    assert image.headers["cache-control"] == "private, max-age=600"
    assert len(visitor.get("/api/public/map").json()) == 1

    unpublish(connected, draft)
    calls = rendition.call_count
    assert visitor.get(f"/api/public/visits/{draft['id']}").status_code == 404
    assert visitor.get(image_url(draft)).status_code == 404
    assert visitor.get("/api/public/visits").json()["total"] == 0
    assert visitor.get("/api/public/map").json() == []
    assert rendition.call_count == calls
    publish(connected, draft)  # the same address works again
    assert visitor.get(f"/api/public/visits/{draft['id']}").status_code == 200


def test_edits_appear_at_once_and_removed_photos_vanish(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any], rendition: respx.Route
) -> None:
    publish(connected, draft)
    url = f"/api/visits/{draft['id']}"
    connected.patch(url, json={"visit_date": "2026-05-01", "story": "Changed"})
    connected.put(f"{url}/photos", json={"photos": [{"asset_id": "a1", "caption": "Kept"}]})
    seen = visitor.get(f"/api/public/visits/{draft['id']}")
    assert seen.json()["story"] == "Changed"
    assert [p["caption"] for p in seen.json()["photos"]] == ["Kept"]
    assert seen.headers["cache-control"] == "no-store"
    assert visitor.get(image_url(draft, 0)).status_code == 404  # a3 was removed


def test_deleting_a_published_visit_removes_it(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any], rendition: respx.Route
) -> None:
    publish(connected, draft)
    connected.delete(f"/api/visits/{draft['id']}")
    assert visitor.get(image_url(draft)).status_code == 404
    assert visitor.get("/api/public/visits").json()["total"] == 0


# --- What is public ----------------------------------------------------------


def test_public_answers_hold_only_public_fields(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any]
) -> None:
    publish(connected, draft)
    answers = [
        visitor.get("/api/public/visits").json(),
        visitor.get(f"/api/public/visits/{draft['id']}").json(),
        visitor.get("/api/public/map").json(),
    ]
    visit = answers[1]
    assert visit["photos"][0]["latitude"] == 55.004  # locations are public by decision
    assert set(visit) == {"id", "visit_date", "title", "story", "troll", "photos"}
    assert set(visit["photos"][0]) == {
        "id",
        "caption",
        "is_cover",
        "width",
        "height",
        "latitude",
        "longitude",
    }
    forbidden = {"asset_id", "album_id", "catalog_id", "email", "user_id", "state", "captured_at"}
    assert not keys(answers) & forbidden
    text = json.dumps(answers)
    for private in PRIVATE:
        assert f'"{private}' not in text
    # Troll identifiers are random, not database numbers
    assert isinstance(visit["troll"]["id"], str) and len(visit["troll"]["id"]) >= 12


def test_preview_matches_the_public_view(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any]
) -> None:
    preview = connected.get(f"/api/visits/{draft['id']}/preview").json()
    assert preview["state"] == "draft"
    assert sorted(preview["assets"].values()) == ["a1", "a3"]
    publish(connected, draft)
    assert visitor.get(f"/api/public/visits/{draft['id']}").json() == preview["visit"]


def test_the_gallery_is_ordered_filtered_and_paged(
    connected: TestClient,
    visitor: TestClient,
    draft: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    later = create(
        connected, album_id="sallie", name="Sallie", country="Norway", visit_date="2027-01-01"
    )
    publish(connected, draft)
    publish(connected, later)

    def listing(**query: str | int) -> dict[str, Any]:
        found: dict[str, Any] = visitor.get("/api/public/visits", params=query).json()
        return found

    def names(**query: str | int) -> list[str]:
        return [v["troll_name"] for v in listing(**query)["visits"]]

    everything = listing()
    assert names() == ["Sallie", "Big Pete"]
    assert everything["countries"] == ["Denmark", "Norway"]
    assert [t["name"] for t in everything["trolls"]] == ["Sallie", "Big Pete"]
    assert everything["visits"][1]["cover"]["id"] == draft["photos"][0]["id"]
    assert names(country="denmark") == ["Big Pete"]
    sallie = next(t["id"] for t in everything["trolls"] if t["name"] == "Sallie")
    assert names(troll=sallie) == ["Sallie"]
    assert names(troll="1") == []
    # The owner's order, not the date, decides the gallery, its troll filter and the map
    ids = [t["id"] for t in reversed(connected.get("/api/trolls").json())]
    assert connected.put("/api/trolls/order", json={"troll_ids": ids}).status_code == 204
    assert names() == ["Big Pete", "Sallie"]
    assert [t["name"] for t in listing()["trolls"]] == ["Big Pete", "Sallie"]
    assert [t["name"] for t in visitor.get("/api/public/map").json()] == ["Big Pete", "Sallie"]
    connected.put("/api/trolls/order", json={"troll_ids": ids[::-1]})
    monkeypatch.setattr("app.public.routes.PAGE_SIZE", 1)
    assert (names(page=2), listing(page=2)["pages"]) == (["Big Pete"], 2)
    assert listing(page=99)["page"] == 2
    assert visitor.get("/api/public/visits", params={"page": 0}).status_code == 422


# --- Images and limits -------------------------------------------------------


@pytest.mark.parametrize("size", ["2560", "fullsize", "original"])
def test_only_approved_sizes(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any], size: str
) -> None:
    publish(connected, draft)
    assert visitor.get(image_url(draft, size=size)).status_code == 422


def test_asset_identifiers_do_not_work_publicly(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any]
) -> None:
    publish(connected, draft)
    assert visitor.get("/api/public/images/a1/640").status_code == 404


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        (httpx.Response(404), 404),
        (httpx.Response(403), 503),
        (httpx.Response(429, headers={"Retry-After": "120"}), 503),
    ],
)
def test_lightroom_failures_say_nothing_about_the_account(
    connected: TestClient,
    visitor: TestClient,
    draft: dict[str, Any],
    rendition: respx.Route,
    answer: httpx.Response,
    expected: int,
) -> None:
    publish(connected, draft)
    rendition.mock(return_value=answer)
    response = visitor.get(image_url(draft))
    assert response.status_code == expected
    assert response.json() == {"detail": "Image unavailable"}


def test_pages_work_when_lightroom_is_disconnected(
    connected: TestClient, visitor: TestClient, draft: dict[str, Any]
) -> None:
    publish(connected, draft)
    connected.delete("/api/lightroom/connection")
    assert visitor.get("/api/public/visits").json()["total"] == 1
    assert visitor.get(f"/api/public/visits/{draft['id']}").status_code == 200
    assert len(visitor.get("/api/public/map").json()) == 1
    response = visitor.get(image_url(draft))
    assert (response.status_code, response.json()) == (503, {"detail": "Image unavailable"})


def test_unpublishing_during_a_download_withholds_the_image(
    connected: TestClient,
    visitor: TestClient,
    app: FastAPI,
    draft: dict[str, Any],
    rendition: respx.Route,
) -> None:
    from sqlalchemy import update

    from app.visits.models import Visit

    publish(connected, draft)

    def withdraw(_: httpx.Request) -> httpx.Response:
        with Session(app.state.engine) as db:
            db.execute(update(Visit).values(state="draft"))
            db.commit()
        return httpx.Response(200, content=PICTURE)

    rendition.mock(side_effect=withdraw)
    assert visitor.get(image_url(draft)).status_code == 404


def test_public_images_leave_room_for_the_owner(
    connected: TestClient,
    app: FastAPI,
    draft: dict[str, Any],
    rendition: respx.Route,
) -> None:
    publish(connected, draft)
    app.state.engine.pool._timeout = 1
    active, most = 0, 0

    async def slow(_: httpx.Request) -> httpx.Response:
        nonlocal active, most
        active += 1
        most = max(most, active)
        loop = asyncio.get_running_loop()
        pause: asyncio.Future[None] = loop.create_future()
        loop.call_later(0.02, pause.set_result, None)
        await pause
        active -= 1
        return httpx.Response(200, content=PICTURE)

    rendition.mock(side_effect=slow)

    async def page() -> list[int]:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url=ORIGIN
        ) as browser:
            answers = await asyncio.gather(*(browser.get(image_url(draft)) for _ in range(40)))
        return [a.status_code for a in answers]

    assert asyncio.run(page()) == [200] * 40
    assert most == 2  # of the four calls the Lightroom client allows


def test_a_full_queue_turns_requests_away() -> None:
    async def run() -> int:
        queue = ImageQueue(at_once=1, waiting=0)
        async with queue.slot():
            with pytest.raises(Exception) as refused:
                async with queue.slot():
                    pass
        async with queue.slot():  # free again afterwards
            pass
        return int(refused.value.status_code)  # type: ignore[attr-defined]

    assert asyncio.run(run()) == 503


def test_visitors_are_rate_limited(settings: Settings) -> None:
    limited = settings.model_copy(
        update={"public_requests_per_minute": 2, "public_images_per_minute": 1}
    )
    with TestClient(create_app(limited), base_url=ORIGIN) as browser:
        data = [browser.get("/api/public/map").status_code for _ in range(3)]
        images = [browser.get("/api/public/images/x/640").status_code for _ in range(2)]
    assert data == [200, 200, 429]
    assert images == [404, 429]
