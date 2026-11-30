"""Publishing to a branch, tried against a throwaway repository and remote."""

import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.export import publish
from app.export.branch import Repository
from app.export.errors import ExportError
from app.export.pages import add_pages
from app.export.publish import publish_site, site_address
from tests.export_fakes import create, export
from tests.lightroom_fakes import PICTURE

BASE = "/troll-explorer/"


def git(folder: Path, *arguments: str) -> str:
    return subprocess.run(
        ["git", "-C", str(folder), *arguments], check=True, capture_output=True, text=True
    ).stdout.strip()


@pytest.fixture(autouse=True)
def plain_git(monkeypatch: pytest.MonkeyPatch) -> None:
    """None of the developer's own git settings, and a made-up author."""
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", "/dev/null")
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    for name in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{name}_NAME", "Tester")
        monkeypatch.setenv(f"GIT_{name}_EMAIL", "tester@example.invalid")


@pytest.fixture
def remote(tmp_path: Path) -> Path:
    folder = tmp_path / "remote.git"
    subprocess.run(["git", "init", "--quiet", "--bare", str(folder)], check=True)
    return folder


@pytest.fixture
def checkout(tmp_path: Path, remote: Path) -> Path:
    folder = tmp_path / "checkout"
    subprocess.run(["git", "init", "--quiet", "-b", "main", str(folder)], check=True)
    (folder / ".gitignore").write_text("data/\n*.jpg\n")
    (folder / "work.txt").write_text("committed")
    git(folder, "add", ".gitignore", "work.txt")
    git(folder, "commit", "--quiet", "-m", "Start")
    git(folder, "remote", "add", "origin", str(remote))
    (folder / "work.txt").write_text("changed, not committed")
    (folder / "staged.txt").write_text("staged")
    git(folder, "add", "staged.txt")
    return folder


class Site:
    """Builds and publishes, keeping what the owner was shown."""

    def __init__(self, app: FastAPI, paths: tuple[Path, Path], checkout: Path) -> None:
        self.app = app
        self.paths = paths
        self.checkout = checkout
        self.front_end = checkout.parent / "dist-site"
        self.front_end.mkdir()
        (self.front_end / "assets").mkdir()
        (self.front_end / "assets/index.js").write_text("// pages\r\n")
        (self.front_end / "index.html").write_text(f'<script src="{BASE}assets/index.js"></script>')
        self.shown: list[str] = []
        self.questions: list[str] = []

    def build(self, **options: Any) -> None:
        export(self.app, self.paths, **options)
        add_pages(self.paths[0], self.front_end, BASE, [])

    def publish(self, answer: bool | Callable[[], bool] = True, base: str = BASE) -> bool:
        self.shown.clear()

        def confirm(question: str) -> bool:
            self.questions.append(question)
            return answer() if callable(answer) else answer

        return publish_site(
            self.app.state.engine,
            self.app.state.settings,
            Repository(self.checkout, "origin", "gh-pages"),
            self.paths[0],
            base,
            confirm=confirm,
            report=self.shown.append,
        )


@pytest.fixture
def site(
    app: FastAPI,
    published: dict[str, Any],
    rendition: respx.Route,
    paths: tuple[Path, Path],
    checkout: Path,
) -> Site:
    return Site(app, paths, checkout)


def files_on(remote: Path) -> set[str]:
    return set(git(remote, "ls-tree", "-r", "--name-only", "gh-pages").splitlines())


def local_state(checkout: Path) -> tuple[str, ...]:
    return (
        git(checkout, "status", "--porcelain"),
        git(checkout, "branch", "--format=%(refname)"),
        git(checkout, "rev-parse", "HEAD"),
        git(checkout, "ls-files", "--stage"),
        (checkout / "work.txt").read_text(),
    )


def test_the_first_publish_makes_one_commit_of_exactly_the_site(site: Site, remote: Path) -> None:
    site.build()
    before = local_state(site.checkout)
    assert site.publish()
    built = {
        p.relative_to(site.paths[0]).as_posix() for p in site.paths[0].rglob("*") if p.is_file()
    }
    assert files_on(remote) == built  # including the pictures the .gitignore names
    assert git(remote, "rev-list", "--count", "gh-pages") == "1"
    script = subprocess.run(
        ["git", "-C", str(remote), "cat-file", "blob", "gh-pages:assets/index.js"],
        check=True,
        capture_output=True,
    ).stdout
    assert script == b"// pages\r\n"  # byte for byte
    assert local_state(site.checkout) == before
    assert "This is the first publish: it creates the gh-pages branch." in site.shown
    assert "Visits added: 1" in site.shown
    assert "  - Big Pete (2026-05-01)" in site.shown
    assert "Photos: 2 added, 0 changed, 0 removed" in site.shown
    assert any(line.startswith("Total size:") for line in site.shown)
    assert "including where photos were taken" in site.questions[0]


def test_later_publishes_replace_the_commit_and_describe_the_changes(
    site: Site, connected: TestClient, remote: Path
) -> None:
    other = create(connected, album_id="sallie", name="Sallie", visit_date="2027-01-01")
    site.build()
    site.publish()
    first = git(remote, "rev-parse", "gh-pages")

    connected.post(f"/api/visits/{other['id']}/unpublish")
    site.build()
    assert site.publish()
    assert git(remote, "rev-list", "--count", "gh-pages") == "1"
    assert git(remote, "rev-parse", "gh-pages") != first
    assert not any(other["id"] in name for name in files_on(remote))
    assert "Visits removed: 1" in site.shown
    assert "  - Sallie (2027-01-01)" in site.shown
    assert "Visits added: 0" in site.shown
    assert "Visits changed: 0" in site.shown
    assert "Photos: 0 added, 0 changed, 2 removed" in site.shown
    assert "The troll order has changed" not in site.shown

    connected.post(f"/api/visits/{other['id']}/publish")
    site.build()
    site.publish()
    assert "Visits added: 1" in site.shown
    assert f"data/visits/{other['id']}.json" in files_on(remote)


def test_a_new_troll_order_is_reported(site: Site, connected: TestClient) -> None:
    other = create(connected, album_id="sallie", name="Sallie", visit_date="2027-01-01")
    connected.post(f"/api/visits/{other['id']}/publish")
    site.build()
    site.publish()
    ids = [t["id"] for t in connected.get("/api/trolls").json()]
    connected.put("/api/trolls/order", json={"troll_ids": ids[::-1]})
    site.build()
    assert site.publish()
    assert "The troll order has changed" in site.shown
    assert "Visits changed: 0" in site.shown


def test_edited_text_and_pictures_count_as_changes(
    site: Site,
    connected: TestClient,
    published: dict[str, Any],
    rendition: respx.Route,
) -> None:
    site.build()
    site.publish()
    connected.patch(
        f"/api/visits/{published['id']}",
        json={"visit_date": "2026-05-01", "story": "New words"},
    )
    site.build()
    site.publish()
    assert "Visits changed: 1" in site.shown
    assert "Photos: 0 added, 0 changed, 0 removed" in site.shown

    edited = PICTURE.replace(b"\x00\x02\x01", b"\x00\x02\x02")
    rendition.mock(return_value=httpx.Response(200, content=edited))
    site.build(refresh_images=True)
    site.publish()
    assert "Visits changed: 1" in site.shown
    assert "Photos: 0 added, 2 changed, 0 removed" in site.shown


def test_nothing_is_pushed_when_nothing_changed(site: Site, remote: Path) -> None:
    site.build()
    site.publish()
    first = git(remote, "rev-parse", "gh-pages")
    site.build()
    assert not site.publish()
    assert site.shown == ["The published site is already up to date."]
    assert len(site.questions) == 1
    assert git(remote, "rev-parse", "gh-pages") == first


def test_declining_publishes_nothing(site: Site, remote: Path) -> None:
    site.build()
    assert not site.publish(answer=False)
    assert site.shown[-1] == "Nothing was published."
    assert git(remote, "branch", "--list") == ""


def test_content_withdrawn_since_the_build_stops_it(
    site: Site, connected: TestClient, published: dict[str, Any], remote: Path
) -> None:
    site.build()
    connected.post(f"/api/visits/{published['id']}/unpublish")
    with pytest.raises(ExportError, match="draft visit ID"):
        site.publish()
    assert site.questions == []
    assert git(remote, "branch", "--list") == ""


def test_edits_since_the_build_stop_it(
    site: Site, connected: TestClient, published: dict[str, Any]
) -> None:
    site.build()
    connected.patch(
        f"/api/visits/{published['id']}", json={"visit_date": "2026-05-01", "story": "Later"}
    )
    with pytest.raises(ExportError, match="changed since the site was built"):
        site.publish()


def test_edits_while_waiting_for_the_answer_stop_it(
    site: Site, connected: TestClient, published: dict[str, Any], remote: Path
) -> None:
    site.build()

    def withdraw_then_agree() -> bool:
        connected.post(f"/api/visits/{published['id']}/unpublish")
        return True

    with pytest.raises(ExportError, match="changed while waiting"):
        site.publish(answer=withdraw_then_agree)
    assert git(remote, "branch", "--list") == ""


def test_a_branch_someone_else_made_is_left_alone(site: Site, remote: Path) -> None:
    git(site.checkout, "push", "--quiet", "origin", "main:gh-pages")
    before = git(remote, "rev-parse", "gh-pages")
    site.build()
    with pytest.raises(ExportError, match="did not make"):
        site.publish()
    assert git(remote, "rev-parse", "gh-pages") == before


def test_a_branch_that_moves_while_waiting_is_not_overwritten(site: Site, remote: Path) -> None:
    site.build()

    def push_then_agree() -> bool:
        git(site.checkout, "push", "--quiet", "origin", "main:gh-pages")
        return True

    with pytest.raises(ExportError, match="The push failed"):
        site.publish(answer=push_then_agree)
    assert git(remote, "rev-parse", "gh-pages") == git(site.checkout, "rev-parse", "main")


def test_the_site_must_be_built(site: Site) -> None:
    with pytest.raises(ExportError, match="not been built"):
        site.publish()


def test_an_unreachable_remote_is_explained(site: Site) -> None:
    site.build()
    git(site.checkout, "remote", "set-url", "origin", str(site.checkout.parent / "absent"))
    with pytest.raises(ExportError, match="git ls-remote failed"):
        site.publish()


def test_the_base_path_must_suit_the_repository(site: Site) -> None:
    site.build()
    git(site.checkout, "remote", "set-url", "origin", "git@github.com:someone/other-name.git")
    with pytest.raises(ExportError, match="SITE_BASE=/other-name/"):
        site.publish()


@pytest.mark.parametrize(
    ("remote_address", "expected"),
    [
        (
            "git@github.com:Someone/troll-explorer.git",
            ("https://someone.github.io/troll-explorer/", "/troll-explorer/"),
        ),
        (
            "https://github.com/someone/troll-explorer",
            ("https://someone.github.io/troll-explorer/", "/troll-explorer/"),
        ),
        (
            "ssh://git@github.com/someone/someone.github.io.git",
            ("https://someone.github.io/", "/"),
        ),
        ("/srv/git/troll-explorer.git", None),
    ],
)
def test_the_address_follows_from_the_remote(
    remote_address: str, expected: tuple[str, str] | None
) -> None:
    assert site_address(remote_address) == expected


@pytest.mark.parametrize(
    ("typed", "agreed"), [("yes", True), (" YES ", True), ("y", False), ("", False)]
)
def test_only_yes_agrees(monkeypatch: pytest.MonkeyPatch, typed: str, agreed: bool) -> None:
    monkeypatch.setattr("builtins.input", lambda _: typed)
    assert publish._ask("Publish?") is agreed


def test_no_answer_means_no(monkeypatch: pytest.MonkeyPatch) -> None:
    def closed(_: str) -> str:
        raise EOFError

    monkeypatch.setattr("builtins.input", closed)
    assert publish._ask("Publish?") is False


def test_the_command_reports_failure(
    app: FastAPI,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(publish, "get_settings", lambda: app.state.settings)
    monkeypatch.setattr(publish, "OUTPUT", tmp_path / "absent")
    capsys.readouterr()
    assert publish.main() == 1
    assert "Publishing failed. The site has not been built." in capsys.readouterr().err
