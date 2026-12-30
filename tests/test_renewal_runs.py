"""Runs across a renewal: stopped with what they did, and gone on with once, by day too (ADR 0212)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from runs_kit import Kit, alive, branches, goal, kit, until

__all__ = ["kit"]

HALF = {"README.md": "# Tiny\nHalf of it.\n"}


def code(run: Any) -> str:
    return str(run.get("reason_code", {}).get("code", ""))


def runs(kit: Kit) -> list[Any]:
    return list(kit.daemon.runs.view(kit.space)["runs"])


def stopped(kit: Kit, pids: Path, **over: Any) -> Any:
    """A run that has done half its work when she starts again as a newer one."""
    kit.fakes.set("claude_code", files=HALF, hang=str(pids), **over)
    started = kit.daemon.runs.begin(kit.space, "g1")
    until(lambda: pids.exists() and pids.read_text(encoding="utf-8").endswith("]"))
    kit.daemon.runs.renew()
    assert not any(alive(p) for p in json.loads(pids.read_text(encoding="utf-8")))
    [run] = runs(kit)
    assert run["id"] == started["id"]
    return run


def healthy(kit: Kit) -> None:
    kit.fakes.set("claude_code", fixture="runs_claude.jsonl", files={"MORE.md": "the other half\n"})


def test_the_run_goes_on_from_what_was_done_once_and_by_day(kit: Kit, tmp_path: Path) -> None:
    kit.road["goals"] = [goal("g1", "Describe the project", status="proposed")]
    run = stopped(kit, tmp_path / "pids")
    assert (run["status"], code(run)) == ("stopped", "runs.renewed") and run["branch"] in branches(kit)
    assert kit.road["goals"][0]["status"] == "queued" and kit.road["goals"][0]["continues"] == run["id"]
    kit.reopen()
    healthy(kit)
    assert kit.daemon.runs.go_on() is None
    newest = kit.ended(runs(kit)[0]["id"])
    assert newest["status"] == "review" and newest["continues"] == run["id"]
    assert newest["changed"]["files"] == 2 and "night" not in newest
    kit.road["goals"][0]["status"] = "queued"
    assert kit.daemon.runs.go_on() is None and len(runs(kit)) == 2


def test_a_run_of_the_night_that_is_cut_off_uses_none_of_its_number(kit: Kit, tmp_path: Path) -> None:
    run = stopped(kit, tmp_path / "pids")
    found = kit.daemon.runs._table().get(run["id"])
    assert found is not None and found.slept


def test_a_refusal_says_why_and_the_goal_stays_queued(kit: Kit, tmp_path: Path) -> None:
    stopped(kit, tmp_path / "pids")
    kit.reopen()
    healthy(kit)
    kit.daemon.settings.set_local_only(True)
    why = kit.daemon.runs.go_on()
    assert why is not None and why.code["code"] == "renewal.run_waits"
    assert why.code["values"]["why"] == {"code": "runs.local_only", "values": {}}
    assert kit.road["goals"][0]["status"] == "queued" and len(runs(kit)) == 1
    kit.daemon.settings.set_local_only(False)
    assert kit.daemon.runs.go_on() is None and len(runs(kit)) == 1, "once: then it waits for its night"


def test_what_the_person_decided_since_stands(kit: Kit, tmp_path: Path) -> None:
    stopped(kit, tmp_path / "pids")
    kit.reopen()
    kit.road["goals"][0]["status"] = "proposed"
    assert kit.daemon.runs.go_on() is None and len(runs(kit)) == 1


def test_a_run_the_renewal_did_not_live_to_write_down_goes_on_too(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = kit.run()
    kit.daemon.store.run("UPDATE agent_runs SET status = 'running' WHERE id = ?", (run["id"],))
    kit.road["goals"][0]["status"] = "running"
    from athena.renewal.order import Desk

    desk = Desk(kit.data.resolve())
    desk.at.mkdir(exist_ok=True)
    order = {"id": "r", "from": "a", "to": "b", "step": "starting", "at": run["started"]}
    desk.file("order.json").write_text(json.dumps(order), encoding="utf-8")
    kit.reopen()
    assert kit.daemon.renewal.holds() and code(runs(kit)[0]) == "runs.renewed"
    assert kit.road["goals"][0]["status"] == "queued"
