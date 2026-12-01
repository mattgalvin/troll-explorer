"""python -m tests.e2e.server: the real application for the end-to-end tests.

It runs on a temporary database with made-up data, and a fake Lightroom answers its calls.
Around the application, and not part of it, this serves the built front end, signs the
tests in, draws map tiles and exports the static site.
"""

import argparse
import datetime
import ipaddress
import shutil
import tempfile
import threading
from pathlib import Path

import respx
import uvicorn
from cryptography import x509
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID
from fastapi import FastAPI
from pydantic import SecretStr
from sqlalchemy.orm import Session
from starlette.middleware.gzip import GZipMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, RedirectResponse, Response
from starlette.types import Receive, Scope, Send

from app.auth.models import User
from app.auth.sessions import SESSION_COOKIE, create_session
from app.config import REPO_ROOT, Settings
from app.db import utc_now
from app.export import preview
from app.export.content import read_content
from app.export.pages import add_pages
from app.export.paths import DEFAULT_BASE, FRONT_END
from app.export.site import export_site
from app.lightroom.models import CONNECTED, AdobeConnection
from app.main import create_app
from tests.conftest import migrate
from tests.e2e.capacity import fill
from tests.e2e.lightroom import CATALOG, PICTURES, fake_lightroom

APPLICATION = REPO_ROOT / "frontend" / "dist"
OWNER = "e2e-owner@example.com"
# The paths the development server passes to the back end
BACK_END = ("/api", "/auth", "/callback")


def _certificate(folder: Path) -> tuple[Path, Path]:
    """A certificate for this run only. The session cookie needs HTTPS."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])
    now = utc_now()
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(minutes=5))
        .not_valid_after(now + datetime.timedelta(days=1))
        .add_extension(
            x509.SubjectAlternativeName(
                [x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
            ),
            critical=False,
        )
        .sign(key, hashes.SHA256())
    )
    certificate_file, key_file = folder / "certificate.pem", folder / "key.pem"
    certificate_file.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    key_file.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    )
    return certificate_file, key_file


def _settings(folder: Path, origin: str) -> Settings:
    """Everything that matters is given here, so nothing is taken from the owner's set-up."""
    database = f"sqlite:///{folder / 'e2e.db'}"
    migrate(database)
    return Settings(
        _env_file=None,
        database_url=database,
        owner_email=OWNER,
        google_client_id="e2e-google-client-id",
        google_client_secret=SecretStr("e2e-google-client-secret"),
        adobe_client_id="e2e-adobe-client-id",
        adobe_client_secret=SecretStr("e2e-adobe-client-secret"),
        token_encryption_key=SecretStr(Fernet.generate_key().decode()),
        lightroom_troll_folder="Thomas Dambo Trolls",
        ca_bundle=None,
        map_tile_url=f"{origin}/__test__/tiles/{{z}}/{{x}}/{{y}}.png",
        map_attribution="Test tiles",
        # The tests ask for pages far faster than a visitor would
        public_requests_per_minute=100_000,
        public_images_per_minute=100_000,
    )


def _add_owner(app: FastAPI) -> int:
    """The owner, with Lightroom already connected."""
    cipher = app.state.connections.cipher()
    with Session(app.state.engine, expire_on_commit=False) as db:
        owner = User(google_sub="e2e-google-subject", email=OWNER, last_sign_in_at=utc_now())
        db.add(owner)
        db.flush()
        db.add(
            AdobeConnection(
                user_id=owner.id,
                access_token_enc=cipher.encrypt(b"e2e-access-token").decode(),
                refresh_token_enc=cipher.encrypt(b"e2e-refresh-token").decode(),
                access_expires_at=utc_now() + datetime.timedelta(days=1),
                catalog_id=CATALOG,
                status=CONNECTED,
            )
        )
        db.commit()
        return owner.id


class Harness:
    def __init__(self, app: FastAPI, owner_id: int, folder: Path) -> None:
        self.app = app
        self.owner_id = owner_id
        self.site = folder / "site"
        self.cache = folder / "image-cache"
        # The site compressed and over HTTPS, as GitHub Pages sends it
        self.compressed_site = GZipMiddleware(self.site_file, minimum_size=500)

    async def site_file(self, scope: Scope, receive: Receive, send: Send) -> None:
        wanted = (self.site / scope["path"].removeprefix(DEFAULT_BASE)).resolve()
        if wanted.is_dir():
            wanted /= "index.html"
        found = wanted.is_relative_to(self.site) and wanted.is_file()
        response = FileResponse(
            wanted if found else self.site / "404.html", status_code=200 if found else 404
        )
        await response(scope, receive, send)

    def fill(self, request: Request) -> Response:
        with Session(self.app.state.engine) as db:
            wanted = request.query_params
            fill(db, self.owner_id, int(wanted["trolls"]), int(wanted["photos"]))
        return Response(status_code=204)

    def sign_in(self) -> Response:
        with Session(self.app.state.engine) as db:
            token = create_session(db, db.get_one(User, self.owner_id), 1)
            db.commit()
        response = RedirectResponse("/", status_code=303)
        response.set_cookie(SESSION_COOKIE, token, secure=True, httponly=True, samesite="lax")
        return response

    async def export(self) -> Response:
        """What scripts/build-site.sh does, into the temporary folder."""
        state = self.app.state
        await export_site(
            state.engine, state.settings, state.library, self.site, self.cache, allow_empty=True
        )
        private = read_content(state.engine, state.settings).private
        add_pages(self.site, FRONT_END, DEFAULT_BASE, private)
        return Response(status_code=204)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path: str = scope.get("path", "")
        if scope["type"] != "http" or any(
            path == start or path.startswith(f"{start}/") for start in BACK_END
        ):
            await self.app(scope, receive, send)
            return
        if path.startswith(DEFAULT_BASE):
            await self.compressed_site(scope, receive, send)
            return
        if path == "/__test__/fill" and scope["method"] == "POST":
            response = self.fill(Request(scope))
        elif path == "/__test__/sign-in":
            response = self.sign_in()
        elif path == "/__test__/export" and scope["method"] == "POST":
            response = await self.export()
        elif path.startswith("/__test__/tiles/"):
            response = FileResponse(PICTURES / "tile.png")
        else:
            wanted = (APPLICATION / path.lstrip("/")).resolve()
            inside = wanted.is_relative_to(APPLICATION) and wanted.is_file()
            response = FileResponse(wanted if inside else APPLICATION / "index.html")
        await response(scope, receive, send)


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m tests.e2e.server", description=__doc__)
    parser.add_argument("--port", type=int, default=4600)
    parser.add_argument("--site-port", type=int, default=4601)
    options = parser.parse_args()
    for built in (APPLICATION, FRONT_END):
        if not (built / "index.html").is_file():
            raise SystemExit("Build the front end first: npm run build && npm run build:site")

    folder = Path(tempfile.mkdtemp(prefix="troll-explorer-e2e-"))
    try:
        origin = f"https://localhost:{options.port}"
        app = create_app(_settings(folder, origin))
        harness = Harness(app, _add_owner(app), folder)
        # Without a line for every file it serves
        preview.SiteHandler.log_message = lambda *_: None  # type: ignore[method-assign]
        site = preview.server(harness.site, DEFAULT_BASE, options.site_port)
        threading.Thread(target=site.serve_forever, daemon=True).start()
        certificate, key = _certificate(folder)
        with respx.mock(assert_all_called=False) as router:
            fake_lightroom(router)
            uvicorn.run(
                harness,
                host="127.0.0.1",
                port=options.port,
                ssl_certfile=certificate,
                ssl_keyfile=key,
                log_config=None,
            )
    finally:
        shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    main()
