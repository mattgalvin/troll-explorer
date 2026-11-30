"""Read-only calls to the Lightroom API."""

import asyncio
import json
import logging
import re
import ssl
from typing import Any
from urllib.parse import urljoin, urlsplit

import httpx

from app.config import Settings
from app.lightroom.connection import Connections
from app.lightroom.errors import Lapsed, NotFound, RateLimited, Unavailable

API_BASE = "https://lr.adobe.io/v2/"
API_HOST = "lr.adobe.io"
MAX_REDIRECTS = 3
MAX_ATTEMPTS = 3
MAX_WAIT_SECONDS = 5
MAX_PAGES = 100
_PREFIX = re.compile(r"^\s*while\s*\(\s*1\s*\)\s*\{\s*\}\s*")
_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
logger = logging.getLogger(__name__)


def build_http(settings: Settings) -> httpx.AsyncClient:
    """For calls to Adobe and Google. Redirects are followed only where code checks them."""
    # Certificates are always verified; a custom bundle only adds trusted authorities
    tls = ssl.create_default_context()
    if settings.ca_bundle:
        tls.load_verify_locations(settings.ca_bundle)
    return httpx.AsyncClient(timeout=30, verify=tls, follow_redirects=False)


def check_id(value: str) -> str:
    """Only identifiers that cannot change the shape of an API path."""
    if not _ID.fullmatch(value):
        raise NotFound("Invalid identifier")
    return value


def check_url(url: str) -> str:
    """Credentials are only ever sent to the Lightroom API over HTTPS."""
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc != API_HOST:
        raise Unavailable("Refused an address outside the Lightroom API")
    return url


def next_page(page: dict[str, Any]) -> str | None:
    href = page.get("links", {}).get("next", {}).get("href")
    return check_url(urljoin(page.get("base", API_BASE), href)) if href else None


class LightroomClient:
    def __init__(
        self, http: httpx.AsyncClient, connections: Connections, client_id: str, limit: int = 4
    ) -> None:
        self._http = http
        self._connections = connections
        self._client_id = client_id
        self._slots = asyncio.Semaphore(limit)

    async def get(self, user_id: int, url: str) -> httpx.Response:
        """A successful response, after redirects, retries and one token replacement."""
        url = check_url(urljoin(API_BASE, url))
        token = await self._connections.access_token(user_id)
        replaced = False
        redirects = attempts = 0
        while True:
            try:
                async with self._slots:
                    response = await self._http.get(
                        url,
                        headers={"Authorization": f"Bearer {token}", "x-api-key": self._client_id},
                    )
            except httpx.HTTPError as error:
                attempts += 1
                if attempts >= MAX_ATTEMPTS:
                    raise Unavailable(f"Request failed: {type(error).__name__}") from error
                await asyncio.sleep(0.5 * attempts)
                continue

            status = response.status_code
            if response.is_success:
                return response
            if status in (301, 302, 303, 307, 308):
                redirects += 1
                if redirects > MAX_REDIRECTS or "location" not in response.headers:
                    raise Unavailable("Unusable redirect from Lightroom")
                url = check_url(urljoin(url, response.headers["location"]))
            elif status == 401:
                if replaced:
                    await self._connections.mark_lapsed(user_id)
                    raise Lapsed()
                token = await self._connections.access_token(user_id, rejected=token)
                replaced = True
            elif status == 404:
                raise NotFound()
            elif status == 429 or status >= 500:
                attempts += 1
                header = response.headers.get("retry-after", "")
                wait = int(header) if header.isdigit() else attempts
                if attempts >= MAX_ATTEMPTS or wait > MAX_WAIT_SECONDS:
                    logger.warning("Lightroom answered HTTP %s", status)
                    if status == 429:
                        raise RateLimited(retry_after=wait)
                    raise Unavailable(f"Lightroom answered HTTP {status}")
                await asyncio.sleep(wait)
            else:
                logger.warning("Lightroom answered HTTP %s", status)
                raise Unavailable(f"Lightroom answered HTTP {status}")

    async def get_json(self, user_id: int, url: str) -> dict[str, Any]:
        response = await self.get(user_id, url)
        try:
            body = json.loads(_PREFIX.sub("", response.text))
        except ValueError as error:
            raise Unavailable("Lightroom sent unreadable data") from error
        if not isinstance(body, dict):
            raise Unavailable("Lightroom sent unexpected data")
        return body

    async def get_all(self, user_id: int, url: str) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        following: str | None = url
        for _ in range(MAX_PAGES):
            if following is None:
                return items
            page = await self.get_json(user_id, following)
            items += page.get("resources", [])
            following = next_page(page)
        raise Unavailable("Too many pages from Lightroom")

    async def catalog_id(self, user_id: int) -> str:
        # Check the connection first, so a lapsed one is never hidden by the saved ID
        await self._connections.access_token(user_id)
        if saved := self._connections.catalog_id(user_id):
            return saved
        found = check_id(str((await self.get_json(user_id, "catalog")).get("id", "")))
        self._connections.save_catalog_id(user_id, found)
        return found
