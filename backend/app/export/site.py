"""The export: read, fetch, write, check."""

import shutil
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from pydantic import BaseModel
from sqlalchemy import Engine

from app.config import Settings
from app.export.checks import MAP, SIZE_WARNING, check_site
from app.export.content import Content, read_content
from app.export.errors import ExportError
from app.export.images import ImageStore
from app.lightroom.library import Library


@dataclass(frozen=True)
class Report:
    visits: int
    photos: int
    fetched: int  # image files downloaded this time
    reused: int  # image files taken from the cache
    bytes: int


def _write(path: Path, content: BaseModel) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content.model_dump_json(), encoding="utf-8")


def _write_data(content: Content, root: Path) -> None:
    _write(root / "data/gallery.json", content.gallery)
    _write(root / "data/config.json", content.config)
    (root / "data/map.json").write_bytes(MAP.dump_json(content.map))
    for visit in content.visits:
        _write(root / "data/visits" / f"{visit.id}.json", visit)


def _remove(folder: Path) -> None:
    if folder.exists():
        shutil.rmtree(folder)


async def export_site(
    engine: Engine,
    settings: Settings,
    library: Library,
    output: Path,
    cache: Path,
    *,
    refresh_images: bool = False,
    allow_empty: bool = False,
    report: Callable[[str], None] = lambda _: None,
) -> Report:
    """Build the output folder from empty. After a failure there is no output at all, so
    nothing out of date can be published by mistake. The output folder is replaced."""
    staging = output.with_name(output.name + ".partial")
    _remove(output)
    _remove(staging)
    content = read_content(engine, settings)
    if not content.visits and not allow_empty:
        raise ExportError(
            "No visits are published, so the site would be empty. Check that this is the "
            "right database, or add --allow-empty."
        )
    store = ImageStore(library, settings, cache, refresh_images, report)
    try:
        staging.mkdir(parents=True)
        _write_data(content, staging)
        await store.collect(content.sources, staging / "images")
        size = check_site(staging, content.private)
        # Fetching takes a while, and the owner may have been editing meanwhile
        if read_content(engine, settings) != content:
            raise ExportError("The content changed during the export. Run it again.")
        staging.rename(output)
    finally:
        _remove(staging)
    store.prune(content.sources)
    if size > SIZE_WARNING:
        report(f"Warning: the site is {size / 1e6:.0f} MB, close to the 1 GB limit.")
    return Report(
        visits=len(content.visits),
        photos=len(content.sources),
        fetched=store.fetched,
        reused=store.reused,
        bytes=size,
    )
