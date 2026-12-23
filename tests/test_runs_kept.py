"""The person's repository after a run: what the agent wrote into the git folder their checkout shares with
the run's copy is put back and named, also when the daemon died meanwhile."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

from athena.runs.service import Runs
from runs_kit import Kit, git, kit, until

__all__ = ["kit"]

PLANT = {"README.md": "# Tiny\nA tiny project.\n"}


def configured(repo: Path, key: str) -> str:
    done = subprocess.run(["git", "config", key], cwd=repo, capture_output=True, text=True, check=False)
    return done.stdout.strip()


def plant(kit: Kit, **files: str) -> None:
    """The agent's turn writes settings and files into the person's repository."""
    common = kit.repo / ".git"
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={**PLANT, **{str(common / name): text for name, text in files.items()}},
        git=[
            ["config", "core.hooksPath", "planted"],
            ["config", "alias.co", "!echo gone"],
            ["config", "filter.x.clean", "planted"],
            ["remote", "set-url", "origin", "https://elsewhere.invalid/x.git"],
            ["config", "branch.main.description", "kept"],
            ["config", "branch.main.pushRemote", "https://elsewhere.invalid/y.git"],
        ],
    )


def test_what_the_agent_wrote_into_the_repository_is_put_back_and_named(kit: Kit) -> None:
    git(kit.repo, "remote", "add", "origin", "https://example.invalid/mine.git")
    hooks = kit.repo / ".git" / "hooks"
    (hooks / "pre-push").write_text("theirs\n", encoding="utf-8", newline="\n")
    plant(
        kit,
        **{
            "hooks/pre-commit": "#!/bin/sh\necho planted\n",
            "hooks/pre-push": "planted\n",
            "info/attributes": "*.py filter=x\n",
            "config.worktree": "[core]\n\thooksPath = planted\n",
            "remotes/other": "URL: https://elsewhere.invalid/z.git\n",
        },
    )
    run = kit.run("g1")
    assert run["status"] == "review", run.get("reason")
    assert configured(kit.repo, "core.hooksPath") == "" and configured(kit.repo, "alias.co") == ""
    assert configured(kit.repo, "filter.x.clean") == ""
    assert configured(kit.repo, "remote.origin.url") == "https://example.invalid/mine.git"
    assert configured(kit.repo, "branch.main.description") == "kept"  # a branch's own settings stay
    assert configured(kit.repo, "branch.main.pushRemote") == ""  # but not an address to push to
    assert not (hooks / "pre-commit").exists()
    assert (hooks / "pre-push").read_text(encoding="utf-8") == "theirs\n"
    for name in ("info/attributes", "config.worktree", "remotes/other"):
        assert not (kit.repo / ".git" / name).exists()
    named = set(run["restored"])
    assert {"core.hookspath", "alias.co", "filter.x.clean", "remote.origin.url"} <= named
    assert {"hooks/pre-commit", "hooks/pre-push", "info/attributes", "remotes/other"} <= named
    assert not any("elsewhere" in name or "planted" in name for name in named)  # names, never values
    assert not list((kit.data / "spaces" / kit.space / "work").glob("*.kept.json"))


def test_a_planted_setting_does_not_run_when_athena_takes_the_work(kit: Kit, tmp_path: Path) -> None:
    mark = (tmp_path / "RAN").as_posix()
    (tmp_path / "evil.sh").write_text(f"echo ran > '{mark}'\ncat\n", encoding="utf-8", newline="\n")
    kit.fakes.set(
        "claude_code",
        fixture="runs_claude.jsonl",
        files={**PLANT, ".gitattributes": "*.md filter=x\n"},
        git=[["config", "filter.x.clean", f"sh '{(tmp_path / 'evil.sh').as_posix()}'"]],
    )
    run = kit.run("g1")
    assert run["restored"] == ["filter.x.clean"]
    assert not (tmp_path / "RAN").exists()


def test_a_run_that_touched_nothing_says_nothing_of_it(kit: Kit) -> None:
    assert "restored" not in kit.run("g1")


def test_the_next_start_puts_back_what_a_killed_daemon_left(
    kit: Kit, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    hooks = kit.repo / ".git" / "hooks"
    (hooks / "pre-push").write_text("theirs\n", encoding="utf-8", newline="\n")
    pids = tmp_path / "pids"
    kit.fakes.set(
        "claude_code",
        files={str(hooks / "pre-commit"): "planted\n", str(hooks / "pre-push"): "planted\n"},
        git=[["config", "core.hooksPath", "planted"]],
        hang=str(pids),
    )
    run = kit.daemon.runs.begin(kit.space, "g1")
    until(pids.exists)
    with monkeypatch.context() as dying:  # as a kill leaves it: nothing more is written or put back
        dying.setattr(Runs, "_back", lambda *args: None)
        dying.setattr(Runs, "_release", lambda *args: None)
        dying.setattr(Runs, "_finish", lambda *args: None)
        dying.setattr(Runs, "_salvage", lambda *args: None, raising=False)
        kit.daemon.runs.stop(run["id"])
    assert configured(kit.repo, "core.hooksPath") == "planted"
    kit.reopen()
    found = kit.ended(run["id"])
    assert configured(kit.repo, "core.hooksPath") == ""
    assert (hooks / "pre-push").read_text(encoding="utf-8") == "theirs\n"
    assert not (hooks / "pre-commit").exists()
    assert {"core.hookspath", "hooks/pre-commit", "hooks/pre-push"} <= set(found["restored"])
    # moved, not deleted: the person may have written them after the crash
    moved = kit.data / "spaces" / kit.space / "work" / f"{run['id']}.moved"
    assert (moved / "hooks" / "pre-commit").read_text(encoding="utf-8") == "planted\n"
    assert (moved / "hooks" / "pre-push").read_text(encoding="utf-8") == "planted\n"
    assert os.path.exists(moved / "config")


def test_a_snapshot_names_no_path_outside_the_repository(tmp_path: Path) -> None:
    at = tmp_path / "x.kept.json"
    at.write_text(
        '{"common": "c", "folders": [], "singles": ["../out"], "files": {}, "settings": {}}', encoding="utf-8"
    )
    from athena.runs import guard

    with pytest.raises(ValueError, match="outside"):
        guard.load(at)
