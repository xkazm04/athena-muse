"""What she did on her own (`athena.portfolio.alone`, GET /alone): each source by its own columns, only what
was hers, nothing told that no column says, and pages that together hold everything once."""

from __future__ import annotations

import json
from datetime import UTC, timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.codes import english
from athena.contracts import AloneItem, AloneList
from athena.errors import ApiError
from athena.memory import Source
from athena.portfolio import alone
from athena.report import compute
from athena.routines.context import RunContext
from athena.store import Store
from memory_kit import T0
from routines_kit import host, kind, project, watch_of
from shape_kit import conforms
from store_kit import selects

HERS = Source(by="athena")


def _at(minutes: float) -> str:
    """`minutes` after the tests' first moment."""
    return clock.iso(T0 + timedelta(minutes=minutes))


def _all(daemon: Daemon) -> list[AloneItem]:
    found = alone.done(daemon)
    conforms(found, AloneList)
    assert not found["more"]
    return found["items"]


def _one(daemon: Daemon) -> AloneItem:
    (item,) = _all(daemon)
    return item


def _space(daemon: Daemon, name: str = "One") -> str:
    return daemon.spaces.create({"name": name})["id"]


def _look(store: Store, routine: str, minutes: float, outcome: str = "ran", **body: Any) -> str:
    """One look of a schedule, as `RoutineStore.write_run` keeps it."""
    (space,) = store.query("SELECT space_id FROM routines WHERE id = ?", (routine,))
    run_id, at = clock.mint("run_"), _at(minutes)
    run = {"id": run_id, "routine_id": routine, "started": at, "ended": at, "outcome": outcome}
    store.run(
        "INSERT INTO routine_runs(id, space_id, routine_id, started, ended, outcome, body)"
        " VALUES (?,?,?,?,?,?,?)",
        (run_id, space["space_id"], routine, at, at, outcome, json.dumps({**run, "kept": 0, **body})),
    )
    return run_id


def _schedule(store: Store, space_id: str, name: str = "Fares", of: str = "fetch") -> str:
    routine_id = clock.mint("rtn_")
    store.run(
        "INSERT INTO routines(id, space_id, kind, name, cadence_s, ceiling_usd, state, created)"
        " VALUES (?,?,?,?,3600,0.25,'on',?)",
        (routine_id, space_id, of, name, _at(0)),
    )
    return routine_id


def _run(store: Store, space_id: str, status: str, night: str | None = "2026-12-01", **body: Any) -> str:
    run_id = clock.mint("agrun_")
    told = {"goal": "g", "title": "The contact form", "ended": _at(30), **body}
    store.run(
        "INSERT INTO agent_runs(id, space_id, status, started, night, body, place) VALUES (?,?,?,?,?,?,'{}')",
        (run_id, space_id, status, _at(0), night, json.dumps(told)),
    )
    return run_id


def _receipt(daemon: Daemon, space_id: str, actor: str = "athena", **more: Any) -> str:
    told = {"action": "gmail.send_mail", "target": "", "summary": "Gmail: send mail", "outcome": "ok", **more}
    return daemon.receipts.write(space_id=space_id, actor=actor, **told)["id"]


def test_what_the_daemon_worded_travels_with_its_code(daemon: Daemon) -> None:
    """One item of each kind; words that are not the daemon's (a receipt's own summary) have none."""
    space_id = _space(daemon)
    _run(daemon.store, space_id, "review")
    _look(daemon.store, _schedule(daemon.store, space_id), 1)
    daemon.memory.write_fact(space_id, "Petr eats no fish.", source=HERS)
    _receipt(daemon, space_id, target="lenka@a.example")
    bare = _receipt(daemon, space_id)
    items = {i["id"]: i for i in _all(daemon)}
    assert "what_code" not in items.pop(bare)
    assert {i["kind"]: i["what_code"]["code"] for i in items.values()} == {
        "run": "alone.run.review",
        "schedule": "alone.look.nothing",
        "memory": "alone.memory.kept",
        "action": "alone.act.to",
    }
    for item in items.values():
        assert english(item["what_code"]) == item["what"]


# --- the night's work -------------------------------------------------------------------------------


def test_a_run_the_night_began_is_hers_and_one_the_person_began_is_not(daemon: Daemon) -> None:
    space_id = _space(daemon)
    _run(daemon.store, space_id, "done", night=None)
    hers = _run(daemon.store, space_id, "review")
    item = _one(daemon)
    assert (item["id"], item["kind"], item["outcome"]) == (hers, "run", "waiting")
    assert (item["why"], item["at"], item["space_id"]) == ("The contact form", _at(30), space_id)
    assert "undo" not in item


@pytest.mark.parametrize(
    ("status", "body", "outcome", "words"),
    [
        ("running", {"ended": None}, "unknown", "Is working on it"),
        ("done", {}, "ok", "Built a piece, and you put it in"),
        ("stopped", {"reason_code": {"code": "runs.declined", "values": {}}}, "nothing", "you left it out"),
        (
            "failed",
            {"reason_code": {"code": "runs.nothing_changed", "values": {}}},
            "nothing",
            "changed nothing",
        ),
        ("stopped", {"reason": "You stopped it."}, "nothing", "Stopped before it was done. You stopped it."),
        (
            "failed",
            {"reason_code": {"code": "runs.check_failed", "values": {"command": "npm test"}}},
            "failed",
            "A check did not pass: npm test",
        ),
        ("failed", {}, "failed", "Did not get it done"),
    ],
)
def test_what_a_run_came_to(
    daemon: Daemon, status: str, body: dict[str, Any], outcome: str, words: str
) -> None:
    _run(daemon.store, _space(daemon), status, **body)
    item = _one(daemon)
    assert item["outcome"] == outcome and words in item["what"]
    assert item["at"] == (_at(0) if status == "running" else _at(30))


# --- the schedules' looks ---------------------------------------------------------------------------


def test_looks_that_found_nothing_are_one_item_until_one_finds_something(daemon: Daemon) -> None:
    fares = _schedule(daemon.store, _space(daemon))
    other = _schedule(daemon.store, _space(daemon, "Two"), "The weather")
    for n in range(4):
        _look(daemon.store, fares, 10 * n)
        _look(daemon.store, other, 10 * n + 5)  # another schedule between them parts nothing
    _look(daemon.store, fares, 60, new=2, newest="Prague to Tokyo")
    _look(daemon.store, fares, 70)
    told = [(i["at"], i["why"], i["outcome"], i["what"]) for i in _all(daemon)]
    assert told == [
        (_at(70), "Fares", "nothing", "Looked, and there was nothing new"),
        (_at(60), "Fares", "ok", "New or changed: Prague to Tokyo, and one more"),
        (_at(35), "The weather", "nothing", "Looked 4 times in a row, nothing new"),
        (_at(30), "Fares", "nothing", "Looked 4 times in a row, nothing new"),
    ]


def test_an_item_of_many_looks_is_the_same_whatever_page_it_is_on(daemon: Daemon) -> None:
    fares = _schedule(daemon.store, _space(daemon))
    for n in range(6):
        _look(daemon.store, fares, n)
    assert [i["at"] for i in _all(daemon)] == [_at(5)]
    assert alone.done(daemon, _at(5)) == {"items": [], "more": False}  # the rest of them is no item
    assert alone.done(daemon, _at(3)) == {"items": [], "more": False}


@pytest.mark.parametrize(
    ("outcome", "body", "came", "words"),
    [
        ("ran", {"start": True, "found": 9, "kept": 9}, "ok", "9 things were there already"),
        (
            "ran",
            {"kept": 3},
            "ok",
            "Found 3 things that are new or changed",
        ),  # a kind that does not count apart
        ("ran", {"cards": 2}, "ok", "Put 2 things before you to sign"),
        ("ran", {"changed": 1, "newest": "The bank, 5 %"}, "ok", "New or changed: The bank, 5 %"),
        ("failed", {"unread": True}, "failed", "The page could not be read"),
        ("failed", {"moved": "https://a.example"}, "failed", "moved to another address"),
        ("partial", {}, "failed", "Stopped part way"),
        ("skipped", {"reason": "signed_out"}, "failed", "asked to sign in again"),
        ("skipped", {"reason": "budget_reached"}, "waiting", "the monthly budget was reached"),
    ],
)
def test_what_a_look_came_to(
    daemon: Daemon, outcome: str, body: dict[str, Any], came: str, words: str
) -> None:
    _look(daemon.store, _schedule(daemon.store, _space(daemon)), 1, outcome, **body)
    item = _one(daemon)
    assert item["outcome"] == came and words in item["what"], item


def test_a_page_that_could_not_be_read_again_and_again_is_one_item(daemon: Daemon) -> None:
    fares = _schedule(daemon.store, _space(daemon))
    for n in range(3):
        _look(daemon.store, fares, n, "failed", unread=True)
    _look(daemon.store, fares, 3, "failed")
    assert [i["what"] for i in _all(daemon)] == [
        "Looked, and it did not work",
        "The page could not be read (3 times in a row)",
    ]


def test_a_look_that_never_began_is_none_and_parts_none(daemon: Daemon) -> None:
    fares = _schedule(daemon.store, _space(daemon))
    _look(daemon.store, fares, 1)
    for n, reason in enumerate(("running", "live_turn", "paused", "plan_low", "nothing_to_do")):
        _look(daemon.store, fares, 2 + n, "skipped", reason=reason)
    _look(daemon.store, fares, 9)
    assert _one(daemon)["what"] == "Looked 2 times in a row, nothing new"


def test_a_look_the_person_asked_for_is_not_hers(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    def look(ctx: RunContext) -> None:
        ctx.found = 1

    kind(monkeypatch, look)
    routine_id = watch_of(daemon, project(daemon, ["creator", "track"]))
    desk = host(daemon)
    asked = desk.run_now(routine_id)
    assert "asked" not in asked and _all(daemon) == []
    daemon.store.run("DELETE FROM routine_runs")
    ran = [run for run in desk.tick() if run["routine_id"] == routine_id]
    assert [i["id"] for i in _all(daemon) if i["kind"] == "schedule"] == [run["id"] for run in ran] != []


def test_her_twins_looks_and_letters_are_not_hers(daemon: Daemon) -> None:
    space_id = _space(daemon)
    _look(daemon.store, _schedule(daemon.store, space_id, of="twin"), 1, found=2)
    _receipt(daemon, space_id, "twin")
    assert _all(daemon) == []


# --- her memory -------------------------------------------------------------------------------------


def test_only_a_fact_she_kept_by_herself_is_told(daemon: Daemon) -> None:
    space_id = _space(daemon)
    hers = daemon.memory.write_fact(space_id, "Petr eats no fish.", source=HERS)
    daemon.memory.add(space_id, "The person's own words")
    daemon.memory.write_fact(space_id, "Signed", source=Source(by="athena", card_id="card_1"))
    daemon.memory.write_fact(space_id, "An agent's", source=Source(by="agent"))
    daemon.memory.write_fact("", "From the other computer", source=Source(by="device", device="Laptop"))
    daemon.memory.append_episode(space_id, "An exchange")
    item = _one(daemon)
    assert (item["id"], item["kind"], item["what"]) == (hers["id"], "memory", "Kept: Petr eats no fish.")
    assert item.get("undo") == {"space_id": space_id, "mem_id": hers["id"]} and "why" not in item


def test_a_fact_kept_outside_any_project_is_told_and_taken_back(daemon: Daemon, client: TestClient) -> None:
    daemon.memory.write_fact("", "You read long things in the evening.", source=HERS, personal=True)
    item = _one(daemon)
    assert "space_id" not in item
    undo = item["undo"]
    done = client.post(f"/spaces/{undo['space_id']}/memory/{undo['mem_id']}/undo", json={})
    assert done.json()["undone"] is True and _all(daemon) == []


def test_undo_stands_only_where_it_works(daemon: Daemon, client: TestClient) -> None:
    """Each item is taken back by the route the page would call: with `undo` it leaves the memory as it was
    before her act, and where she did less than it would take away, it is not offered."""
    space_id = _space(daemon)
    memory = daemon.memory

    def facts() -> set[str]:
        rows = daemon.store.query("SELECT text FROM memory WHERE space_id = ?", (space_id,))
        return {r["text"] for r in rows}

    old = memory.write_fact(space_id, "Two rents", source=Source(by="person"))
    memory.supersede(space_id, old["id"], "Three rents", source=HERS)
    item = _one(daemon)
    assert item["what"] == "Kept: Three rents (until then: Two rents)"
    undo = item["undo"]
    done = client.post(f"/spaces/{undo['space_id']}/memory/{undo['mem_id']}/undo", json={})
    assert done.json()["undone"] is True and facts() == {"Two rents"} and _all(daemon) == []

    stood = memory.write_fact(space_id, "A lift", source=HERS)
    memory.supersede(space_id, old["id"], "A lift", source=HERS)  # the old one gives way to one that stood
    assert facts() == {"A lift"}
    told = {i["id"]: i for i in _all(daemon)}
    assert set(told) == {stood["id"], f"{old['id']}:ended"}
    assert told[f"{old['id']}:ended"]["what"] == "Let go of what was no longer so: Two rents"
    assert not any("undo" in i for i in told.values())  # it would take "A lift" away, kept before that


def test_a_fact_the_person_worded_anew_is_said_so_and_has_no_undo(daemon: Daemon) -> None:
    space_id = _space(daemon)
    row = daemon.memory.write_fact(space_id, "Petr eats no fish.", source=HERS)
    daemon.memory.edit(space_id, row["id"], "Petr eats no meat.")
    daemon.store.run("UPDATE memory SET edited = ? WHERE id = ?", (_at(9), row["id"]))
    item = _one(daemon)
    assert "in your own words since: Petr eats no meat." in item["what"] and "undo" not in item
    with pytest.raises(ApiError):
        daemon.memory.take_back(space_id, row["id"])


def test_what_the_person_forgot_is_told_no_more_nor_what_led_to_it(daemon: Daemon) -> None:
    space_id = _space(daemon)
    first = daemon.memory.write_fact(space_id, "Two rents", source=HERS)
    now = daemon.memory.supersede(space_id, first["id"], "Three rents", source=HERS).row
    assert {i["id"] for i in _all(daemon)} == {first["id"], now["id"]}
    daemon.memory.delete(space_id, now["id"])
    assert _all(daemon) == []


def test_what_gave_way_by_the_persons_signature_is_not_her_doing(daemon: Daemon) -> None:
    space_id = _space(daemon)
    daemon.memory.add(space_id, "A lift")
    old = daemon.memory.add(space_id, "The second floor")
    daemon.gate.file(space_id, "remember", {"text": "A lift", "replaces": old["id"]}, "Keep it?")
    signed = Source(by="athena", card_id="card_1")
    daemon.memory.supersede(space_id, old["id"], "A lift", source=signed)
    assert _all(daemon) == []


# --- what she read and sent -------------------------------------------------------------------------


def test_her_receipts_and_her_schedules_are_told_and_nobody_elses(daemon: Daemon) -> None:
    space_id = _space(daemon)
    hers = {_receipt(daemon, space_id), _receipt(daemon, space_id, "routine")}
    for actor in ("person", "twin", "agent:Claude Code"):
        _receipt(daemon, space_id, actor)
    assert {i["id"] for i in _all(daemon)} == hers


@pytest.mark.parametrize(
    ("more", "words"),
    [
        (
            {"action": "page_read", "target": "https://a.example/x?y=1", "summary": "Read Deposits"},
            'Read "Deposits" on a.example',
        ),
        (
            {
                "action": "page_read",
                "target": "https://a.example/x",
                "summary": "Not read",
                "outcome": "failed",
            },
            "Could not read a page on a.example",
        ),
        ({"target": "lenka@a.example"}, "Gmail: send mail, to lenka@a.example"),
        ({"outcome": "failed", "reason": "No room."}, "Gmail: send mail. It did not go: No room."),
        ({"outcome": "unknown"}, "Gmail: send mail. Whether it went is not known"),
    ],
)
def test_what_a_receipt_says(daemon: Daemon, more: dict[str, Any], words: str) -> None:
    _receipt(daemon, "", **more)
    item = _one(daemon)
    assert (item["what"], item["outcome"]) == (words, more.get("outcome", "ok"))
    assert "space_id" not in item and "why" not in item


def test_what_went_after_all_is_told_once(daemon: Daemon) -> None:
    _receipt(daemon, "", key="k", outcome="unknown")
    went = _receipt(daemon, "", key="k")
    assert _one(daemon)["id"] == went


# --- the pages --------------------------------------------------------------------------------------


def _lived(daemon: Daemon) -> set[str]:
    """Something of every kind, most of it in shared seconds."""
    space_id = _space(daemon)
    fares = _schedule(daemon.store, space_id)
    ids = {_look(daemon.store, fares, n // 3, new=1) for n in range(12)}
    ids |= {_run(daemon.store, space_id, "done", ended=_at(n)) for n in range(4)}
    for n in range(8):
        row = daemon.memory.write_fact(space_id, f"Fact {n}", source=HERS)
        daemon.store.run("UPDATE memory SET created = ? WHERE id = ?", (_at(n // 2), row["id"]))
        receipt = _receipt(daemon, space_id)
        daemon.store.run("UPDATE receipts SET at = ? WHERE id = ?", (_at(n // 4), receipt))
        ids |= {row["id"], receipt}
    return ids


@pytest.mark.parametrize("limit", [1, 2, 3, 7, 100])
def test_the_pages_hold_everything_once_the_newest_first(
    daemon: Daemon, client: TestClient, limit: int
) -> None:
    ids, seen, before = _lived(daemon), [], None
    for _ in range(len(ids) + 1):
        query = {"limit": str(limit), **({"before": before} if before else {})}
        page = client.get("/alone", params=query).json()
        seen += page["items"]
        if not page["more"]:
            break
        before = page["items"][-1]["at"]
    assert len(seen) == len(ids) and {i["id"] for i in seen} == ids
    assert [i["at"] for i in seen] == sorted((i["at"] for i in seen), reverse=True)


def test_a_day_holds_what_its_page_tells_of(
    monkeypatch: pytest.MonkeyPatch, daemon: Daemon, client: TestClient
) -> None:
    monkeypatch.setattr(compute, "ZONE", UTC)
    fares = _schedule(daemon.store, _space(daemon))
    evening = 9 * 60  # the page is written at nine, and the first moment is noon
    began = evening - 24 * 60
    at = [began - 1, began, began, 0, evening - 1, evening]
    ids = [_look(daemon.store, fares, minutes, new=1) for minutes in at]

    def on(**query: str) -> tuple[set[str], bool]:
        page = client.get("/alone", params=query).json()
        return {i["id"] for i in page["items"]}, page["more"]

    assert on(day="2026-12-01") == (set(ids[1:5]), False)
    assert on(day="2026-12-02") == ({ids[5]}, False) and on(day="2026-12-03") == (set(), False)
    # read page by page, and no page of it runs into the day before
    assert on(day="2026-12-01", limit="1") == ({ids[4]}, True)
    assert on(day="2026-12-01", limit="1", before=_at(evening - 1)) == ({ids[3]}, True)
    assert on(day="2026-12-01", limit="1", before=_at(0)) == ({ids[1], ids[2]}, False)
    assert on(day="2026-12-01", before=_at(evening + 60)) == (set(ids[1:5]), False)
    for day in ("yesterday", "2026-13-01", ""):
        assert client.get("/alone", params={"day": day}).status_code == 400, day


def test_a_time_that_is_none_is_refused_and_one_of_another_zone_is_read(
    daemon: Daemon, client: TestClient
) -> None:
    assert client.get("/alone", params={"before": "yesterday"}).status_code == 400
    _look(daemon.store, _schedule(daemon.store, _space(daemon)), 0, new=1)  # 12:00 UTC
    for before, listed in (("2026-12-01T13:00:00+01:00", 0), ("2026-12-01T13:00:01+01:00", 1)):
        assert len(client.get("/alone", params={"before": before}).json()["items"]) == listed, before


def test_an_erased_project_takes_what_she_did_in_it_along(daemon: Daemon) -> None:
    _lived(daemon)
    (space,) = [s for s in daemon.spaces.list() if s["id"]]
    daemon.spaces.erase(space["id"])
    assert _all(daemon) == []


def test_a_row_that_cannot_be_read_takes_nothing_else_down(daemon: Daemon) -> None:
    ids, store = _lived(daemon), daemon.store
    (space,) = [s for s in daemon.spaces.list() if s["id"]]
    store.run("UPDATE agent_runs SET body = 'no json' WHERE id = ?", (_run(store, space["id"], "done"),))
    store.run(
        "UPDATE routine_runs SET body = '{' WHERE id = ?", (_look(store, _schedule(store, space["id"]), 1),)
    )
    assert {i["id"] for i in _all(daemon)} == ids


def test_rows_that_cannot_be_read_end_no_page_early(daemon: Daemon) -> None:
    space_id = _space(daemon)
    for n in range(4):
        run_id = _run(daemon.store, space_id, "done", ended=_at(n))
        if n > 1:
            daemon.store.run(
                "UPDATE agent_runs SET body = 'no json', started = ? WHERE id = ?", (_at(n), run_id)
            )
    page = alone.done(daemon, limit=1)
    assert ([i["at"] for i in page["items"]], page["more"]) == ([_at(1)], True)


def test_the_reads_do_not_grow_with_what_there_is(daemon: Daemon) -> None:
    def reads() -> int:
        with selects(daemon.store.db) as seen:
            alone.done(daemon)
        return len(seen)

    empty = reads()
    for _ in range(5):
        _lived(daemon)
    assert reads() == empty <= 6


def test_the_goal_and_the_schedule_a_thing_was_done_for_are_known(daemon: Daemon) -> None:
    space_id = _space(daemon)
    fares = _schedule(daemon.store, space_id)
    _look(daemon.store, fares, 1, new=1)
    _run(daemon.store, space_id, "done", goal="goal_7", ended=_at(2))
    _receipt(daemon, space_id)
    assert sorted(one.of for one in alone.between(daemon, "", "9999")) == sorted(["", "goal_7", fares])


def test_between_two_moments(daemon: Daemon) -> None:
    fares = _schedule(daemon.store, _space(daemon))
    for n in range(4):
        _look(daemon.store, fares, n, new=1)
    assert [one.at for one in alone.between(daemon, _at(1), _at(3))] == [_at(2), _at(1)]
