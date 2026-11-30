"""Copies of published photos, kept so that each is fetched from Lightroom only once."""

import asyncio
from collections.abc import Callable
from pathlib import Path

from app.config import Settings
from app.export.content import Source
from app.export.errors import ExportError
from app.lightroom.errors import LightroomError, NotFound, RateLimited
from app.lightroom.jpeg import strip_metadata
from app.lightroom.library import Library, Size

# The static site uses these in place of all the sizes the application offers
SITE_SIZES: tuple[Size, ...] = ("640", "2048")
RATE_LIMIT_WAITS = 5
DEFAULT_WAIT_SECONDS = 30
LONGEST_WAIT_SECONDS = 300


def file_name(photo_id: str, size: str) -> str:
    return f"{photo_id}-{size}.jpg"


def is_clean_jpeg(data: bytes) -> bool:
    try:
        return strip_metadata(data) == data
    except ValueError:
        return False


class ImageStore:
    def __init__(
        self,
        library: Library,
        settings: Settings,
        folder: Path,
        refresh: bool,
        report: Callable[[str], None],
    ) -> None:
        self._library = library
        self._settings = settings
        self._folder = folder
        self._refresh = refresh
        self._report = report
        self.fetched = 0
        self.reused = 0

    async def collect(self, sources: list[Source], destination: Path) -> None:
        """Put every size of every photo in the destination. Photos that Lightroom no
        longer has are all listed in one error; any other failure stops at once."""
        self._folder.mkdir(parents=True, exist_ok=True)
        destination.mkdir(parents=True, exist_ok=True)
        missing: list[str] = []
        for number, source in enumerate(sources, start=1):
            try:
                for size in SITE_SIZES:
                    name = file_name(source.photo_id, size)
                    (destination / name).write_bytes(await self._image(source, size, name))
            except NotFound:
                missing.append(source.description)
            except LightroomError as error:
                raise ExportError(
                    f"Could not fetch {source.description}. {error.message}"
                ) from error
            if number % 10 == 0 or number == len(sources):
                self._report(f"Photos: {number} of {len(sources)}")
        if missing:
            raise ExportError(
                "Lightroom no longer provides these photos. Remove them from their visits, "
                "or unpublish the visits:\n" + "\n".join(f"  - {name}" for name in missing)
            )

    def prune(self, sources: list[Source]) -> None:
        """Forget copies of photos that are no longer published."""
        wanted = {file_name(s.photo_id, size) for s in sources for size in SITE_SIZES}
        for path in self._folder.iterdir():
            if path.is_file() and path.name not in wanted:
                path.unlink()

    async def _image(self, source: Source, size: Size, name: str) -> bytes:
        cached = self._folder / name
        if not self._refresh and cached.is_file():
            data = cached.read_bytes()
            if is_clean_jpeg(data):
                self.reused += 1
                return data
        data = await self._fetch(source, size)
        partial = cached.with_suffix(".partial")
        partial.write_bytes(data)
        partial.replace(cached)  # an interrupted export leaves no half-written copy
        self.fetched += 1
        return data

    async def _fetch(self, source: Source, size: Size) -> bytes:
        if not self._settings.lightroom_configured:
            raise ExportError("Lightroom is not set up, so photos cannot be fetched. See README.")
        waits = 0
        while True:
            try:
                if source.catalog_id != await self._library.catalog_id(source.user_id):
                    raise ExportError(
                        f"The connected Lightroom account does not hold {source.description}."
                    )
                return await self._library.image(source.user_id, source.asset_id, size)
            except RateLimited as error:
                waits += 1
                if waits > RATE_LIMIT_WAITS:
                    raise
                seconds = min(error.retry_after or DEFAULT_WAIT_SECONDS, LONGEST_WAIT_SECONDS)
                self._report(f"Lightroom is limiting requests. Waiting {seconds} seconds.")
                await asyncio.sleep(seconds)
