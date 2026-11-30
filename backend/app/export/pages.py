"""python -m app.export.pages: add the built front end to the exported content."""

import shutil
import sys
from collections.abc import Iterable
from pathlib import Path

from sqlalchemy.exc import SQLAlchemyError

from app.config import get_settings
from app.db import build_engine
from app.export.checks import check_site
from app.export.content import read_content
from app.export.errors import ExportError
from app.export.paths import FRONT_END, OUTPUT, site_base
from app.public.schemas import SiteGallery

CONTENT = ("data", "images")  # what the exporter wrote


def route_files(gallery: SiteGallery) -> list[str]:
    """A copy of the page for each address, so that GitHub Pages can open any of them
    directly. 404.html lets the front end answer every other address."""
    return [
        "404.html",
        "gallery/map/index.html",
        *(f"gallery/{visit.id}/index.html" for visit in gallery.visits),
    ]


def add_pages(output: Path, front_end: Path, base: str, private: Iterable[tuple[str, str]]) -> int:
    """Return the size of the finished site. After a failure there is no output at all."""
    gallery_file = output / "data" / "gallery.json"
    if not gallery_file.is_file():
        raise ExportError("There is no exported content. Run python -m app.export first.")
    if not (front_end / "index.html").is_file():
        raise ExportError("The front end is not built. Run npm run build:site in frontend/.")
    try:
        for path in output.iterdir():  # pages from an earlier run
            if path.name not in CONTENT:
                if path.is_dir() and not path.is_symlink():
                    shutil.rmtree(path)
                else:
                    path.unlink()
        shutil.copytree(front_end, output, dirs_exist_ok=True)
        gallery = SiteGallery.model_validate_json(gallery_file.read_bytes())
        for name in route_files(gallery):
            copy = output / name
            copy.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(output / "index.html", copy)
        (output / ".nojekyll").touch()  # serve the files as they are
        return check_site(output, private, base)
    except BaseException:
        shutil.rmtree(output, ignore_errors=True)
        raise


def main() -> int:
    try:
        settings = get_settings()
        engine = build_engine(settings.database_url)
        try:
            # Read again: anything withdrawn since the export now counts as private
            private = read_content(engine, settings).private
        finally:
            engine.dispose()
        size = add_pages(OUTPUT, FRONT_END, site_base(), private)
    except ExportError as error:
        print(f"Building the site failed. {error}", file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        print(
            f"Building the site failed. The database could not be read ({type(error).__name__}).",
            file=sys.stderr,
        )
        return 1
    print(f"The site is ready in {OUTPUT} ({size / 1e6:.1f} MB).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
