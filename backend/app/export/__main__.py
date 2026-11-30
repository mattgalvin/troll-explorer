"""python -m app.export: write the published visits to data/site."""

import argparse
import asyncio
import sys

from sqlalchemy.exc import SQLAlchemyError

from app.config import REPO_ROOT, get_settings
from app.db import build_engine
from app.export.errors import ExportError
from app.export.site import Report, export_site
from app.lightroom.client import LightroomClient, build_http
from app.lightroom.connection import Connections
from app.lightroom.library import Library

OUTPUT = REPO_ROOT / "data" / "site"
CACHE = REPO_ROOT / "data" / "image-cache"


async def run(refresh_images: bool, allow_empty: bool) -> Report:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    try:
        async with build_http(settings) as http:
            connections = Connections(engine, settings, http)
            library = Library(
                LightroomClient(http, connections, settings.adobe_client_id), connections
            )
            return await export_site(
                engine,
                settings,
                library,
                OUTPUT,
                CACHE,
                refresh_images=refresh_images,
                allow_empty=allow_empty,
                report=print,
            )
    finally:
        engine.dispose()


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.export",
        description="Write the published visits and their photos to data/site.",
    )
    parser.add_argument(
        "--refresh-images",
        action="store_true",
        help="fetch every photo again, to pick up edits and deletions made in Lightroom",
    )
    parser.add_argument(
        "--allow-empty", action="store_true", help="export even if no visits are published"
    )
    options = parser.parse_args(arguments)
    try:
        report = asyncio.run(run(options.refresh_images, options.allow_empty))
    except ExportError as error:
        print(f"Export failed. {error}", file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        # The full message could repeat stored values
        print(
            f"Export failed. The database could not be read ({type(error).__name__}). "
            "Run scripts/setup.sh to bring it up to date.",
            file=sys.stderr,
        )
        return 1
    print(
        f"Exported {report.visits} visits and {report.photos} photos to {OUTPUT} "
        f"({report.bytes / 1e6:.1f} MB). Image files: {report.fetched} fetched, "
        f"{report.reused} reused."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
