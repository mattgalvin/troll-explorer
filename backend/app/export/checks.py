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
ASSET = r"assets/[A-Za-z0-9_.-]+\.(js|css|png|svg|gif|woff2)"
PAGES = re.compile(
    rf"index\.html|404\.html|\.nojekyll|gallery/map/index\.html|gallery/{_ID}/index\.html|{ASSET}"
)
# Addresses only the running application answers; their presence means owner code was built in
APPLICATION_ADDRESS = re.compile(rb"""["'`]/(api|auth)/""")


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


def _page_problems(root: Path, gallery_ids: Iterable[str], base: str) -> list[str]:
    """Missing or wrong pages, once the front end has been added."""
    index = root / "index.html"
    if not index.is_file():
        return ["index.html: missing"]
    page = index.read_text(encoding="utf-8")
    problems: list[str] = []
    copies = ["404.html", "gallery/map/index.html"]
    copies += [f"gallery/{visit_id}/index.html" for visit_id in gallery_ids]
    for name in copies:
        path = root / name
        if not path.is_file():
            problems.append(f"{name}: missing")
        elif path.read_bytes() != index.read_bytes():
            problems.append(f"{name}: differs from index.html")
    if not (root / ".nojekyll").is_file():
        problems.append(".nojekyll: missing")
    references = re.findall(r"""(?:src|href)="([^"]+)\"""", page)
    if not references:
        problems.append("index.html: loads nothing")
    for reference in references:
        if not reference.startswith(base):
            problems.append(f"index.html: {reference} is outside the base path {base}")
        elif not (root / reference.removeprefix(base)).is_file():
            problems.append(f"index.html: {reference} is missing")
    return problems


def check_site(root: Path, private: Iterable[tuple[str, str]], base: str | None = None) -> int:
    """Return the total size in bytes, or raise listing every problem. Private values
    are named only by kind, so that the message is safe to share.

    Without a base path only the exported content is expected; with one, the pages too."""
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
        is_page = base is not None and PAGES.fullmatch(name) is not None
        if not (is_page or EXPECTED.fullmatch(name)):
            problems.append(f"{name}: unexpected file")
        if name.endswith(".js") and APPLICATION_ADDRESS.search(content):
            problems.append(f"{name}: refers to the local application")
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
        problems += [
            f"{name}: not used by any visit"
            for name in sorted(found - wanted)
            if base is None or not PAGES.fullmatch(name)
        ]
        if base is not None:
            ids = [
                name.removeprefix("data/visits/").removesuffix(".json")
                for name in sorted(wanted)
                if name.startswith("data/visits/")
            ]
            problems += _page_problems(root, ids, base)
            # A page for a visit that is not exported would keep its address alive
            allowed = {f"gallery/{visit_id}/index.html" for visit_id in [*ids, "map"]}
            problems += [
                f"{name}: not used by any visit"
                for name in sorted(found - allowed)
                if re.fullmatch(rf"gallery/{_ID}/index\.html", name)
            ]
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
