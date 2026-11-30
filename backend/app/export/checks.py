"""Checks made on the finished files before they may be published."""

import json
import re
from collections.abc import Iterable
from pathlib import Path

from pydantic import TypeAdapter

from app.export.errors import ExportError
from app.export.images import SITE_SIZES, file_name, is_clean_jpeg
from app.public.schemas import MapEntry, PublicVisit, SiteGallery

SIZE_LIMIT = 1_000_000_000  # GitHub Pages
SIZE_WARNING = 800_000_000
LONG_ENOUGH = 8  # shorter values are only matched as a whole piece of text
MAP = TypeAdapter(list[MapEntry])
_ID = r"[A-Za-z0-9_-]+"
EXPECTED = re.compile(
    rf"data/(gallery|map|config)\.json|data/visits/{_ID}\.json"
    rf"|images/{_ID}-({'|'.join(SITE_SIZES)})\.jpg"
)


def _holds(content: bytes, value: str) -> bool:
    # JSON may escape characters, so look for the value both ways
    forms = {value, json.dumps(value)[1:-1], json.dumps(value, ensure_ascii=False)[1:-1]}
    if len(value) < LONG_ENOUGH:
        return any(f'"{form}"'.encode() in content for form in forms)
    lowered = content.lower()
    return any(form.lower().encode() in lowered for form in forms)


def _expected_files(root: Path) -> set[str]:
    """The files the gallery says there should be."""
    gallery = SiteGallery.model_validate_json((root / "data/gallery.json").read_bytes())
    wanted = {"data/gallery.json", "data/map.json", "data/config.json"}
    for entry in gallery.visits:
        name = f"data/visits/{entry.id}.json"
        wanted.add(name)
        visit = PublicVisit.model_validate_json((root / name).read_bytes())
        wanted |= {
            f"images/{file_name(photo.id, size)}" for photo in visit.photos for size in SITE_SIZES
        }
    return wanted


def check_site(root: Path, private: Iterable[tuple[str, str]]) -> int:
    """Return the total size in bytes, or raise listing every problem. Private values
    are named only by kind, so that the message is safe to share."""
    problems: list[str] = []
    private = list(private)
    found: set[str] = set()
    total = 0
    for path in sorted(root.rglob("*")):
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            problems.append(f"{name}: links are not allowed")
            continue
        if path.is_dir():
            continue
        found.add(name)
        content = path.read_bytes()
        total += len(content)
        if not EXPECTED.fullmatch(name):
            problems.append(f"{name}: unexpected file")
        if name.endswith(".jpg") and not is_clean_jpeg(content):
            problems.append(f"{name}: not a JPEG free of metadata")
        problems += [
            f"{name}: contains a private value ({kind})"
            for kind in sorted({kind for kind, value in private if _holds(content, value)})
        ]
    try:
        wanted = _expected_files(root)
    except (OSError, ValueError) as error:
        problems.append(f"The gallery data cannot be read: {type(error).__name__}")
    else:
        problems += [f"{name}: missing" for name in sorted(wanted - found)]
        problems += [f"{name}: not used by any visit" for name in sorted(found - wanted)]
        try:
            entries = MAP.validate_json((root / "data/map.json").read_bytes())
        except (OSError, ValueError):
            problems.append("data/map.json: cannot be read")
        else:
            if any(f"data/visits/{e.visit_id}.json" not in wanted for e in entries):
                problems.append("data/map.json: links to a visit that is not exported")
    if total > SIZE_LIMIT:
        problems.append(f"The site is {total / 1e6:.0f} MB; the limit is {SIZE_LIMIT / 1e6:.0f} MB")
    if problems:
        raise ExportError(
            "The output failed its checks:\n" + "\n".join(f"  - {p}" for p in problems)
        )
    return total
