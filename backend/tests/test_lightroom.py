import asyncio
import json
import logging
import sys
from collections.abc import Iterator
from datetime import timedelta
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import utc_now
from app.lightroom import oauth
from app.lightroom.models import AdobeConnection
from tests.conftest import FakeGoogle

API = "https://lr.adobe.io/v2"
PICTURE = b"\xff\xd8\xff\xe1\x00\x08Exif\x00\x00\xff\xda\x00\x02\x01\xff\xd9"
CLEAN = b"\xff\xd8\xff\xda\x00\x02\x01\xff\xd9"


def lr(body: Any, status: int = 200) -> httpx.Response:
    return httpx.Response(status, text="while (1) {}\n" + json.dumps(body))


def node(id: str, name: str, subtype: str, parent: str | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"name": name}
    if parent:
        payload["parent"] = {"id": parent}
    return {"id": id, "subtype": subtype, "payload": payload}


def asset(id: str, **payload: Any) -> dict[str, Any]:
    return {"asset": {"id": id, "subtype": "image", "payload": payload}}


ALBUMS = [
    node("trolls", "Thomas Dambo Trolls", "collection_set"),
    node("sallie", "little sallie", "collection", "trolls"),
    node("pete", "Big Pete", "collection", "trolls"),
    node("denmark", "Denmark", "collection_set", "trolls"),
    node("holiday", "Holiday", "collection"),
    node("smart", "Smart", "smart"),
    node("orphan", "Orphan", "collection", "missing-parent"),
]


class FakeAdobe:
    def __init__(self, router: respx.MockRouter) -> None:
        self.grants: list[dict[str, str]] = []
        self.token_status = 200
        self.token_error = "invalid_grant"
        self.issued = 0
        self.rejected: set[str] = set()
        router.post(oauth.TOKEN_URL).mock(side_effect=self.token)
        self.catalog = router.get(f"{API}/catalog").mock(side_effect=self.read_catalog)
        self.albums = router.get(f"{API}/catalogs/cat/albums").mock(side_effect=self.read_albums)

    def token(self, request: httpx.Request) -> httpx.Response:
        self.grants.append({k: v[0] for k, v in parse_qs(request.content.decode()).items()})
        if self.token_status != 200:
            return httpx.Response(self.token_status, json={"error": self.token_error})
        self.issued += 1
        return httpx.Response(
            200,
            json={
                "access_token": f"access-{self.issued}",
                "refresh_token": "refresh-secret",
                "expires_in": 3_600_000_0,  # milliseconds
            },
        )

    def read_catalog(self, request: httpx.Request) -> httpx.Response:
        if request.headers["authorization"].removeprefix("Bearer ") in self.rejected:
            return lr({}, 401)
        assert request.headers["x-api-key"] == "adobe-id"
        return lr({"id": "cat"})

    def read_albums(self, request: httpx.Request) -> httpx.Response:
        if request.headers["authorization"].removeprefix("Bearer ") in self.rejected:
            return lr({}, 401)
        if "page" not in request.url.params:
            return lr(
                {
                    "base": f"{API}/catalogs/cat/",
                    "resources": ALBUMS[:3],
                    "links": {"next": {"href": "albums?page=2"}},
                }
            )
        return lr({"resources": ALBUMS[3:]})


@pytest.fixture
def router() -> Iterator[respx.MockRouter]:
    with respx.mock(assert_all_called=False) as mock:
        yield mock


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    waits: list[float] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr("app.lightroom.client.asyncio.sleep", sleep)
    return waits


@pytest.fixture
def signed_in(client: TestClient, signing_key: Any, router: respx.MockRouter) -> TestClient:
    from app.auth import google

    fake = FakeGoogle(signing_key)
    router.post(google.TOKEN_URL).mock(side_effect=fake.token)
    router.get(google.KEYS_URL).respond(json={"keys": [signing_key.as_dict(private=False)]})
    fake.sign_in(client)
    client.headers["X-CSRF-Token"] = client.get("/api/me").json()["csrf_token"]
    return client


@pytest.fixture
def adobe(router: respx.MockRouter) -> FakeAdobe:
    return FakeAdobe(router)


def start(client: TestClient) -> dict[str, str]:
    response = client.get("/api/lightroom/connect")
    return {k: v[0] for k, v in parse_qs(urlsplit(response.headers["location"]).query).items()}


def connect(client: TestClient) -> httpx.Response:
    state = start(client)["state"]
    response: httpx.Response = client.get(
        "/callback", params={"code": "adobe-code", "state": state}
    )
    return response


@pytest.fixture
def connected(signed_in: TestClient, adobe: FakeAdobe) -> TestClient:
    connect(signed_in)
    return signed_in


def stored(app: FastAPI) -> AdobeConnection | None:
    with Session(app.state.engine) as db:
        return db.scalar(select(AdobeConnection))


def expire(app: FastAPI) -> None:
    with Session(app.state.engine) as db:
        db.scalars(select(AdobeConnection)).one().access_expires_at = utc_now() - timedelta(1)
        db.commit()


def status(client: TestClient) -> str:
    return str(client.get("/api/lightroom/connection").json()["status"])


# --- Access ------------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/lightroom/connect"),
        ("GET", "/callback?code=c&state=s"),
        ("GET", "/api/lightroom/connection"),
        ("DELETE", "/api/lightroom/connection"),
        ("GET", "/api/lightroom/folders"),
        ("GET", "/api/lightroom/folders/trolls"),
        ("GET", "/api/lightroom/albums/pete/photos"),
        ("GET", "/api/lightroom/assets/a1/640"),
    ],
)
def test_signed_out_visitors_get_nothing(
    client: TestClient, router: respx.MockRouter, method: str, path: str
) -> None:
    assert client.request(method, path).status_code == 401
    assert not router.calls


def test_disconnect_needs_the_csrf_token(connected: TestClient) -> None:
    del connected.headers["X-CSRF-Token"]
    assert connected.delete("/api/lightroom/connection").status_code == 403
    assert status(connected) == "connected"


# --- Connecting --------------------------------------------------------------


def test_connect_sends_the_owner_to_adobe(signed_in: TestClient) -> None:
    query = start(signed_in)
    assert query["client_id"] == "adobe-id"
    assert query["redirect_uri"] == "https://localhost:8443/callback"
    assert "offline_access" in query["scope"]


def test_connecting_stores_encrypted_tokens(
    signed_in: TestClient, app: FastAPI, adobe: FakeAdobe
) -> None:
    assert status(signed_in) == "disconnected"
    assert connect(signed_in).headers["location"] == "/lightroom"
    assert status(signed_in) == "connected"
    row = stored(app)
    assert row
    assert "access-1" not in row.access_token_enc and "refresh" not in row.refresh_token_enc
    assert row.access_expires_at < utc_now() + timedelta(hours=11)  # read as milliseconds
    assert adobe.grants[0]["code"] == "adobe-code"


def test_wrong_state_or_cancel_stores_nothing(
    signed_in: TestClient, app: FastAPI, adobe: FakeAdobe
) -> None:
    start(signed_in)
    wrong = signed_in.get("/callback", params={"code": "c", "state": "wrong"})
    assert wrong.headers["location"] == "/lightroom?error=expired"
    state = start(signed_in)["state"]
    cancelled = signed_in.get("/callback", params={"error": "access_denied", "state": state})
    assert cancelled.headers["location"] == "/lightroom?error=cancelled"
    assert stored(app) is None and not adobe.grants


def test_failed_token_exchange(signed_in: TestClient, app: FastAPI, adobe: FakeAdobe) -> None:
    adobe.token_status = 500
    assert connect(signed_in).headers["location"] == "/lightroom?error=failed"
    assert stored(app) is None


def test_not_configured(signed_in: TestClient, app: FastAPI) -> None:
    app.state.settings.adobe_client_id = ""
    response = signed_in.get("/api/lightroom/connect")
    assert response.headers["location"] == "/lightroom?error=not_configured"


def test_an_invalid_key_is_refused_without_showing_it() -> None:
    with pytest.raises(ValidationError) as failure:
        Settings(_env_file=None, token_encryption_key=SecretStr("not-a-key-but-secret"))
    assert "not-a-key-but-secret" not in str(failure.value)


def test_disconnecting_removes_the_tokens(connected: TestClient, app: FastAPI) -> None:
    assert connected.delete("/api/lightroom/connection").status_code == 204
    assert stored(app) is None
    response = connected.get("/api/lightroom/folders")
    assert (response.status_code, response.json()["code"]) == (409, "lightroom_not_connected")


# --- Refreshing and lapsing --------------------------------------------------


def test_an_expired_token_is_refreshed(
    connected: TestClient, app: FastAPI, adobe: FakeAdobe
) -> None:
    expire(app)
    assert connected.get("/api/lightroom/folders").status_code == 200
    assert adobe.grants[-1] == {"grant_type": "refresh_token", "refresh_token": "refresh-secret"}
    assert len(adobe.grants) == 2


def test_parallel_requests_share_one_refresh(
    connected: TestClient, app: FastAPI, adobe: FakeAdobe
) -> None:
    expire(app)

    async def many() -> list[str]:
        user = app.state.connections
        return list(await asyncio.gather(*(user.access_token(1) for _ in range(5))))

    assert set(asyncio.run(many())) == {"access-2"}
    assert len(adobe.grants) == 2


def test_a_rejected_refresh_lapses_the_connection_until_reconnect(
    connected: TestClient, app: FastAPI, adobe: FakeAdobe
) -> None:
    expire(app)
    adobe.token_status = 400
    response = connected.get("/api/lightroom/folders")
    assert (response.status_code, response.json()["code"]) == (409, "lightroom_lapsed")
    assert status(connected) == "lapsed"
    adobe.token_status = 200
    connect(connected)
    assert status(connected) == "connected"
    assert connected.get("/api/lightroom/folders").status_code == 200


@pytest.mark.parametrize(("code", "error"), [(503, ""), (401, "invalid_client")])
def test_a_passing_failure_keeps_the_connection(
    connected: TestClient, app: FastAPI, adobe: FakeAdobe, code: int, error: str
) -> None:
    expire(app)
    adobe.token_status, adobe.token_error = code, error
    assert connected.get("/api/lightroom/folders").status_code == 502
    assert status(connected) == "connected"


def test_a_refused_access_token_is_replaced_once(connected: TestClient, adobe: FakeAdobe) -> None:
    adobe.rejected = {"access-1"}
    assert connected.get("/api/lightroom/folders").status_code == 200
    assert len(adobe.grants) == 2


def test_repeated_refusal_lapses_the_connection(connected: TestClient, adobe: FakeAdobe) -> None:
    adobe.rejected = {"access-1", "access-2"}
    assert connected.get("/api/lightroom/folders").json()["code"] == "lightroom_lapsed"
    assert status(connected) == "lapsed"


def test_a_changed_key_asks_for_reconnection(connected: TestClient, app: FastAPI) -> None:
    from cryptography.fernet import Fernet

    app.state.settings.token_encryption_key = SecretStr(Fernet.generate_key().decode())
    assert connected.get("/api/lightroom/folders").json()["code"] == "lightroom_lapsed"


# --- Browsing ----------------------------------------------------------------


def names(folder: dict[str, Any], kind: str) -> list[str]:
    return [item["name"] for item in folder[kind]]


def test_browsing_starts_at_the_troll_folder(connected: TestClient, adobe: FakeAdobe) -> None:
    folder = connected.get("/api/lightroom/folders").json()
    assert folder["folder"]["name"] == "Thomas Dambo Trolls"
    assert names(folder, "folders") == ["Denmark"]
    assert names(folder, "albums") == ["Big Pete", "little sallie"]
    child = connected.get("/api/lightroom/folders/denmark").json()
    assert [p["id"] for p in child["path"]] == ["trolls"]
    assert adobe.albums.call_count == 2  # two pages, then cached
    connected.get("/api/lightroom/folders", params={"refresh": True})
    assert adobe.albums.call_count == 4


def test_the_top_of_the_library(connected: TestClient) -> None:
    top = connected.get("/api/lightroom/folders/root").json()
    assert top["folder"] is None
    assert names(top, "folders") == ["Thomas Dambo Trolls"]
    assert names(top, "albums") == ["Holiday", "Orphan"]


def test_a_missing_troll_folder_shows_the_top(connected: TestClient, app: FastAPI) -> None:
    app.state.settings.lightroom_troll_folder = "Nowhere"
    assert connected.get("/api/lightroom/folders").json()["folder"] is None


@pytest.mark.parametrize("folder", ["unknown", "pete"])
def test_unknown_folders(connected: TestClient, folder: str) -> None:
    assert connected.get(f"/api/lightroom/folders/{folder}").status_code == 404


def test_folders_are_paged(connected: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.lightroom.routes.NODES_PER_PAGE", 2)
    first = connected.get("/api/lightroom/folders").json()
    assert first["next_offset"] == 2
    rest = connected.get("/api/lightroom/folders", params={"offset": 2}).json()
    assert names(rest, "albums") == ["little sallie"] and rest["next_offset"] is None


def test_album_photos_are_paged_without_exposing_addresses(
    connected: TestClient, router: respx.MockRouter
) -> None:
    def assets(request: httpx.Request) -> httpx.Response:
        if "page" in request.url.params:
            return lr({"resources": [asset("a3", captureDate="0000-00-00T00:00:00")]})
        assert request.url.params["embed"] == "asset"
        video = {"asset": {"id": "v", "subtype": "video"}}
        first = asset(
            "a1",
            captureDate="2026-05-01T10:00:00",
            importSource={"originalWidth": 600, "originalHeight": 400},
            location={"latitude": 55.1, "longitude": 12.2},
        )
        return lr(
            {
                "base": f"{API}/catalogs/cat/",
                "resources": [first, video, asset("a2")],
                "links": {"next": {"href": "albums/pete/assets?page=2"}},
            }
        )

    router.get(f"{API}/catalogs/cat/albums/pete/assets").mock(side_effect=assets)
    page = connected.get("/api/lightroom/albums/pete/photos").json()
    assert page["album"] == {"id": "pete", "name": "Big Pete"}
    assert page["folder_id"] == "trolls"
    assert page["photos"][0] == {
        "id": "a1",
        "captured_at": "2026-05-01T10:00:00",
        "width": 600,
        "height": 400,
        "has_location": True,
    }
    assert [p["id"] for p in page["photos"]] == ["a1", "a2"]
    assert "adobe" not in page["next_cursor"] and "55.1" not in json.dumps(page)
    rest = connected.get(
        "/api/lightroom/albums/pete/photos", params={"cursor": page["next_cursor"]}
    ).json()
    assert rest["photos"][0]["captured_at"] is None and rest["next_cursor"] is None
    # A cursor only works for the album it came from, and cannot be forged
    for album, cursor in [("sallie", page["next_cursor"]), ("pete", "forged")]:
        response = connected.get(f"/api/lightroom/albums/{album}/photos", params={"cursor": cursor})
        assert response.status_code == 404


# --- Images and failures -----------------------------------------------------


def rendition(router: respx.MockRouter, *answers: httpx.Response) -> respx.Route:
    route = router.get(f"{API}/catalogs/cat/assets/a1/renditions/640")
    route.mock(side_effect=list(answers))
    return route


def image(client: TestClient) -> httpx.Response:
    response: httpx.Response = client.get("/api/lightroom/assets/a1/640")
    return response


def test_images_are_stripped_and_cached_privately(
    connected: TestClient, router: respx.MockRouter
) -> None:
    rendition(router, httpx.Response(200, content=PICTURE))
    response = image(connected)
    assert response.content == CLEAN
    assert response.headers["content-type"] == "image/jpeg"
    assert response.headers["cache-control"] == "private, max-age=600"


@pytest.mark.parametrize("path", ["a1/2560", "a1/fullsize", "bad.id/640"])
def test_only_approved_sizes_and_identifiers(
    connected: TestClient, router: respx.MockRouter, path: str
) -> None:
    before = len(router.calls)
    assert connected.get(f"/api/lightroom/assets/{path}").status_code in (404, 422)
    assert all("renditions" not in str(c.request.url) for c in list(router.calls)[before:])


@pytest.mark.parametrize(
    ("answers", "expected"),
    [
        ([httpx.Response(404)], 404),
        ([httpx.Response(200, content=b"not a picture")], 502),
        ([httpx.Response(403)], 502),
        ([httpx.Response(503)] * 3, 502),
        ([httpx.Response(429, headers={"Retry-After": "120"})], 429),
        ([httpx.ConnectError("down")] * 3, 502),
        ([httpx.Response(503), httpx.Response(200, content=PICTURE)], 200),
        (
            [
                httpx.Response(429, headers={"Retry-After": "2"}),
                httpx.Response(200, content=PICTURE),
            ],
            200,
        ),
    ],
)
def test_lightroom_failures(
    connected: TestClient, router: respx.MockRouter, answers: list[Any], expected: int
) -> None:
    route = rendition(router, *answers)
    response = image(connected)
    assert response.status_code == expected
    assert route.call_count == len(answers)
    if expected == 429:
        assert response.headers["retry-after"] == "120"


def test_redirects_stay_on_the_api(connected: TestClient, router: respx.MockRouter) -> None:
    elsewhere = router.get("https://evil.example/x").respond(200, content=PICTURE)
    rendition(router, httpx.Response(302, headers={"Location": "https://evil.example/x"}))
    assert image(connected).status_code == 502
    assert not elsewhere.called
    router.get(f"{API}/moved").respond(200, content=PICTURE)
    rendition(router, httpx.Response(302, headers={"Location": "/v2/moved"}))
    assert image(connected).status_code == 200


def test_logs_hold_no_tokens_or_library_identifiers(
    connected: TestClient, router: respx.MockRouter, capsys: pytest.CaptureFixture[str]
) -> None:
    handler = logging.getLogger().handlers[0]
    assert isinstance(handler, logging.StreamHandler)
    handler.setStream(sys.stdout)
    rendition(router, httpx.Response(403))
    image(connected)
    lines = capsys.readouterr().out.splitlines()
    # "httpx2" lines come from the test client itself
    ours = "\n".join(x for x in lines if '"logger": "app.' in x or '"logger": "httpx"' in x)
    assert "/api/lightroom/assets/{asset_id}/{size}" in ours
    for private in ("access-1", "refresh-secret", "adobe-secret", "adobe-code", "/a1/", "cat/"):
        assert private not in ours


def test_many_images_at_once_do_not_exhaust_the_database(
    connected: TestClient, app: FastAPI, router: respx.MockRouter
) -> None:
    """A page of thumbnails sends far more requests than there are database connections."""
    app.state.engine.pool._timeout = 1  # fail quickly instead of after 30 seconds

    async def slow(_: httpx.Request) -> httpx.Response:
        # A real pause (asyncio.sleep is faked here), so that requests overlap
        loop = asyncio.get_running_loop()
        pause: asyncio.Future[None] = loop.create_future()
        loop.call_later(0.05, pause.set_result, None)
        await pause
        return httpx.Response(200, content=PICTURE)

    router.get(f"{API}/catalogs/cat/assets/a1/renditions/640").mock(side_effect=slow)

    async def page() -> list[int]:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="https://localhost:8443",
            cookies=dict(connected.cookies),
        ) as browser:
            answers = await asyncio.gather(
                *(browser.get("/api/lightroom/assets/a1/640") for _ in range(60))
            )
        return [answer.status_code for answer in answers]

    assert asyncio.run(page()) == [200] * 60
