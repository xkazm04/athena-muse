"""A goal whose run waits for the signature stays tied to its merge: the roadmap will not move it, no
second run starts on it, and a card resolved late leaves alone what has moved on since."""

from __future__ import annotations

from typing import Any

import pytest
from tests.runs_kit import Kit, goal, kit, real_roadmap

from athena.clock import mint
from athena.contracts import AgentRun
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.runs.store import Run, RunTable

__all__ = ["kit"]


def waiting(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> AgentRun:
    real_roadmap(kit, monkeypatch)
    run = kit.run()
    assert run["status"] == "review"
    return run


def goals(kit: Kit) -> list[dict[str, Any]]:
    return [dict(g) for g in openwork.roadmap(kit.daemon, kit.space)["goals"]]


def status(kit: Kit) -> str:
    return next(g["status"] for g in goals(kit) if g["id"] == "g1")


def moved(kit: Kit, to: str) -> list[dict[str, Any]]:
    return [{**g, "status": to} if g["id"] == "g1" else g for g in goals(kit)]


@pytest.mark.parametrize("to", ["done", "queued", "dropped", "proposed"])
def test_a_goal_waiting_for_the_signature_is_not_moved(
    kit: Kit, monkeypatch: pytest.MonkeyPatch, to: str
) -> None:
    waiting(kit, monkeypatch)
    with pytest.raises(ApiError) as refused:
        openwork.change(kit.daemon, kit.space, {"goals": moved(kit, to)})
    assert refused.value.code == {"code": "openwork.roadmap.review", "values": {}}
    assert status(kit) == "review"


def test_a_goal_waiting_for_the_signature_is_not_removed_and_the_rest_still_changes(
    kit: Kit, monkeypatch: pytest.MonkeyPatch
) -> None:
    waiting(kit, monkeypatch)
    with pytest.raises(ApiError) as refused:
        openwork.change(kit.daemon, kit.space, {"goals": []})
    assert refused.value.code == {"code": "openwork.roadmap.review", "values": {}}
    other = {"id": "", "priority": "p1", "title": "More", "done_when": "it says more", "status": "queued"}
    openwork.change(kit.daemon, kit.space, {"goals": [*goals(kit), other]})
    assert len(goals(kit)) == 2


@pytest.mark.parametrize("verdict", ["approve", "decline"])
def test_signing_or_declining_is_the_way_and_then_the_goal_moves(
    kit: Kit, monkeypatch: pytest.MonkeyPatch, verdict: str
) -> None:
    run = waiting(kit, monkeypatch)
    kit.daemon.gate.resolve(run["card"], verdict)  # type: ignore[arg-type]
    assert status(kit) == ("done" if verdict == "approve" else "proposed")
    openwork.change(kit.daemon, kit.space, {"goals": moved(kit, "dropped")})
    assert status(kit) == "dropped"


def test_a_goal_in_review_with_no_run_left_can_be_moved(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    waiting(kit, monkeypatch)
    kit.daemon.store.run("DELETE FROM agent_runs")
    openwork.change(kit.daemon, kit.space, {"goals": moved(kit, "done")})
    assert status(kit) == "done"


def test_no_second_run_of_a_goal_whose_run_waits(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    waiting(kit, monkeypatch)
    # an installation from before this was refused: queued again while its first run still waits
    openwork.set_goal_status(kit.daemon, kit.space, "g1", "queued")
    for named in ("g1", None):
        with pytest.raises(ApiError) as refused:
            kit.daemon.runs.begin(kit.space, named)
        assert refused.value.code == {"code": "runs.goal_waiting", "values": {}}
    assert len(kit.daemon.runs.view(kit.space)["runs"]) == 1


def test_run_now_without_a_name_takes_the_next_goal(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    kit.road["goals"] = [goal("g1", "First"), goal("g2", "Second")]
    waiting(kit, monkeypatch)
    openwork.set_goal_status(kit.daemon, kit.space, "g1", "queued")
    started = kit.daemon.runs.begin(kit.space)
    assert started["goal"] == "g2"
    kit.ended(started["id"])


def second(kit: Kit, state: str) -> None:
    """A later run of the same goal, as an installation from before the refusal may hold."""
    first = RunTable(kit.daemon.store).of_space(kit.space)[0]
    later: Any = state
    RunTable(kit.daemon.store).insert(
        Run(mint("agrun_"), kit.space, later, "2031-01-01T00:00:00Z", None, {**first.body}, {**first.place})
    )


@pytest.mark.parametrize("verdict", ["approve", "decline"])
@pytest.mark.parametrize(("held", "stands"), [("running", "running"), ("review", "review")])
def test_a_card_resolved_late_leaves_a_goal_another_run_holds(
    kit: Kit, monkeypatch: pytest.MonkeyPatch, verdict: str, held: str, stands: str
) -> None:
    run = waiting(kit, monkeypatch)
    second(kit, held)
    openwork.set_goal_status(kit.daemon, kit.space, "g1", stands)  # type: ignore[arg-type]
    kit.daemon.gate.resolve(run["card"], verdict)  # type: ignore[arg-type]
    assert status(kit) == stands


@pytest.mark.parametrize("verdict", ["approve", "decline"])
@pytest.mark.parametrize("since", ["done", "queued", "dropped"])
def test_a_card_resolved_late_leaves_a_goal_the_person_moved(
    kit: Kit, monkeypatch: pytest.MonkeyPatch, verdict: str, since: str
) -> None:
    run = waiting(kit, monkeypatch)
    openwork.set_goal_status(kit.daemon, kit.space, "g1", since)  # type: ignore[arg-type]
    kit.daemon.gate.resolve(run["card"], verdict)  # type: ignore[arg-type]
    assert status(kit) == since


def test_a_merge_set_aside_lets_the_goal_go(kit: Kit, monkeypatch: pytest.MonkeyPatch) -> None:
    # the run's commit is gone: the card can be neither signed nor declined, so the goal must not stay tied
    run = waiting(kit, monkeypatch)
    row = RunTable(kit.daemon.store).get(run["id"])
    assert row is not None
    row.place["head"] = "0" * 40
    RunTable(kit.daemon.store).save(row)
    assert kit.daemon.gate.resolve(run["card"], "approve")["state"] == "superseded"
    ended = kit.daemon.runs.view(kit.space)["runs"][0]
    assert (ended["status"], ended["reason_code"]["code"]) == ("stopped", "runs.merge_gone")
    assert status(kit) == "proposed"
