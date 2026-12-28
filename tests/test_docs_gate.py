"""The docs gate (scripts/check.mjs) in a small repository of its own: what it must refuse, it refuses."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

GATE = Path(__file__).resolve().parents[1] / "scripts" / "check.mjs"
# Put together here, so that this file does not hold the paths it plants.
U, H = "Users", "home"
MACHINE_PATHS = [
    f"C:\\{U}\\someone\\notes",
    f"C:\\\\{U}\\\\someone\\\\notes",  # as JSON and source code write it
    f"d:/{U}/someone/notes",
    f"/c/{U}/someone/notes",
    f"/{U}/someone/notes",
    f"file:///{U}/some.one/notes",
    f"/{H}/someone/notes",
]


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True, capture_output=True)
    (tmp_path / ".gitignore").write_text("local/\n", encoding="utf-8")
    (tmp_path / "README.md").write_text("# A page\n", encoding="utf-8")
    return tmp_path


def gate(repo: Path) -> tuple[int, str]:
    done = subprocess.run(["node", str(GATE)], cwd=repo, capture_output=True, text=True, encoding="utf-8")
    return done.returncode, done.stdout + done.stderr


@pytest.mark.parametrize("path", MACHINE_PATHS)
@pytest.mark.parametrize("name", ["page.md", "src/config.json", "tool.py"])
def test_a_machine_path_in_any_text_file_fails_the_gate(repo: Path, name: str, path: str) -> None:
    file = repo / name
    file.parent.mkdir(exist_ok=True)
    file.write_text(f"first line\nsee {path} for it\n", encoding="utf-8")
    code, said = gate(repo)
    assert code == 1
    assert f"{name}:2: machine-absolute path" in said


def test_an_address_that_only_looks_like_one_passes(repo: Path) -> None:
    (repo / "client.py").write_text(
        'A = "https://api.example.com/v1/users/me"\nB = f"{root}/home/page"\nC = "src/home/view.tsx"\n',
        encoding="utf-8",
    )
    assert gate(repo) == (0, "1 markdown files and 3 text files checked\ndocs gate green\n")


def test_what_git_ignores_is_not_read(repo: Path) -> None:
    (repo / "local").mkdir()
    (repo / "local" / "notes.md").write_text(f"{MACHINE_PATHS[0]} [gone](nowhere.md)\n", encoding="utf-8")
    assert gate(repo)[0] == 0


def test_a_broken_link_fails_the_gate(repo: Path) -> None:
    (repo / "page.md").write_text("[there](README.md) and [gone](nowhere.md)\n", encoding="utf-8")
    code, said = gate(repo)
    assert code == 1
    assert "page.md: broken link nowhere.md" in said
    assert "README.md" not in said


def test_another_working_copy_inside_this_one_is_not_read(repo: Path) -> None:
    inner = repo / ".claude" / "worktrees" / "other"
    subprocess.run(["git", "init", "-q", str(inner)], check=True, capture_output=True)
    (inner / "page.md").write_text(f"{MACHINE_PATHS[0]} [gone](nowhere.md)\n", encoding="utf-8")
    who = ["-c", "user.name=t", "-c", "user.email=t@example.com"]
    subprocess.run(["git", "-C", str(inner), "add", "page.md"], check=True, capture_output=True)
    subprocess.run(["git", "-C", str(inner), *who, "commit", "-qm", "x"], check=True, capture_output=True)
    assert gate(repo) == (0, "1 markdown files and 2 text files checked\ndocs gate green\n")


def test_a_file_that_is_not_text_is_left_alone(repo: Path) -> None:
    (repo / "shot.bin").write_bytes(b"\x00\x01" + MACHINE_PATHS[4].encode())
    assert gate(repo)[0] == 0
