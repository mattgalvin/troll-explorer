"""Adding the front end to the export, and serving the result."""

import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx
from fastapi import FastAPI

from app.export import pages, preview
from app.export.checks import check_site
from app.export.errors import ExportError
from app.export.paths import site_base
from tests.export_fakes import export, files

BASE = "/troll-explorer/"
INDEX = f'<script src="{BASE}assets/index-a1.js"></script>'


@pytest.fixture
def front_end(tmp_path: Path) -> Path:
    folder = tmp_path / "dist-site"
    (folder / "assets").mkdir(parents=True)
    (folder / "index.html").write_text(INDEX)
    (folder / "assets/index-a1.js").write_text("fetch(base + 'data/gallery.json')")
    return folder


@pytest.fixture
def exported(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
) -> Path:
    export(app, paths)
    return paths[0]


def test_adds_a_page_for_every_address(
    exported: Path, published: dict[str, Any], front_end: Path
) -> None:
    content = files(exported)
    size = pages.add_pages(exported, front_end, BASE, [])
    added = {
        "index.html",
        "404.html",
        ".nojekyll",
        "assets/index-a1.js",
        "gallery/map/index.html",
        f"gallery/{published['id']}/index.html",
    }
    assert files(exported) == content | added
    for name in added - {".nojekyll", "assets/index-a1.js"}:
        assert (exported / name).read_text() == INDEX
    assert size == sum(p.stat().st_size for p in exported.rglob("*") if p.is_file())


def test_pages_can_be_rebuilt(exported: Path, front_end: Path) -> None:
    pages.add_pages(exported, front_end, BASE, [])
    (exported / "gallery/old").mkdir()
    (exported / "gallery/old/index.html").write_text(INDEX)
    (front_end / "assets/index-a1.js").rename(front_end / "assets/index-b2.js")
    (front_end / "index.html").write_text(INDEX.replace("a1", "b2"))
    pages.add_pages(exported, front_end, BASE, [])
    assert not (exported / "gallery/old").exists()
    assert [p.name for p in (exported / "assets").iterdir()] == ["index-b2.js"]


@pytest.mark.parametrize(
    ("name", "content", "problem"),
    [
        ("assets/index-a1.js", "fetch('/api/trolls')", "refers to the local application"),
        ("assets/index-a1.js", 'go("/auth/google/start")', "refers to the local application"),
        ("assets/index-a1.js", "const who = 'owner@example.com'", "owner email"),
        ("index.html", '<script src="/assets/index-a1.js"></script>', "outside the base path"),
        ("index.html", INDEX.replace("a1", "zz"), "is missing"),
        ("index.html", "<p>nothing</p>", "loads nothing"),
        ("assets/index-a1.js.map", "{}", "unexpected file"),
        ("secrets.txt", "x", "unexpected file"),
    ],
)
def test_a_bad_front_end_leaves_no_output(
    exported: Path, front_end: Path, name: str, content: str, problem: str
) -> None:
    (front_end / name).write_text(content)
    with pytest.raises(ExportError, match=problem):
        pages.add_pages(exported, front_end, BASE, [("owner email", "owner@example.com")])
    assert not exported.exists()


@pytest.mark.parametrize(
    ("damage", "problem"),
    [
        (lambda root: (root / "404.html").unlink(), "404.html: missing"),
        (lambda root: (root / "gallery/map/index.html").write_text("x"), "differs"),
        (lambda root: (root / ".nojekyll").unlink(), "nojekyll: missing"),
        (
            lambda root: (
                (root / "gallery/gone").mkdir(),
                (root / "gallery/gone/index.html").write_text(INDEX),
            ),
            "gone/index.html: not used",
        ),
    ],
)
def test_the_checks_find_damaged_pages(
    exported: Path, front_end: Path, damage: Any, problem: str
) -> None:
    pages.add_pages(exported, front_end, BASE, [])
    damage(exported)
    with pytest.raises(ExportError, match=problem):
        check_site(exported, [], BASE)


def test_needs_the_export_and_the_build(tmp_path: Path, exported: Path, front_end: Path) -> None:
    with pytest.raises(ExportError, match="no exported content"):
        pages.add_pages(tmp_path / "absent", front_end, BASE, [])
    with pytest.raises(ExportError, match="not built"):
        pages.add_pages(exported, tmp_path / "absent", BASE, [])
    assert exported.exists()  # nothing was started, so nothing is removed


def test_the_command_counts_withdrawn_visits_as_private(
    app: FastAPI,
    connected: Any,
    exported: Path,
    published: dict[str, Any],
    front_end: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(pages, "get_settings", lambda: app.state.settings)
    monkeypatch.setattr(pages, "OUTPUT", exported)
    monkeypatch.setattr(pages, "FRONT_END", front_end)
    capsys.readouterr()
    assert pages.main() == 0
    assert "The site is ready" in capsys.readouterr().out
    connected.post(f"/api/visits/{published['id']}/unpublish")
    assert pages.main() == 1
    assert "draft visit ID" in capsys.readouterr().err
    assert not exported.exists()


@pytest.mark.parametrize("base", ["troll-explorer/", "/troll-explorer", ""])
def test_the_base_path_needs_both_slashes(monkeypatch: pytest.MonkeyPatch, base: str) -> None:
    monkeypatch.setenv("SITE_BASE", base)
    with pytest.raises(ExportError):
        site_base()


# --- Preview -----------------------------------------------------------------


@pytest.fixture
def served(tmp_path: Path) -> Iterator[httpx.Client]:
    root = tmp_path / "served"
    (root / "gallery/map").mkdir(parents=True)
    (root / "assets").mkdir()
    (root / "index.html").write_text("front")
    (root / "gallery/map/index.html").write_text("map")
    (root / "404.html").write_text("not found page")
    (tmp_path / "outside.txt").write_text("outside")
    with preview.server(root, BASE, 0) as httpd:
        thread = threading.Thread(target=httpd.serve_forever)
        thread.start()
        try:
            address = f"http://127.0.0.1:{httpd.server_address[1]}"
            with httpx.Client(base_url=address, trust_env=False) as client:
                yield client
        finally:
            httpd.shutdown()
            thread.join()


def test_the_preview_behaves_like_github_pages(served: httpx.Client) -> None:
    assert served.get(BASE).text == "front"
    assert served.get(f"{BASE}gallery/map/?x=1").text == "map"
    for address, target in [
        ("/troll-explorer", BASE),
        (f"{BASE}gallery/map", f"{BASE}gallery/map/"),
    ]:
        moved = served.get(address)
        assert (moved.status_code, moved.headers["location"]) == (301, target)
    for address in (
        f"{BASE}gallery/gone",
        f"{BASE}assets/",  # no folder listings
        f"{BASE}%2e%2e/outside.txt",
        f"{BASE}..%2foutside.txt",
        "/",
        "/index.html",
    ):
        answer = served.get(address)
        assert (answer.status_code, answer.text) == (404, "not found page"), address
    assert served.head(f"{BASE}gone").status_code == 404
