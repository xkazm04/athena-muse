"""A failed setup command or check keeps the end of what it printed, and a failed check is run once more
on the commit the run started from, to say whether the agent broke it."""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import pytest

from athena.contracts import AgentRun, RunCheck
from athena.runs import output
from athena.runs.store import RunTable
from runs_kit import CHECK, Kit, git, goal, kit

__all__ = ["kit"]


def script(kit: Kit, tmp_path: Path, name: str, source: str) -> str:
    """A command that runs `source` as a program of its own."""
    path = tmp_path / f"{name}.py"
    path.write_text(source, encoding="utf-8")
    return f'"{sys.executable}" "{path}"'


def one_check(kit: Kit, command: str) -> tuple[AgentRun, RunCheck]:
    kit.road["checks"] = [command]
    run = kit.run()
    return run, run["checks"][0]


def set_param(kit: Kit, key: str, value: float) -> None:
    kit.daemon.usage.params.set(key, value)


def code(run: AgentRun) -> str:
    return run["reason_code"]["code"]


def minutes(kit: Kit, monkeypatch: pytest.MonkeyPatch, value: float) -> None:
    number = kit.daemon.usage.params.number
    monkeypatch.setattr(
        kit.daemon.usage.params, "number", lambda k: value if k == "run_max_minutes" else number(k)
    )


def test_a_failed_check_keeps_both_streams_and_a_passing_one_keeps_nothing(kit: Kit, tmp_path: Path) -> None:
    fails = script(
        kit,
        tmp_path,
        "both",
        "import sys\nprint('out line', flush=True)\nsys.stderr.write('err line\\n')\nraise SystemExit(1)\n",
    )
    kit.road["checks"] = [f'"{sys.executable}" -c "print(12345)"', fails]
    passed, failed = kit.run()["checks"]
    assert passed == {"command": kit.road["checks"][0], "ok": True}
    assert failed["tail"].splitlines() == ["out line", "err line"]


def test_a_failed_setup_command_keeps_its_end(kit: Kit, tmp_path: Path) -> None:
    kit.road["setup"] = [script(kit, tmp_path, "setup", "raise SystemExit('no such package: left-pad')\n")]
    run = kit.run()
    assert code(run) == "runs.setup_failed"
    assert run["setup"][0]["tail"].endswith("no such package: left-pad")
    assert kit.fakes.seen() == []


def test_only_the_last_lines_are_kept_as_many_as_set(kit: Kit, tmp_path: Path) -> None:
    set_param(kit, "run_tail_lines", 5)
    many = script(kit, tmp_path, "many", "for n in range(500): print('line', n)\nraise SystemExit(1)\n")
    _, check = one_check(kit, many)
    assert check["tail"].splitlines() == [f"line {n}" for n in range(495, 500)]


def test_a_long_line_is_cut_at_the_hard_cap(kit: Kit, tmp_path: Path) -> None:
    wide = script(kit, tmp_path, "wide", "print('a.' * 200_000 + 'END')\nraise SystemExit(1)\n")
    _, check = one_check(kit, wide)
    assert check["tail"].endswith("END") and len(check["tail"]) == output.TAIL_CHARS


def test_colour_codes_and_bytes_that_are_not_utf8(kit: Kit, tmp_path: Path) -> None:
    odd = script(
        kit,
        tmp_path,
        "odd",
        "import sys\nsys.stdout.buffer.write(b'\\x1b[31;1mred\\x1b[0m \\xff\\xfe bytes\\r\\n'\n"
        "  b'10%\\r100%\\r\\n\\x1b]0;title\\x07safe\\xe2\\x80\\xaegnp\\x00\\x08\\r\\n')\n"
        "raise SystemExit(1)\n",
    )
    _, check = one_check(kit, odd)
    assert check["tail"].splitlines() == ["red \ufffd\ufffd bytes", "100%", "safegnp"]


def test_what_looks_like_a_key_is_held_back(kit: Kit, tmp_path: Path) -> None:
    leaks = script(kit, tmp_path, "leak", "print('API_KEY=abcdef123456')\nraise SystemExit(1)\n")
    _, check = one_check(kit, leaks)
    assert "abcdef123456" not in check["tail"]


ENDLESS = "import sys\nwhile True:\n    sys.stdout.write('x-' * 4000)\n    sys.stderr.write('y\\n' * 4000)\n"


def test_a_program_that_prints_without_end_is_ended_at_the_time_limit(
    kit: Kit, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    minutes(kit, monkeypatch, 0.1)
    began = time.monotonic()
    run, check = one_check(kit, script(kit, tmp_path, "endless", ENDLESS))
    assert code(run) == "runs.too_long"
    assert time.monotonic() - began < 40
    assert len(check["tail"]) <= output.TAIL_CHARS and "already" not in check


def test_stop_ends_a_program_that_prints_without_end(kit: Kit, tmp_path: Path) -> None:
    kit.road["checks"] = [script(kit, tmp_path, "endless", ENDLESS)]
    started = kit.daemon.runs.begin(kit.space)
    while not kit.fakes.seen():  # the agent has had its turn, so the check is next
        time.sleep(0.05)
    time.sleep(1.5)
    began = time.monotonic()
    stopped = kit.daemon.runs.stop(started["id"])
    assert stopped["status"] == "stopped"
    assert time.monotonic() - began < 15


# --- the second look ----------------------------------------------------------------------------------

#: Fails wherever the README still says too little: on the commit the run starts from, and again after an
#: agent that did not mend it.
NEEDS_MORE = "assert len(open('README.md').read().split()) > 50, 'README says too little'\n"
#: Passes on the commit the run starts from, fails once the agent has written to the README.
STAYS_SHORT = "assert len(open('README.md').read().split()) < 3, 'README grew'\n"


def looks(kit: Kit) -> list[Path]:
    return list((kit.data / "spaces" / kit.space / "work").glob("*.base"))


def test_a_check_that_already_failed_says_so(kit: Kit, tmp_path: Path) -> None:
    run, check = one_check(kit, script(kit, tmp_path, "more", NEEDS_MORE))
    assert check["already"] is True and run["status"] == "failed"
    assert run["reason_code"] == {"code": "runs.check_failed_before", "values": {"command": check["command"]}}
    assert looks(kit) == []
    assert git(kit.repo, "worktree", "list").count("\n") == 0
    assert git(kit.repo, "status", "--porcelain") == ""
    assert git(kit.repo, "show", f"{run['branch']}:README.md").startswith("# Tiny\nA tiny")


#: Fails from the start for one reason, and once the README is longer for one more.
ONE_MORE = (
    "import sys\n"
    "red = ['old'] + (['new'] if len(open('README.md').read().split()) > 3 else [])\n"
    "[print(f'FAILED tests/{name}.py::it - no') for name in red]\n"
    "sys.exit(1)\n"
)


def test_what_is_new_in_a_check_that_already_failed_is_the_agents(kit: Kit, tmp_path: Path) -> None:
    run, check = one_check(kit, script(kit, tmp_path, "one_more", ONE_MORE))
    assert check["already"] is False and check["anew"] == ["tests/new.py::it"]
    assert code(run) == "runs.check_failed"


def test_a_check_the_agent_broke_says_it_passed_before(kit: Kit, tmp_path: Path) -> None:
    run, check = one_check(kit, script(kit, tmp_path, "short", STAYS_SHORT))
    assert check["already"] is False
    assert code(run) == "runs.check_failed"


def test_the_reason_names_the_check_the_agent_broke(kit: Kit, tmp_path: Path) -> None:
    kit.road["checks"] = [
        script(kit, tmp_path, "more", NEEDS_MORE),
        script(kit, tmp_path, "short", STAYS_SHORT),
    ]
    run = kit.run()
    assert [c["already"] for c in run["checks"]] == [True, False]
    assert run["reason_code"] == {"code": "runs.check_failed", "values": {"command": kit.road["checks"][1]}}


def test_the_second_look_uses_the_same_setup(kit: Kit, tmp_path: Path) -> None:
    kit.road["setup"] = [script(kit, tmp_path, "install", "open('dep.txt', 'w').write('here')\n")]
    needs = script(kit, tmp_path, "needs", "open('dep.txt').read()\n" + STAYS_SHORT)
    _, check = one_check(kit, needs)
    assert check["already"] is False


def test_nothing_is_said_when_setup_fails_there(kit: Kit, tmp_path: Path) -> None:
    once = tmp_path / "once"
    kit.road["setup"] = [
        script(
            kit,
            tmp_path,
            "once",
            f"import os\nassert not os.path.exists({str(once)!r})\nopen({str(once)!r}, 'w')\n",
        )
    ]
    run, check = one_check(kit, script(kit, tmp_path, "more", NEEDS_MORE))
    assert "already" not in check and code(run) == "runs.check_failed"
    assert len(run["setup"]) == 1  # the report is of the run's own setup
    assert looks(kit) == []


def test_nothing_is_said_when_no_time_is_left(
    kit: Kit, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # the check fails after most of the run's time, and would take as long again
    minutes(kit, monkeypatch, 0.4)
    slow = script(kit, tmp_path, "slow", "import time\ntime.sleep(13)\n" + NEEDS_MORE)
    run, check = one_check(kit, slow)
    assert "already" not in check and code(run) == "runs.check_failed"
    assert looks(kit) == []


def test_every_check_passing_looks_no_second_time(kit: Kit, tmp_path: Path) -> None:
    count = tmp_path / "count"
    kit.road["checks"] = [script(kit, tmp_path, "count", f"open({str(count)!r}, 'a').write('x')\n")]
    assert kit.run()["status"] == "review"
    assert count.read_text() == "x"


#: Fails; the second time it is run it also says so and waits.
def waits_in_the_second_look(kit: Kit, tmp_path: Path) -> tuple[str, Path]:
    first, there = tmp_path / "first", tmp_path / "there"
    source = (
        "import os, time\n"
        f"if os.path.exists({str(first)!r}):\n    open({str(there)!r}, 'w')\n    time.sleep(600)\n"
        f"open({str(first)!r}, 'w')\nraise SystemExit('broken')\n"
    )
    return script(kit, tmp_path, "waits", source), there


def held_in_the_second_look(kit: Kit, tmp_path: Path) -> tuple[str, str]:
    command, there = waits_in_the_second_look(kit, tmp_path)
    kit.road["checks"] = [command]
    run_id = kit.daemon.runs.begin(kit.space)["id"]
    until = time.monotonic() + 30
    while not there.exists():
        assert time.monotonic() < until, "the second look did not start"
        time.sleep(0.05)
    return run_id, command


def test_a_stop_in_the_second_look_leaves_the_run_failed(kit: Kit, tmp_path: Path) -> None:
    run_id, _ = held_in_the_second_look(kit, tmp_path)
    run = kit.daemon.runs.stop(run_id)
    assert (run["status"], code(run)) == ("failed", "runs.check_failed")
    assert "already" not in run["checks"][0]
    assert kit.work.status(kit.space) == "failed"
    assert looks(kit) == []


def test_a_daemon_that_died_in_the_second_look_is_cleared_up(kit: Kit, tmp_path: Path) -> None:
    run_id, _ = held_in_the_second_look(kit, tmp_path)
    table = RunTable(kit.daemon.store)
    kept = table.get(run_id)
    assert kept is not None and kept.status == "running"
    [base] = looks(kit)
    # what a killed daemon leaves: the row as it was, and both copies
    kit.daemon.runs.shutdown()
    table.save(kept)
    kit.work.set_goal_status(kit.daemon, kit.space, "g1", "running")
    base.mkdir()
    (base / "left.txt").write_text("x")
    kit.reopen()
    ended = kit.daemon.runs.view(kit.space)["runs"][0]
    assert (ended["status"], code(ended)) == ("failed", "runs.check_failed")
    assert kit.work.status(kit.space) == "failed"
    assert looks(kit) == []
    assert git(kit.repo, "worktree", "list").count("\n") == 0


def test_the_tail_goes_into_no_prompt(kit: Kit, tmp_path: Path) -> None:
    fails = script(kit, tmp_path, "mark", "print('MARK-' + 'TAIL')\nraise SystemExit(1)\n")
    _, check = one_check(kit, fails)
    assert "MARK-TAIL" in check["tail"]
    kit.road["goals"] = [goal("g2", "Again")]
    kit.road["checks"] = [CHECK]
    kit.run()
    assert "MARK-TAIL" not in json.dumps([seen.get("brief", "") for seen in kit.fakes.seen()])
    said: Any = kit.daemon.store.query("SELECT * FROM ledger")
    assert "MARK-TAIL" not in json.dumps([dict(r) for r in said])
