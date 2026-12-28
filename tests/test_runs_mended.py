"""A run, its goal and its card are written together, and what a version that wrote them one after the other
could leave is mended at the next start. Each state is written into the rows and the app is opened on it."""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from athena.openwork import store as openwork
from athena.runs.store import Run, RunTable
from runs_orders_kit import RunsWorld, after, world

WAITS = ("start g1", "end g1: well")


@pytest.fixture
def tiny(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[RunsWorld]:
    with world(tmp_path, monkeypatch) as one:
        yield one


def put(tiny: RunsWorld, status: str, **more: Any) -> None:
    """Where the first goal stands, as its row says."""
    body = json.loads(tiny.daemon.store.query("SELECT body FROM open_projects")[0]["body"])
    body["goals"][0].update(status=status, **more)
    tiny.daemon.store.run("UPDATE open_projects SET body = ?", (json.dumps(body),))


def goal(tiny: RunsWorld) -> dict[str, Any]:
    return dict(tiny.road()["goals"][0])


def last(tiny: RunsWorld) -> Run:
    return tiny.runs()[-1]


def ended(tiny: RunsWorld, status: Any, code: str = "", **place: str) -> Run:
    """The first goal's run as it ended, its card gone."""
    run = last(tiny)
    run.status = status
    run.body.pop("card", None)
    if code:
        run.body["reason_code"] = {"code": code, "values": {}}
    run.place.update(place)
    RunTable(tiny.daemon.store).save(run)
    tiny.daemon.store.run("DELETE FROM cards")
    return run


def reopen(tiny: RunsWorld) -> None:
    tiny.daemon.store.close()
    tiny.daemon = tiny._open()
    tiny.warned.clear()  # what was mended is logged


def test_a_goal_whose_run_was_never_written_is_queued(tiny: RunsWorld) -> None:
    put(tiny, "running", continues="agrun_earlier")
    reopen(tiny)
    assert (goal(tiny)["status"], goal(tiny)["continues"]) == ("queued", "agrun_earlier")
    tiny.check()
    tiny.daemon.runs.begin(tiny.space, "g1")  # nothing holds it any more


def test_a_goal_that_says_running_while_its_run_waits_goes_to_review(tiny: RunsWorld) -> None:
    after(tiny, *WAITS)
    put(tiny, "running")
    reopen(tiny)
    tiny.check()
    assert goal(tiny)["status"] == "review"
    after(tiny, "sign g1")
    assert goal(tiny)["status"] == "done"


@pytest.mark.parametrize("stood", ["running", "review"])
@pytest.mark.parametrize(
    ("status", "code", "place", "to"),
    [
        ("done", "", {}, "done"),
        ("failed", "runs.check_failed", {}, "failed"),
        ("failed", "runs.agent_failed", {"blameless": "1", "was": "queued"}, "queued"),
        ("stopped", "runs.stopped", {"was": "queued"}, "proposed"),
        ("stopped", "runs.declined", {"was": "queued"}, "proposed"),
        ("stopped", "runs.merge_gone", {"was": "queued"}, "proposed"),
        ("stopped", "runs.slept", {}, "queued"),
        ("stopped", "runs.stopped_closing", {"was": "queued"}, "queued"),
        ("stopped", "runs.stopped_closed", {"was": "failed"}, "failed"),
    ],
)
def test_a_goal_with_no_run_that_holds_it_goes_where_its_newest_run_says(
    tiny: RunsWorld, stood: str, status: str, code: str, place: dict[str, str], to: str
) -> None:
    after(tiny, *WAITS)
    ended(tiny, status, code, **place)
    put(tiny, stood)
    reopen(tiny)
    assert goal(tiny)["status"] == to


def test_a_goal_that_was_asleep_goes_on_from_what_was_kept(tiny: RunsWorld) -> None:
    after(tiny, *WAITS)
    run = ended(tiny, "stopped", "runs.slept", kept="1")
    put(tiny, "running")
    reopen(tiny)
    assert (goal(tiny)["status"], goal(tiny)["continues"]) == ("queued", run.id)


def test_of_two_cards_for_one_run_its_own_stays(tiny: RunsWorld) -> None:
    after(tiny, *WAITS)
    card = tiny.cards()[0]
    tiny.daemon.gate.file(tiny.space, "run_merge", card["args"], card["label"])
    reopen(tiny)
    tiny.check()
    assert [one["id"] for one in tiny.cards()] == [card["id"]]
    assert [one["state"] for one in tiny.daemon.gate.list()] == ["superseded", "waiting"]


def test_a_card_its_run_does_not_know_is_given_back_to_it(tiny: RunsWorld) -> None:
    after(tiny, *WAITS)
    card, run = tiny.cards()[0], last(tiny)
    del run.body["card"]
    RunTable(tiny.daemon.store).save(run)
    reopen(tiny)
    tiny.check()
    assert [one["id"] for one in tiny.daemon.gate.list()] == [card["id"]]


def test_the_card_of_a_merged_run_is_ended(tiny: RunsWorld) -> None:
    after(tiny, *WAITS, "sign g1")
    card = last(tiny).body["card"]
    tiny.daemon.store.run("UPDATE cards SET state = 'waiting', resolved = NULL, outcome = NULL")
    put(tiny, "review")
    reopen(tiny)
    tiny.check()
    assert (tiny.daemon.gate.get(card)["state"], goal(tiny)["status"]) == ("approved", "done")


@pytest.mark.parametrize("moved", ["proposed", "queued", "done", "failed", "dropped"])
def test_a_goal_the_person_has_moved_is_left_where_it_is(tiny: RunsWorld, moved: str) -> None:
    after(tiny, *WAITS)
    ended(tiny, "stopped", "runs.stopped")
    put(tiny, moved)
    reopen(tiny)
    assert goal(tiny)["status"] == moved


def test_a_goal_in_review_that_never_had_a_run_is_left_where_it_is(tiny: RunsWorld) -> None:
    put(tiny, "review")
    reopen(tiny)
    assert goal(tiny)["status"] == "review"


def test_a_roadmap_that_cannot_be_read_holds_no_other_up(tiny: RunsWorld) -> None:
    put(tiny, "running")
    other = tiny.daemon.spaces.create({"name": "Broken"})["id"]
    tiny.daemon.store.run(
        "INSERT INTO open_projects(space_id, folder, body, created, updated) VALUES (?, '', '{', '', '')",
        (other,),
    )
    reopen(tiny)
    assert goal(tiny)["status"] == "queued"


# --- written together ---------------------------------------------------------------------------------------


def test_a_start_the_store_refuses_leaves_nothing_and_tells_nobody(
    tiny: RunsWorld, monkeypatch: pytest.MonkeyPatch
) -> None:
    told: list[str] = []
    monkeypatch.setattr(openwork, "write_readable", lambda *_: told.append("roadmap.md"))
    tiny.daemon.events.listen(lambda event: told.append(event["type"]))

    def full(table: RunTable, run: Run) -> None:
        raise sqlite3.OperationalError("database or disk is full")

    with monkeypatch.context() as patch:
        patch.setattr(RunTable, "insert", full)
        with pytest.raises(sqlite3.OperationalError):
            tiny.daemon.runs.begin(tiny.space, "g1")
    assert (goal(tiny)["status"], tiny.runs(), told) == ("proposed", [], [])
    assert not tiny.git.copies and list(tiny.git.refs) == ["main"]


def test_a_window_that_reads_when_it_hears_of_a_card_finds_it_on_its_run(tiny: RunsWorld) -> None:
    after(tiny, "start g1")
    seen: list[Any] = []
    readers: list[threading.Thread] = []

    def hears(event: Any) -> None:
        if event["type"] == "card_filed":
            card = event["card"]["id"]
            readers.append(threading.Thread(target=lambda: seen.append((card, last(tiny).body.get("card")))))
            readers[-1].start()

    tiny.daemon.events.listen(hears)
    tiny.work("well")
    for reader in readers:
        reader.join(10)
    assert len(seen) == 1 and seen[0][0] == seen[0][1]
