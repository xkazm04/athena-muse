"""A run the computer slept in the middle of (ADR 0103): sleep is no time worked, what it broke is no
failure, and the goal goes on from what was done."""

from __future__ import annotations

import asyncio
import contextlib
import sys
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from athena import clock
from athena.runs.git import Git, GitError
from runs_kit import Kit, branches, goal, kit

__all__ = ["kit"]

WORK = {"README.md": "# Tiny\nHalf of it.\n"}


def at(hour: int) -> datetime:
    return datetime(2030, 1, 3, hour, 30).astimezone()


@pytest.fixture
def naps(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> str:
    """A file: with each letter a program adds to it, the computer has slept three hours more."""
    file, real = tmp_path / "naps", clock.now
    file.write_text("", encoding="utf-8")
    monkeypatch.setattr(
        clock, "now", lambda: real() + timedelta(hours=3 * len(file.read_text(encoding="utf-8")))
    )
    return str(file)


def broken_off(kit: Kit, naps: str, **more: Any) -> None:
    """The agent does half the work, the computer sleeps, and the agent ends with an error."""
    kit.fakes.set(
        "claude_code", fixture="runs_claude_failed.jsonl", exit=1, add={naps: "z"}, **{"files": WORK, **more}
    )


def code(run: Any) -> str:
    return str(run["reason_code"]["code"])


def first(kit: Kit) -> Any:
    return kit.road["goals"][0]


def test_what_the_sleep_broke_waits_in_the_queue_with_its_work(kit: Kit, naps: str) -> None:
    kit.road["goals"] = [goal("g1", "Describe the project", status="proposed")]
    broken_off(kit, naps)
    run = kit.run("g1")
    assert run["status"] == "stopped" and code(run) == "runs.slept" and "card" not in run
    assert run["branch"] in branches(kit)
    assert first(kit)["status"] == "queued" and first(kit)["continues"] == run["id"]

    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"MORE.md": "the other half\n"})
    after = kit.run()
    assert after["status"] == "review" and after["continues"] == run["id"]
    assert after["changed"]["files"] == 2


def test_with_nothing_done_the_goal_only_waits_again(kit: Kit, naps: str) -> None:
    broken_off(kit, naps, files={})
    run = kit.run()
    assert code(run) == "runs.slept" and run["branch"] not in branches(kit)
    assert first(kit)["status"] == "queued" and "continues" not in first(kit)


def test_an_agent_that_goes_on_after_the_sleep_is_taken_at_its_word(kit: Kit, naps: str) -> None:
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files=WORK, add={naps: "z"})
    assert kit.run()["status"] == "review"


def short_runs(kit: Kit, monkeypatch: pytest.MonkeyPatch, seconds: float) -> None:
    number = kit.daemon.usage.params.number
    monkeypatch.setattr(
        kit.daemon.usage.params,
        "number",
        lambda key: seconds / 60 if key == "run_max_minutes" else number(key),
    )


def counted_from(monkeypatch: pytest.MonkeyPatch, there: Callable[[], bool]) -> None:
    """The time a run may take counts from when `there` is true, once the program that will hang does: what
    comes before it (git, the agent's own start, a busy computer) takes none."""
    real, at_first, since = clock.awake_s, clock.awake_s(), list[float]()

    def awake_s() -> float:
        if not since and there():
            since.append(real())
        return at_first + (real() - since[0] if since else 0.0)

    monkeypatch.setattr(clock, "awake_s", awake_s)


def test_an_agent_never_heard_of_again_after_the_sleep_is_not_said_to_be_slow(
    kit: Kit, naps: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    short_runs(kit, monkeypatch, 1)
    counted_from(monkeypatch, lambda: bool(Path(naps).read_text(encoding="utf-8")))
    kit.fakes.set("claude_code", files=WORK, add={naps: "z"}, hang=str(tmp_path / "pids"))
    run = kit.run()
    assert code(run) == "runs.slept" and first(kit)["continues"] == run["id"]


def test_the_time_a_run_may_take_stands_still_with_the_clock_of_time_awake(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    short_runs(kit, monkeypatch, 1)
    monkeypatch.setattr(clock, "awake_s", lambda: 100.0)
    kit.road["setup"] = [f'"{sys.executable}" -c "import time; time.sleep(3)"']
    assert kit.run()["status"] == "review"


def test_a_check_that_failed_across_the_sleep_is_asked_once_more(kit: Kit, naps: str, tmp_path: Path) -> None:
    script = tmp_path / "check.py"
    script.write_text(
        "import sys\nfrom pathlib import Path\n"
        f"naps = Path({naps!r})\nslept = naps.read_text()\n"
        "naps.write_text(slept + 'z')\nsys.exit(0 if slept else 1)\n",
        encoding="utf-8",
    )
    kit.road["checks"] = [f'"{sys.executable}" "{script}"']
    run = kit.run()
    assert run["status"] == "review" and [c["ok"] for c in run["checks"]] == [True]


@pytest.mark.parametrize(("part", "slept"), [("checks", True), ("setup", True), ("checks", False)])
def test_a_command_that_never_answers_after_the_sleep_ends_the_run_and_not_its_goal(
    kit: Kit, naps: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, part: str, slept: bool
) -> None:
    short_runs(kit, monkeypatch, 1)
    script, waits = tmp_path / "waits.py", tmp_path / "waits"
    counted_from(monkeypatch, waits.exists)
    nap = f"Path({naps!r}).write_text('z')\n" if slept else ""
    script.write_text(
        f"import time\nfrom pathlib import Path\n{nap}Path({str(waits)!r}).touch()\ntime.sleep(60)\n",
        encoding="utf-8",
    )
    kit.road.update({part: [f'"{sys.executable}" "{script}"']})  # type: ignore[misc]
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files=WORK)
    run = kit.run()
    if not slept:
        assert run["status"] == "failed" and code(run) == "runs.too_long"
        return
    assert run["status"] == "stopped" and code(run) == "runs.slept"
    assert first(kit)["status"] == "queued"
    # with the agent's work done it is gone on with, and before that there is none
    assert first(kit).get("continues") == (run["id"] if part == "checks" else None)


def test_git_that_the_computer_slept_in_is_not_said_to_be_slow(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    slow, asked = Git(kit.data / "no-hooks", timeout=0.2), ["-c", "alias.nap=!sleep 1", "nap"]
    with pytest.raises(GitError, match="took too long"):
        slow._run(asked, cwd=kit.repo)
    monkeypatch.setattr(clock, "awake_s", lambda: 100.0)  # it stands still while the computer sleeps
    assert slow._run(asked, cwd=kit.repo).returncode == 0


def test_a_night_goes_on_after_the_sleep_and_ends_all_the_same(kit: Kit, naps: str) -> None:
    kit.daemon.usage.params.set("night_max_runs", 1)
    broken_off(kit, naps)
    runs = kit.daemon.runs
    started = [runs.tick(at(23))]
    assert started[0] is not None
    one = kit.ended(started[0]["id"])
    assert code(one) == "runs.slept" and one["night"] == "2030-01-03"
    again = runs.tick(at(23))  # the sleep took nothing from what the night may do
    assert again is not None and again["continues"] == one["id"]
    kit.ended(again["id"])
    assert runs.tick(at(23)) is None and runs.over("2030-01-03")  # but it does not go round for ever
    assert first(kit)["status"] == "queued" and first(kit)["continues"] == again["id"]


def test_a_goal_she_picked_herself_goes_on_too(kit: Kit, naps: str) -> None:
    kit.road["goals"] = [goal("g1", "Describe the project", status="proposed")]
    kit.road["autonomy"] = "picks"
    broken_off(kit, naps)
    one = kit.daemon.runs.tick(at(23))
    assert one is not None
    kit.ended(one["id"])
    again = kit.daemon.runs.tick(at(23))
    assert again is not None and again["continues"] == one["id"]
    kit.ended(again["id"])


def test_the_same_end_without_a_sleep_is_a_failure(kit: Kit) -> None:
    kit.fakes.set("claude_code", fixture="runs_claude_failed.jsonl", exit=1, files=WORK)
    run = kit.run()
    assert run["status"] == "failed" and code(run) == "runs.agent_failed"
    assert first(kit)["status"] == "failed"


def test_a_computer_that_has_just_woken_gets_a_minute_first(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The night host looks in every round but the one the computer slept in."""
    runs, looked = kit.daemon.runs, []
    rounds, slept = iter(range(1, 5)), {2: 3 * 3600.0}
    now = [0]

    async def tick(_seconds: float) -> None:
        now[0] = next(rounds)
        if now[0] == 4:
            raise asyncio.CancelledError  # three rounds are enough

    monkeypatch.setattr("athena.runs.service.asyncio.sleep", tick)
    monkeypatch.setattr(clock, "asleep_since", lambda _then: slept.get(now[0], 0.0))
    monkeypatch.setattr(runs, "tick", lambda: looked.append(("night", now[0])))
    monkeypatch.setattr(runs, "_look_awake", lambda: looked.append(("awake", now[0])))
    with contextlib.suppress(asyncio.CancelledError):
        asyncio.run(runs.watch())
    assert looked == [("night", 1), ("awake", 1), ("night", 3), ("awake", 3)]
