"""A project whose person agreed to its own tests and to no command by name (ADR 0105): what its files name
is what a run must pass, only commands of a fixed few are ever run for it, no run passes by taking its tests
away, and the first merged run's commands become the project's checks."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

import pytest

from athena.contracts import AgentRun
from athena.openwork import store as openwork
from athena.openwork.facts import TEST_COMMANDS, own_tests
from athena.runs.agents import ClaudeCode, check_rules
from runs_kit import CHECK, Kit, git, goal, kit, real_roadmap

__all__ = ["kit"]

PYTHON = "python" if sys.platform == "win32" else "python3"
UNITTEST = f"{PYTHON} -m unittest"
PASSES = "import unittest\n\n\nclass T(unittest.TestCase):\n    def test_it(self):\n        pass\n"
FAILS = PASSES.replace("pass\n", "self.fail('not yet')\n")
SCRIPT = json.dumps({"scripts": {"test": "node --test"}})


def put(root: Path, files: dict[str, str]) -> Path:
    for name, text in files.items():
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text(text, encoding="utf-8")
    return root


# --- what the files name ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("files", "named"),
    [
        ({}, []),
        ({"README.md": "```\nnpm test && del /q C:\\\n```\n"}, []),  # never a line a document says
        ({"package.json": SCRIPT}, ["npm test"]),
        ({"package.json": SCRIPT, "app.test.js": ""}, ["npm test"]),  # the script says how
        ({"package.json": json.dumps({"scripts": {"test": 'echo "Error: no test specified"'}})}, []),
        ({"package.json": '["not", "one"]'}, []),
        ({"package.json": "{ broken"}, []),
        ({"app.test.js": ""}, ["node --test"]),
        ({"test/anything.mjs": ""}, ["node --test"]),
        ({"tests/app.test.js": ""}, ["node --test"]),
        ({"tests/helper.js": ""}, []),
        ({"src/app.test.js": "", "app.js": ""}, []),  # its top only
        ({"test_app.py": ""}, [UNITTEST]),
        ({"tests/test_app.py": ""}, [f"{UNITTEST} discover -s tests"]),
        ({"tests/test_app.py": "", "pyproject.toml": "[tool.pytest]\n"}, [f"{PYTHON} -m pytest -q"]),
        ({"pyproject.toml": "[tool.pytest]\n"}, []),  # none is there yet
        ({"Cargo.toml": "[package]\n"}, ["cargo test"]),
        ({"go.mod": "module x\n"}, ["go test ./..."]),
        ({"Makefile": "build:\n\tcc\ntest:\n\t./t\n"}, ["make test"]),
        ({"package.json": SCRIPT, "tests/test_app.py": ""}, ["npm test", f"{UNITTEST} discover -s tests"]),
    ],
)
def test_the_files_at_the_top_name_the_tests(tmp_path: Path, files: dict[str, str], named: list[str]) -> None:
    assert own_tests(put(tmp_path, files)) == named
    # whatever is named is one an agent may run by itself, and so one the person's yes covers
    assert all(any(c == t or c.startswith(f"{t} ") for t in TEST_COMMANDS) for c in named)


def test_a_test_folder_that_leads_elsewhere_names_nothing(tmp_path: Path) -> None:
    outside, root = put(tmp_path / "outside", {"any.js": "", "test_x.py": ""}), tmp_path / "root"
    root.mkdir()
    if sys.platform == "win32":
        import _winapi

        _winapi.CreateJunction(str(outside), str(root / "test"))
    else:
        os.symlink(outside, root / "test", target_is_directory=True)
    assert own_tests(root) == []


def test_claude_code_may_run_the_fixed_few_and_no_bare_program(tmp_path: Path) -> None:
    allow = ClaudeCode().settings((), own_tests=True)["permissions"]["allow"]
    assert allow == [*ClaudeCode().settings(())["permissions"]["allow"], *check_rules(TEST_COMMANDS)]
    assert "Bash(npm test)" in allow and "Bash(node --test *)" in allow
    assert not {"Bash(npm *)", "Bash(node *)", f"Bash({PYTHON} *)", "Bash(npm install *)"} & set(allow)
    assert all(len(command.split()) > 1 for command in TEST_COMMANDS)  # a program's name alone runs anything


# --- a run ------------------------------------------------------------------------------------------------


def writes(kit: Kit, files: dict[str, str], **spec: Any) -> None:
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files=files, **spec)


def new(kit: Kit, *goals: str) -> None:
    kit.road.update(checks=[], own_tests=True, goals=[goal(g, f"Piece {g}") for g in goals or ("g1",)])


def reason(run: AgentRun) -> str:
    return run["reason_code"]["code"]


def test_the_first_piece_brings_its_tests_and_must_pass_them(kit: Kit) -> None:
    new(kit)
    writes(kit, {"app.py": "x = 1\n", "test_app.py": PASSES})
    run = kit.run()

    assert run["status"] == "review", run.get("reason")
    assert run["checks"] == [{"command": UNITTEST, "ok": True}]
    seen = kit.fakes.seen()[0]
    assert "Its own tests are what checks this project." in seen["brief"]
    assert "must pass:" not in seen["brief"]  # none is there to name yet
    assert f"Bash({UNITTEST} *)" in seen["settings"]["permissions"]["allow"]


def test_a_first_piece_whose_own_test_fails_is_not_said_to_have_failed_before(kit: Kit) -> None:
    new(kit)
    writes(kit, {"test_app.py": FAILS})
    run = kit.run()
    assert run["status"] == "failed" and reason(run) == "runs.check_failed"
    assert [(c["command"], c["ok"], c.get("already")) for c in run["checks"]] == [(UNITTEST, False, False)]
    assert "not yet" in run["checks"][0]["tail"]


def test_a_piece_without_a_test_is_reviewed_and_says_that_none_ran(kit: Kit) -> None:
    new(kit)
    writes(kit, {"index.html": "<p>hello</p>\n"})
    run = kit.run()
    assert run["status"] == "review" and run["checks"] == []


def test_a_run_does_not_pass_by_taking_away_the_tests_it_started_with(kit: Kit) -> None:
    new(kit, "g1", "g2")
    writes(kit, {"app.py": "x = 1\n", "test_app.py": PASSES})
    assert kit.run("g1")["status"] == "review"

    writes(kit, {"app.py": "x = 2\n"}, git=[["rm", "-q", "-f", "test_app.py"]])
    run = kit.run("g2")  # it starts from the first one's work, which nobody has signed
    assert f"must pass:\n- {UNITTEST}\n" in kit.fakes.seen()[1]["brief"]
    assert run["status"] == "failed" and reason(run) == "runs.check_failed"


def test_the_first_merged_run_names_the_projects_checks(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    new(kit, "g1", "g2")
    real_roadmap(kit, monkeypatch)
    assert openwork.roadmap(kit.daemon, kit.space)["own_tests"] is True
    writes(kit, {"index.html": "<p>hello</p>\n"})
    bare = kit.run("g1")
    kit.daemon.gate.resolve(bare["card"], "approve")
    plan = openwork.roadmap(kit.daemon, kit.space)
    assert plan["checks"] == [] and plan["own_tests"] is True  # it brought none: the next one may

    writes(kit, {"test_app.py": PASSES})
    tested = kit.run("g2")
    kit.daemon.gate.resolve(tested["card"], "approve")
    plan = openwork.roadmap(kit.daemon, kit.space)
    assert plan["checks"] == [UNITTEST] and "own_tests" not in plan


def test_a_merge_after_the_branch_moved_is_checked_with_the_own_tests(kit: Kit) -> None:
    new(kit)
    writes(kit, {"app.py": "x = 1\n", "test_app.py": PASSES})
    run = kit.run()
    put(kit.repo, {"test_mine.py": FAILS})
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "the person's own")
    card = kit.daemon.gate.resolve(run["card"], "approve")  # it fails on the branch alone too: said
    after = next(r for r in kit.daemon.runs.view(kit.space)["runs"] if r["id"] == run["id"])
    assert [(c["command"], c["ok"], c["already"]) for c in after["merged_checks"]] == [
        (UNITTEST, False, True)
    ]
    assert card["state"] == "approved" and UNITTEST in card["outcome"]


# --- what the person says of it -----------------------------------------------------------------------------


def test_a_command_by_name_stands_in_for_the_own_tests(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    new(kit)
    real_roadmap(kit, monkeypatch)
    change = openwork.change
    assert "own_tests" not in change(kit.daemon, kit.space, {"own_tests": False})
    writes(kit, {"test_app.py": FAILS})
    assert kit.run()["checks"] == []  # turned off: nothing runs that nobody agreed to
    assert change(kit.daemon, kit.space, {"own_tests": True})["own_tests"] is True
    named = change(kit.daemon, kit.space, {"checks": [CHECK]})
    assert named["checks"] == [CHECK] and "own_tests" not in named
    assert "own_tests" not in change(kit.daemon, kit.space, {"own_tests": True})  # the command holds
    openwork.name_checks(kit.daemon, kit.space, [UNITTEST])
    assert openwork.roadmap(kit.daemon, kit.space)["checks"] == [CHECK]
