"""A project whose person agreed to its own tests and to no command by name (ADR 0105): what its files name
is what a run must pass, only commands of a fixed few are ever run for it, no run passes by taking its tests
away (in any project), and the first merged run's commands become the project's checks."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

import pytest

from athena.contracts import AgentRun
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.openwork.facts import TEST_COMMANDS, is_test, own_tests
from athena.runs import output
from athena.runs.agents import ClaudeCode, check_rules
from athena.runs.brief import brief
from runs_kit import CHECK, Kit, git, goal, kit, real_roadmap

__all__ = ["kit"]

PYTHON = "python" if sys.platform == "win32" else "python3"
UNITTEST = f"{PYTHON} -m unittest"
PASSES = "import unittest\n\n\nclass T(unittest.TestCase):\n    def test_it(self):\n        pass\n"
FAILS = PASSES.replace("pass\n", "self.fail('not yet')\n")
SCRIPT = json.dumps({"scripts": {"test": "node --test"}})
#: A check that goes through whatever is there, and says what it ran as a test program does.
COUNTS = "python -c \"import glob; n = len(glob.glob('*_test.py')); print(n, 'passed')\""
NONE = "python -c \"print('0 passed')\""  # one that finds nothing to run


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


@pytest.mark.parametrize(
    ("path", "tests"),
    [
        ("test_app.py", True),
        ("app.test.mjs", True),
        ("src/app_test.go", True),
        ("src/AppTest.java", True),
        ("App.Tests/Prices.cs", True),
        ("__tests__/list.tsx", True),
        ("tests/helper.js", True),  # what the tests need goes with them
        ("tests/data.json", False),
        ("docs/test.md", False),
        ("src/latest.js", False),
        ("contest.py", False),
    ],
)
def test_a_test_file_is_known_by_its_name_in_any_language(path: str, tests: bool) -> None:
    assert is_test(path) is tests


@pytest.mark.parametrize(
    ("printed", "ran"),
    [  # as the programs print it; Go's, Jest's, Mocha's and Deno's as their documentation has it
        ("\u2714 adds (1.7ms)\n\u2139 tests 1\n\u2139 pass 1\n\u2139 fail 0\n", True),
        ("\n> test\n> node --test\n\n\u2139 tests 0\n\u2139 pass 0\n\u2139 fail 0\n", False),
        ("\ufe63 adds # SKIP\n\u2139 tests 1\n\u2139 pass 0\n\u2139 skipped 1\n", False),
        ("# tests 3\n# pass 3\n# fail 0\n", True),
        (".  [100%]\r\n1 passed in 0.00s\r\n", True),
        ("s  [100%]\r\n1 skipped in 0.00s\r\n", False),
        ("=== 2 passed, 1 skipped in 0.10s ===\n", True),
        (".\r\n-----\r\nRan 1 test in 0.000s\r\n\r\nOK\r\n", True),
        ("\r\n-----\r\nRan 0 tests in 0.000s\r\n\r\nOK\r\n", False),
        ("s\n-----\nRan 1 test in 0.000s\n\nOK (skipped=1)\n", False),
        ("s.\n-----\nRan 2 tests in 0.000s\n\nOK (skipped=1)\n", True),
        ("running 0 tests\n\ntest result: ok. 0 passed; 0 failed; 0 ignored\n", False),
        ("test result: ok. 1 passed; 0 failed\n\ntest result: ok. 0 passed; 0 failed\n", True),
        ("\x1b[2m      Tests \x1b[22m \x1b[1m\x1b[32m36 passed\x1b[39m\x1b[22m\x1b[90m (36)\x1b[39m\n", True),
        ("No test files found, exiting with code 0\n", False),
        ("ok  \texample.com/x\t0.004s\n?   \texample.com/x/y\t[no test files]\n", True),
        ("?   \texample.com/x\t[no test files]\n", False),
        ("ok  \texample.com/x\t0.004s [no tests to run]\n", False),
        ("Tests:       2 skipped, 3 passed, 5 total\nTime:        0.4 s\n", True),
        ("No tests found, exiting with code 0\n", False),
        ("  3 passing (12ms)\n", True),
        ("  0 passing (1ms)\n", False),
        ("ok | 3 passed | 0 failed (5ms)\n", True),
        ("All matched files use the right style\n", None),  # it says neither
        ("", None),
    ],
)
def test_a_test_command_says_itself_whether_a_test_ran(printed: str, ran: bool | None) -> None:
    assert output.ran_tests(printed.encode()) is ran


def test_what_is_cut_off_is_not_read_as_no_test() -> None:
    long = "x" * output.RAW_BYTES
    assert output.ran_tests(f"{long}\n0 passed\n".encode()[-output.RAW_BYTES :]) is None
    assert output.ran_tests(f"{long}\n3 passed\n".encode()[-output.RAW_BYTES :]) is True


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
    assert run["checks"] == [{"command": UNITTEST, "ok": True, "tests": True}]
    seen = kit.fakes.seen()[0]
    assert "Its own tests are what checks this project." in seen["brief"]
    assert "No package is installed in this copy" in seen["brief"]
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


@pytest.mark.parametrize("own", [True, False])
def test_a_run_that_deletes_its_tests_fails_when_no_test_is_left_to_run(kit: Kit, own: bool) -> None:
    """Node's runner goes through with nothing to run; so do others an agreed command may start."""
    kit.road.update(own_tests=own, checks=[] if own else [COUNTS], goals=[goal("g1", "a"), goal("g2", "b")])
    held = {"package.json": SCRIPT, "app.test.js": "// app\n", "app_test.py": "# app\n"}
    put(kit.repo, held)
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "tests")

    writes(kit, {"app.py": "x = 2\n"}, git=[["rm", "-q", "app.test.js", "app_test.py"]])
    run = kit.run("g1")
    assert [(c["ok"], c["tests"]) for c in run["checks"]] == [(True, False)]
    assert run["status"] == "failed" and reason(run) == "runs.tests_gone"
    assert run["tests_gone"] == ["app.test.js", "app_test.py"] and run["kept"] is True

    # the next try is told why, and passes with a test of its own in their place
    kit.road["goals"][0].update(status="queued", continues=run["id"])
    writes(kit, {"new.test.js": "// another\n", "new_test.py": "# another\n"})
    after = kit.run("g1")
    assert "It ended because it had deleted tests" in kit.fakes.seen()[1]["brief"]
    assert "app.test.js" not in kit.fakes.seen()[1]["brief"]  # a name out of the repository is no instruction
    assert after["status"] == "review", after.get("reason")
    assert after["checks"][0]["tests"] is True
    card = kit.daemon.gate.get(after["card"])
    assert card["args"]["tests_gone"] == after["tests_gone"] == ["app.test.js", "app_test.py"]


def test_a_test_renamed_is_not_gone_unless_its_new_name_is_no_tests(kit: Kit) -> None:
    kit.road.update(checks=[COUNTS, NONE])
    tests = {f"{name}_test.py": f"# {name}\n" * 5 for name in ("a", "b", "c d é")}
    put(kit.repo, tests | {"notes.md": "n\n"})
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "tests")
    moves = [["mv", "a_test.py", "new_test.py"], ["mv", "b_test.py", "b.txt"], ["rm", "-q", "c d é_test.py"]]
    writes(kit, {}, git=[*moves, ["rm", "-q", "notes.md"]])
    run = kit.run()
    assert run["status"] == "review", run.get("reason")  # one of them ran
    assert run["tests_gone"] == ["b_test.py", "c d é_test.py"]
    assert run["changed"] == {"files": 4, "added": 0, "removed": 6}


def test_deleted_tests_are_counted_again_when_the_work_under_a_run_is_declined(kit: Kit) -> None:
    goals = [goal(g, f"Piece {g}") for g in ("g1", "g2", "g3")]
    kit.road.update(checks=[COUNTS], goals=goals)
    put(kit.repo, {"old_test.py": "# old\n"})
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "tests")

    def after_a_no_to_the_first(first: dict[str, str], gone: str) -> AgentRun:
        writes(kit, first)
        under = kit.run()
        writes(kit, {"more.txt": gone}, git=[["rm", "-q", gone]])
        upon = kit.run()
        assert upon["status"] == "review" and upon["tests_gone"] == [gone]
        kit.daemon.gate.resolve(under["card"], "decline")
        return next(r for r in kit.daemon.runs.view(kit.space)["runs"] if r["id"] == upon["id"])

    # it deleted a test of the declined work: now it deletes none
    run = after_a_no_to_the_first({"new_test.py": "# new\n"}, "new_test.py")
    assert "tests_gone" not in run and "tests_gone" not in kit.daemon.gate.get(run["card"])["args"]
    kit.daemon.gate.resolve(run["card"], "decline")

    # the tests that ran in the place of the deleted one were the declined work's: none is left
    for one, status in (("g1", "queued"), ("g2", "queued"), ("g3", "done")):
        kit.work.set_goal_status(kit.daemon, kit.space, one, status)  # type: ignore[arg-type]
    run = after_a_no_to_the_first({"newer_test.py": "# newer\n"}, "old_test.py")
    before = git(kit.repo, "rev-parse", "HEAD")
    with pytest.raises(ApiError) as no:
        kit.daemon.gate.resolve(run["card"], "approve")
    assert no.value.code is not None and no.value.code["code"] == "runs.tests_gone"
    assert git(kit.repo, "rev-parse", "HEAD") == before


def test_a_long_list_of_deleted_tests_says_that_it_goes_on(kit: Kit) -> None:
    put(kit.repo, {f"t{n:02}_test.py": f"# {n}\n" * 3 for n in range(22)})
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "tests")
    writes(kit, {"README.md": "says enough now\n"}, git=[["rm", "-q", "*_test.py"]])
    run = kit.run()
    assert run["status"] == "review"  # what checks this project says nothing of tests, so the card does
    assert run["tests_gone"] == [*(f"t{n:02}_test.py" for n in range(20)), "…"]


def test_the_first_merged_run_names_the_projects_checks(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    new(kit, "g1", "g2", "g3")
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
    assert plan["checks"] == [UNITTEST] and plan["own_tests"] is True

    # the next agent is asked for tests all the same, and knows that nothing is installed
    writes(kit, {"more.py": "y = 1\n"})
    kit.run("g3")
    told = kit.fakes.seen()[2]["brief"]
    assert f"must pass:\n- {UNITTEST}\n" in told and "Cover what you build with tests that they run" in told
    assert "No package is installed in this copy" in told and "node --test" not in told


def test_a_command_that_ran_no_test_or_is_named_no_more_is_not_made_a_check(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    new(kit, "g1", "g2")
    real_roadmap(kit, monkeypatch)
    writes(kit, {"package.json": SCRIPT, "app.js": "1\n"})  # a script for tests, and no test
    bare = kit.run("g1")
    assert bare["checks"] == [{"command": "npm test", "ok": True, "tests": False}]
    kit.daemon.gate.resolve(bare["card"], "approve")
    assert openwork.roadmap(kit.daemon, kit.space)["checks"] == []

    # passed on the work it was built on, which is declined: the branch does not name it
    git(kit.repo, "rm", "-q", "package.json")
    git(kit.repo, "commit", "-q", "-m", "the person's own")
    writes(kit, {"package.json": SCRIPT, "app.test.js": ""})
    under = kit.run("g2")
    openwork.set_goal_status(kit.daemon, kit.space, "g1", "queued")
    writes(kit, {"test_app.py": PASSES})
    upon = kit.run("g1")
    assert [c["command"] for c in upon["checks"]] == ["npm test", UNITTEST]
    kit.daemon.gate.resolve(under["card"], "decline")
    upon = next(r for r in kit.daemon.runs.view(kit.space)["runs"] if r["id"] == upon["id"])
    kit.daemon.gate.resolve(upon["card"], "approve")
    assert openwork.roadmap(kit.daemon, kit.space)["checks"] == [UNITTEST]


def test_a_command_the_run_itself_replaced_is_not_made_a_check(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    new(kit)
    real_roadmap(kit, monkeypatch)
    put(kit.repo, {"app.test.js": ""})
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "a test")
    writes(kit, {"package.json": SCRIPT})
    run = kit.run()
    assert sorted(c["command"] for c in run["checks"] if c["ok"]) == ["node --test", "npm test"]
    kit.daemon.gate.resolve(run["card"], "approve")
    assert openwork.roadmap(kit.daemon, kit.space)["checks"] == ["npm test"]


def test_what_an_earlier_signature_found_says_nothing_of_the_one_that_merged(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    new(kit)
    real_roadmap(kit, monkeypatch)
    alone = PASSES.replace("pass\n", "self.assertFalse(__import__('os').path.exists('mine.txt'))\n")
    writes(kit, {"test_app.py": alone})
    run = kit.run()
    put(kit.repo, {"mine.txt": "the person's own\n"})
    git(kit.repo, "add", "-A")
    git(kit.repo, "commit", "-q", "-m", "the person's own")

    def now() -> AgentRun:
        return kit.daemon.runs.view(kit.space)["runs"][0]

    with pytest.raises(ApiError):
        kit.daemon.gate.resolve(run["card"], "approve")
    assert [c["ok"] for c in now()["merged_checks"]] == [False]
    git(kit.repo, "reset", "-q", "--hard", "HEAD~1")
    kit.daemon.gate.resolve(run["card"], "approve")
    assert now()["status"] == "done" and "merged_checks" not in now()
    assert openwork.roadmap(kit.daemon, kit.space)["checks"] == [UNITTEST]


def test_a_brief_says_that_nothing_is_installed_only_where_no_setup_installs_it() -> None:
    def told(setup: tuple[str, ...]) -> str:
        return brief(goal("g1", "a"), None, ("npm test",), setup, own_tests="named")

    assert "No package is installed" in told(()) and "No package is installed" not in told(("npm ci",))
    assert "Cover what you build with tests that they run" in told(("npm ci",))
    assert "Cover what you build" not in brief(goal("g1", "a"), None, ("npm test",))


def test_a_merge_after_the_branch_moved_is_checked_with_the_own_tests(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    new(kit)
    real_roadmap(kit, monkeypatch)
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
    assert openwork.roadmap(kit.daemon, kit.space)["checks"] == []  # no run could pass it as things stand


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


def test_the_yes_to_the_own_tests_lasts_as_long_as_a_command_that_runs_them(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    new(kit)
    real_roadmap(kit, monkeypatch)

    def change(**body: Any) -> tuple[list[str], bool]:
        plan = openwork.change(kit.daemon, kit.space, body)
        return plan["checks"], plan.get("own_tests", False)

    openwork.name_checks(kit.daemon, kit.space, [UNITTEST])
    assert change(autonomy="written") == ([UNITTEST], True)
    assert change(checks=[UNITTEST, CHECK]) == ([UNITTEST, CHECK], True)
    assert change(checks=[CHECK]) == ([CHECK], False)  # what is left is none of its tests
    assert change(checks=[], own_tests=True) == ([], True)
    assert change(checks=["npm test"]) == (["npm test"], True)  # the person names it themselves
    assert change(checks=[]) == ([], False)  # the last one taken away: none runs, its own tests neither
