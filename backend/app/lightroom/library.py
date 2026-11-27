"""Folders, albums, photos and renditions, in the application's own terms."""

import asyncio
import time
from dataclasses import dataclass
from typing import Any, Literal

from cryptography.fernet import InvalidToken

from app.lightroom.client import LightroomClient, check_id, check_url, next_page
from app.lightroom.connection import Connections
from app.lightroom.errors import NotFound, Unavailable
from app.lightroom.jpeg import strip_metadata

Size = Literal["thumbnail2x", "640", "1280", "2048"]
ALBUM_SUBTYPES = {"collection", "project"}
CACHE_SECONDS = 60
PHOTOS_PER_PAGE = 60
SUMMARY_PAGE = 500  # the largest page Lightroom allows


@dataclass(frozen=True)
class Node:
    """A folder or an album."""

    id: str
    name: str
    is_folder: bool
    parent_id: str | None


@dataclass(frozen=True)
class Photo:
    id: str
    captured_at: str | None
    width: int | None
    height: int | None
    has_location: bool


@dataclass(frozen=True)
class AlbumPhoto:
    """A photo with its position, which is kept out of the browsing responses."""

    photo: Photo
    latitude: float | None
    longitude: float | None


def to_album_photo(entry: dict[str, Any]) -> AlbumPhoto | None:
    photo = to_photo(entry)
    if photo is None:
        return None
    latitude = longitude = None
    if photo.has_location:
        location = entry["asset"]["payload"]["location"]
        latitude, longitude = float(location["latitude"]), float(location["longitude"])
    return AlbumPhoto(photo, latitude, longitude)


def _coordinates_valid(location: dict[str, Any]) -> bool:
    return all(
        isinstance(location.get(key), int | float) and abs(location[key]) <= limit
        for key, limit in (("latitude", 90), ("longitude", 180))
    )


def to_node(resource: dict[str, Any]) -> Node | None:
    subtype = resource.get("subtype", "")
    is_folder = subtype.endswith("_set")
    if not (is_folder or subtype in ALBUM_SUBTYPES):
        return None  # imports and smart albums are not offered
    payload = resource.get("payload", {})
    return Node(
        id=resource["id"],
        name=payload.get("name") or "(unnamed)",
        is_folder=is_folder,
        parent_id=payload.get("parent", {}).get("id"),
    )


def to_photo(entry: dict[str, Any]) -> Photo | None:
    asset = entry.get("asset", {})
    if "id" not in asset or asset.get("subtype", "image") != "image":
        return None
    payload = asset.get("payload", {})
    captured = payload.get("captureDate")
    source = payload.get("importSource", {})
    location = payload.get("location", {})
    return Photo(
        id=asset["id"],
        captured_at=None if not captured or captured.startswith("0000") else captured,
        width=source.get("originalWidth"),
        height=source.get("originalHeight"),
        has_location=_coordinates_valid(location),
    )


class Library:
    def __init__(self, client: LightroomClient, connections: Connections) -> None:
        self._client = client
        self._connections = connections
        self._cache: dict[tuple[int, str], tuple[float, dict[str, Node]]] = {}
        self._lock = asyncio.Lock()

    def forget(self, user_id: int) -> None:
        for key in [k for k in self._cache if k[0] == user_id]:
            del self._cache[key]

    async def nodes(self, user_id: int, refresh: bool = False) -> dict[str, Node]:
        """Every folder and album, cached briefly so browsing does not re-read the list."""
        catalog = await self._client.catalog_id(user_id)
        key = (user_id, catalog)
        async with self._lock:
            cached = self._cache.get(key)
            if cached and not refresh and cached[0] > time.monotonic():
                return cached[1]
            resources = await self._client.get_all(user_id, f"catalogs/{catalog}/albums")
            found = {n.id: n for r in resources if (n := to_node(r))}
            self._cache[key] = (time.monotonic() + CACHE_SECONDS, found)
            return found

    async def photos(
        self, user_id: int, album_id: str, cursor: str | None
    ) -> tuple[list[Photo], str | None]:
        """One page of an album. The cursor is encrypted: browsers never see API addresses."""
        catalog = await self._client.catalog_id(user_id)
        prefix = f"catalogs/{catalog}/albums/{check_id(album_id)}/assets"
        if cursor:
            try:
                url = self._connections.cipher().decrypt(cursor.encode()).decode()
            except (InvalidToken, UnicodeError) as error:
                raise NotFound("Invalid page cursor") from error
            if f"/{prefix}?" not in check_url(url):
                raise NotFound("The page cursor belongs to another album")
        else:
            url = f"{prefix}?embed=asset&limit={PHOTOS_PER_PAGE}"
        page = await self._client.get_json(user_id, url)
        photos = [p for entry in page.get("resources", []) if (p := to_photo(entry))]
        following = next_page(page)
        if following:
            following = self._connections.cipher().encrypt(following.encode()).decode()
        return photos, following

    async def album(self, user_id: int, album_id: str) -> Node:
        """The album, re-reading the library once in case it is new."""
        node = (await self.nodes(user_id)).get(album_id)
        if node is None or node.is_folder:
            node = (await self.nodes(user_id, refresh=True)).get(album_id)
        if node is None or node.is_folder:
            raise NotFound()
        return node

    async def all_photos_in_catalog(
        self, user_id: int, album_id: str
    ) -> tuple[str, list[AlbumPhoto]]:
        """The catalog ID and every photo in the album."""
        catalog = await self._client.catalog_id(user_id)
        entries = await self._client.get_all(
            user_id,
            f"catalogs/{catalog}/albums/{check_id(album_id)}/assets"
            f"?embed=asset&limit={SUMMARY_PAGE}",
        )
        return catalog, [p for entry in entries if (p := to_album_photo(entry))]

    async def all_photos(self, user_id: int, album_id: str) -> list[AlbumPhoto]:
        return (await self.all_photos_in_catalog(user_id, album_id))[1]

    async def album_contents(self, user_id: int, album_id: str) -> tuple[str, list[AlbumPhoto]]:
        """Like all_photos_in_catalog, but an album that has been deleted is simply empty."""
        try:
            return await self.all_photos_in_catalog(user_id, album_id)
        except NotFound:
            return await self._client.catalog_id(user_id), []

    async def asset_exists(self, user_id: int, asset_id: str) -> bool:
        catalog = await self._client.catalog_id(user_id)
        try:
            await self._client.get(user_id, f"catalogs/{catalog}/assets/{check_id(asset_id)}")
        except NotFound:
            return False
        return True

    async def catalog_id(self, user_id: int) -> str:
        return await self._client.catalog_id(user_id)

    async def image(self, user_id: int, asset_id: str, size: Size) -> bytes:
        """A rendition with embedded metadata removed. Held in memory only."""
        catalog = await self._client.catalog_id(user_id)
        response = await self._client.get(
            user_id, f"catalogs/{catalog}/assets/{check_id(asset_id)}/renditions/{size}"
        )
        try:
            return strip_metadata(response.content)
        except ValueError as error:
            raise Unavailable(f"Unusable image from Lightroom: {error}") from error
