"""The generated branch: one commit with no parent, made without touching the checkout."""

import os
import subprocess
import tempfile
from pathlib import Path

from app.export.errors import ExportError


class Repository:
    def __init__(self, root: Path, remote: str, branch: str) -> None:
        self.root = root
        self.remote = remote
        self.branch = branch
        self.ref = f"refs/heads/{branch}"

    def _run(
        self, *arguments: str, data: bytes | None = None, index: Path | None = None
    ) -> subprocess.CompletedProcess[bytes]:
        environment = os.environ | ({"GIT_INDEX_FILE": str(index)} if index else {})
        try:
            return subprocess.run(
                ["git", "-C", str(self.root), *arguments],
                input=data,
                capture_output=True,
                env=environment,
            )
        except FileNotFoundError:
            raise ExportError("git is not installed.") from None

    def _git(self, *arguments: str, data: bytes | None = None, index: Path | None = None) -> bytes:
        done = self._run(*arguments, data=data, index=index)
        if done.returncode:
            reason = done.stderr.decode(errors="replace").strip()
            raise ExportError(f"git {arguments[0]} failed: {reason}")
        return done.stdout

    def _line(self, *arguments: str, data: bytes | None = None) -> str:
        return self._git(*arguments, data=data).decode().strip()

    def remote_address(self) -> str:
        return self._line("remote", "get-url", self.remote)

    def published_commit(self) -> str | None:
        """What the branch holds on the remote now, fetched so that it can be compared."""
        found = self._line("ls-remote", self.remote, self.ref)
        if not found:
            return None
        self._git("fetch", "--quiet", "--no-tags", self.remote, self.ref)
        return found.split()[0]

    def tree_of(self, folder: Path) -> str:
        """Store exactly these files, byte for byte, whatever git's settings would ignore
        or convert."""
        names = sorted(
            path.relative_to(folder).as_posix() for path in folder.rglob("*") if path.is_file()
        )
        paths = "".join(f"{(folder / name).resolve()}\n" for name in names)
        blobs = self._git(
            "hash-object", "-w", "--no-filters", "--stdin-paths", data=paths.encode()
        ).split()
        entries = b"".join(
            b"100644 " + blob + b"\t" + name.encode() + b"\n"
            for blob, name in zip(blobs, names, strict=True)
        )
        with tempfile.TemporaryDirectory() as temporary:
            index = Path(temporary) / "index"
            self._git("update-index", "--add", "--index-info", data=entries, index=index)
            return self._git("write-tree", index=index).decode().strip()

    def empty_tree(self) -> str:
        return self._line("mktree", data=b"")

    def tree_in(self, commit: str) -> str:
        return self._line("rev-parse", f"{commit}^{{tree}}")

    def has(self, commit: str, name: str) -> bool:
        return self._run("cat-file", "-e", f"{commit}:{name}").returncode == 0

    def read(self, tree: str, name: str) -> bytes:
        return self._git("cat-file", "blob", f"{tree}:{name}")

    def changes(self, old: str, new: str) -> dict[str, str]:
        """File name to A (added), M (changed) or D (removed)."""
        fields = self._git("diff-tree", "-r", "-z", "--no-renames", "--name-status", old, new)
        parts = fields.decode().split("\0")[:-1]
        return dict(zip(parts[1::2], parts[0::2], strict=True))

    def commit(self, tree: str, message: str) -> str:
        return self._line("commit-tree", tree, "-m", message)

    def replace_branch(self, commit: str, expected: str | None) -> None:
        """Push, refusing if the branch is no longer what was compared against."""
        done = self._run(
            "push",
            "--quiet",
            f"--force-with-lease={self.ref}:{expected or ''}",
            self.remote,
            f"{commit}:{self.ref}",
        )
        if done.returncode:
            reason = done.stderr.decode(errors="replace").strip()
            raise ExportError(f"The push failed, so the site is unchanged: {reason}")
