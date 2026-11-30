"""Where the site is built, and the address it will be served under."""

import os

from app.config import REPO_ROOT
from app.export.errors import ExportError

OUTPUT = REPO_ROOT / "data" / "site"
CACHE = REPO_ROOT / "data" / "image-cache"
FRONT_END = REPO_ROOT / "frontend" / "dist-site"
DEFAULT_BASE = "/troll-explorer/"  # also the default in frontend/vite.site.config.ts


def site_base() -> str:
    """The path the site lives under, from SITE_BASE."""
    base = os.environ.get("SITE_BASE", DEFAULT_BASE)
    if not (base.startswith("/") and base.endswith("/")):
        raise ExportError("SITE_BASE must start and end with a slash, such as /troll-explorer/")
    return base
