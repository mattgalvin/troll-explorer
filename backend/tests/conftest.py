"""A migrated temporary database and a fake Google. No test touches the network."""

import base64
import hashlib
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
import respx
from alembic import command
from alembic.config import Config
from cryptography.fernet import Fernet
from fastapi import FastAPI
from fastapi.testclient import TestClient
from joserfc import jwt
from joserfc.jwk import RSAKey
from pydantic import SecretStr

from app.auth import google
from app.config import Settings
from app.main import create_app

OWNER = "owner@example.com"
ORIGIN = "https://localhost:8443"

pytest_plugins = ["tests.lightroom_fakes", "tests.export_fakes"]


def migrate(database_url: str, revision: str = "head") -> None:
    config = Config(Path(__file__).resolve().parents[1] / "alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, revision)


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    url = f"sqlite:///{tmp_path / 'test.db'}"
    migrate(url)
    return Settings(
        _env_file=None,
        database_url=url,
        google_client_id="client-id",
        google_client_secret=SecretStr("client-secret"),
        owner_email=OWNER,
        adobe_client_id="adobe-id",
        adobe_client_secret=SecretStr("adobe-secret"),
        token_encryption_key=SecretStr(Fernet.generate_key().decode()),
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app, base_url=ORIGIN, follow_redirects=False) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def signing_key() -> RSAKey:
    return RSAKey.generate_key(2048, parameters={"kid": "test-key"})


class FakeGoogle:
    """Answers the token and key requests. Tests change `claims` to simulate bad answers."""

    def __init__(self, key: RSAKey) -> None:
        self.key = key
        self.signing_key = key
        self.claims: dict[str, Any] = {}
        self.token_status = 200
        self.token_requests: list[dict[str, str]] = []
        self._nonce = ""

    def token(self, request: httpx.Request) -> httpx.Response:
        self.token_requests.append({k: v[0] for k, v in parse_qs(request.content.decode()).items()})
        claims = {
            "iss": "https://accounts.google.com",
            "aud": "client-id",
            "sub": "google-subject-1",
            "email": OWNER,
            "email_verified": True,
            "nonce": self._nonce,
            "exp": int(time.time()) + 600,
        } | self.claims
        claims = {k: v for k, v in claims.items() if v is not None}
        id_token = jwt.encode({"alg": "RS256", "kid": "test-key"}, claims, self.signing_key)
        return httpx.Response(self.token_status, json={"id_token": id_token})

    def start(self, client: TestClient) -> dict[str, str]:
        """Begin a sign-in and return the query sent to Google."""
        response = client.get("/auth/google/start")
        location = urlsplit(response.headers["location"])
        query = {k: v[0] for k, v in parse_qs(location.query).items()}
        self._nonce = query["nonce"]
        return query

    def sign_in(self, client: TestClient) -> httpx.Response:
        query = self.start(client)
        response: httpx.Response = client.get(
            "/auth/google/callback", params={"code": "auth-code", "state": query["state"]}
        )
        return response

    def challenge_matches(self, challenge: str) -> bool:
        verifier = self.token_requests[-1]["code_verifier"].encode()
        digest = base64.urlsafe_b64encode(hashlib.sha256(verifier).digest())
        return digest.rstrip(b"=").decode() == challenge


@pytest.fixture
def fake_google(signing_key: RSAKey) -> Iterator[FakeGoogle]:
    fake = FakeGoogle(signing_key)
    with respx.mock(assert_all_called=False) as router:
        router.post(google.TOKEN_URL).mock(side_effect=fake.token)
        router.get(google.KEYS_URL).respond(json={"keys": [signing_key.as_dict(private=False)]})
        yield fake
