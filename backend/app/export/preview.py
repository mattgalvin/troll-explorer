"""python -m app.export.preview: serve the built site as GitHub Pages would."""

import argparse
import contextlib
import sys
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from app.export.errors import ExportError
from app.export.paths import OUTPUT, site_base

PORT = 4173


class SiteHandler(SimpleHTTPRequestHandler):
    """Serves the folder under the base path, answering unknown addresses with 404.html."""

    def __init__(self, *args: Any, base: str, **kwargs: Any) -> None:
        self.base = base
        super().__init__(*args, **kwargs)

    def send_head(self) -> Any:
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if path == self.base.rstrip("/") and path:
            self.send_response(HTTPStatus.MOVED_PERMANENTLY)
            self.send_header("Location", self.base)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        if not path.startswith(self.base):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        return super().send_head()

    def translate_path(self, path: str) -> str:
        return super().translate_path("/" + path.removeprefix(self.base))

    def list_directory(self, path: Any) -> None:
        self.send_error(HTTPStatus.NOT_FOUND)

    def send_error(self, code: int, message: str | None = None, explain: str | None = None) -> None:
        page = Path(self.directory) / "404.html"
        if code != HTTPStatus.NOT_FOUND or not page.is_file():
            super().send_error(code, message, explain)
            return
        body = page.read_bytes()
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)


def server(folder: Path, base: str, port: int) -> ThreadingHTTPServer:
    """Reachable from this computer only."""
    handler = partial(SiteHandler, directory=str(folder), base=base)
    return ThreadingHTTPServer(("127.0.0.1", port), handler)


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.export.preview", description="Serve data/site on this computer."
    )
    parser.add_argument("--port", type=int, default=PORT)
    options = parser.parse_args(arguments)
    try:
        base = site_base()
        if not (OUTPUT / "index.html").is_file():
            raise ExportError("The site has not been built. Run scripts/build-site.sh.")
    except ExportError as error:
        print(error, file=sys.stderr)
        return 1
    with server(OUTPUT, base, options.port) as httpd:
        print(f"Preview: http://localhost:{options.port}{base} (Ctrl+C stops it)", flush=True)
        with contextlib.suppress(KeyboardInterrupt):
            httpd.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
