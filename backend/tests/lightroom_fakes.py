"""A fake Lightroom, and fixtures for a signed-in, connected owner."""

import json
from collections.abc import Iterator
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.auth import google
from app.lightroom import oauth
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
