"""python -m app.export.publish: show what will change, ask, and replace the site branch."""

import re
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from pydantic import ValidationError
from sqlalchemy import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.config import REPO_ROOT, Settings, get_settings
from app.db import build_engine
from app.export.branch import Repository
from app.export.checks import MAP, check_site
from app.export.content import Content, read_content
from app.export.errors import ExportError
from app.export.paths import OUTPUT, site_base
from app.public.schemas import PublicVisit, SiteGallery, SiteGalleryEntry

REMOTE = "origin"
BRANCH = "gh-pages"
MARKERS = (".nojekyll", "data/gallery.json")  # present in every site this command made
_PHOTO = re.compile(r"images/([A-Za-z0-9_-]+)-(?:640|2048)\.jpg")
_VISIT = re.compile(r"data/visits/([A-Za-z0-9_-]+)\.json")


@dataclass(frozen=True)
class Changes:
    added: list[str]  # visits, described for the owner
    changed: list[str]
    removed: list[str]
    photos_added: int
    photos_changed: int
    photos_removed: int
    other_files: int  # the pages and shared data
    reordered: bool  # visits in both are listed in a different order

    def lines(self) -> list[str]:
        found: list[str] = []
        for title, visits in (
            ("Visits added", self.added),
            ("Visits changed", self.changed),
            ("Visits removed", self.removed),
        ):
            found.append(f"{title}: {len(visits)}")
            found += [f"  - {visit}" for visit in visits]
        found.append(
            f"Photos: {self.photos_added} added, {self.photos_changed} changed, "
            f"{self.photos_removed} removed"
        )
        if self.reordered:
            found.append("The troll order has changed")
        if self.other_files:
            found.append(f"Page and index files changed: {self.other_files}")
        return found


def site_address(remote_address: str) -> tuple[str, str] | None:
    """The GitHub Pages address and base path for a GitHub remote."""
    found = re.search(r"github\.com[:/]+([^/]+)/([^/]+?)(?:\.git)?/?$", remote_address)
    if not found:
        return None
    owner, name = found[1].lower(), found[2]
    base = "/" if name.lower() == f"{owner}.github.io" else f"/{name}/"
    return f"https://{owner}.github.io{base}", base


def _matches(folder: Path, content: Content) -> bool:
    """Whether the built folder holds what the database says is published now."""
    try:
        gallery = SiteGallery.model_validate_json((folder / "data/gallery.json").read_bytes())
        entries = MAP.validate_json((folder / "data/map.json").read_bytes())
        visits = [
            PublicVisit.model_validate_json((folder / f"data/visits/{v.id}.json").read_bytes())
            for v in content.visits
        ]
    except (OSError, ValidationError):
        return False
    return (gallery, entries, visits) == (content.gallery, content.map, content.visits)


def _visits(repository: Repository, tree: str) -> dict[str, SiteGalleryEntry]:
    try:
        gallery = SiteGallery.model_validate_json(repository.read(tree, "data/gallery.json"))
    except ValidationError:
        return {}  # made by an older version; the file counts still show the changes
    return {entry.id: entry for entry in gallery.visits}


def compare(repository: Repository, old: str | None, tree: str) -> Changes:
    files = repository.changes(old or repository.empty_tree(), tree)
    before = _visits(repository, old) if old else {}
    after = _visits(repository, tree)

    photos: dict[str, set[str]] = {}
    for name, status in files.items():
        if match := _PHOTO.fullmatch(name):
            photos.setdefault(match[1], set()).add(status)
    kinds = [next(iter(s)) if len(s) == 1 else "M" for s in photos.values()]

    # A visit has changed if its text has, or the picture of one of its photos
    altered = {match[1] for name in files if (match := _VISIT.fullmatch(name))}
    for visit_id in after.keys() & before.keys():
        visit = PublicVisit.model_validate_json(
            repository.read(tree, f"data/visits/{visit_id}.json")
        )
        if any(photo.id in photos for photo in visit.photos):
            altered.add(visit_id)

    def describe(entries: dict[str, SiteGalleryEntry], ids: set[str]) -> list[str]:
        return sorted(f"{entries[i].troll_name} ({entries[i].visit_date})" for i in ids)

    return Changes(
        added=describe(after, after.keys() - before.keys()),
        changed=describe(after, altered & after.keys() & before.keys()),
        removed=describe(before, before.keys() - after.keys()),
        photos_added=kinds.count("A"),
        photos_changed=kinds.count("M"),
        photos_removed=kinds.count("D"),
        other_files=sum(not (_PHOTO.fullmatch(name) or _VISIT.fullmatch(name)) for name in files),
        reordered=[i for i in before if i in after] != [i for i in after if i in before],
    )


def publish_site(
    engine: Engine,
    settings: Settings,
    repository: Repository,
    folder: Path,
    base: str,
    *,
    confirm: Callable[[str], bool],
    report: Callable[[str], None],
) -> bool:
    """Return whether anything was published. The folder must already be built."""
    if not (folder / "index.html").is_file():
        raise ExportError("The site has not been built. Run scripts/publish.sh.")
    content = read_content(engine, settings)
    size = check_site(folder, content.private, base)
    if not _matches(folder, content):
        raise ExportError("The content has changed since the site was built. Run it again.")

    address = repository.remote_address()
    expected = site_address(address)
    if expected and expected[1] != base:
        raise ExportError(
            f"The site was built for {base}, but GitHub Pages will serve it at {expected[1]}. "
            f"Set SITE_BASE={expected[1]} and run it again."
        )
    old = repository.published_commit()
    if old and not all(repository.has(old, name) for name in MARKERS):
        raise ExportError(
            f"The {repository.branch} branch holds something this command did not make. "
            "Check it, and delete it if it is not needed."
        )
    tree = repository.tree_of(folder)
    if old and repository.tree_in(old) == tree:
        report("The published site is already up to date.")
        return False

    changes = compare(repository, old, tree)
    where = expected[0] if expected else address
    if not old:
        report(f"This is the first publish: it creates the {repository.branch} branch.")
    for line in changes.lines():
        report(line)
    report(f"Total size: {size / 1e6:.1f} MB")
    question = (
        f"Publish to {where}? Everything listed becomes public, including where photos were taken."
    )
    if not confirm(question):
        report("Nothing was published.")
        return False
    # The answer may have been a long time coming
    if read_content(engine, settings) != content:
        raise ExportError("The content changed while waiting. Run it again.")
    commit = repository.commit(
        tree,
        f"Publish the static site\n\n{len(content.visits)} visits, {len(content.sources)} photos",
    )
    repository.replace_branch(commit, old)
    report(f"Published. GitHub takes a few minutes to update {where}")
    return True


def _ask(question: str) -> bool:
    try:
        return input(f"{question}\nType yes to publish: ").strip().lower() == "yes"
    except (EOFError, KeyboardInterrupt):
        print()
        return False


def main() -> int:
    try:
        settings = get_settings()
        engine = build_engine(settings.database_url)
        try:
            publish_site(
                engine,
                settings,
                Repository(REPO_ROOT, REMOTE, BRANCH),
                OUTPUT,
                site_base(),
                confirm=_ask,
                report=print,
            )
        finally:
            engine.dispose()
    except ExportError as error:
        print(f"Publishing failed. {error}", file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        print(
            f"Publishing failed. The database could not be read ({type(error).__name__}).",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
