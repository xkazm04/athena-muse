"""What grows with use is read by what is asked, not by all there ever was (ADR 0123): each read here is
counted, or looked at in SQLite's own plan, so a store with years in it costs what a new one does."""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.clock import iso, mint, now_iso
from athena.contracts import LEDGER_CALLED_STEPS, RecordKind
from athena.memory import Look
from athena.needs import lifecycle
from athena.portfolio import store as readings
from athena.standing import since
from athena.store import Store
from athena.usage.params import Params
from routines_kit import host, project

WATCH: list[RecordKind] = ["creator", "track"]


@contextmanager
def said(daemon: Daemon) -> Iterator[list[str]]:
    """Every statement the store runs inside the block, its parameters written out."""
    seen: list[str] = []
    daemon.store.db.set_trace_callback(seen.append)
    try:
        yield seen
    finally:
        daemon.store.db.set_trace_callback(None)


def plan(daemon: Daemon, sql: str) -> str:
    return " | ".join(str(r["detail"]) for r in daemon.store.query("EXPLAIN QUERY PLAN " + sql))


# --- the project list -------------------------------------------------------------------------------


def test_the_list_reads_what_is_over_through_no_table(daemon: Daemon) -> None:
    daemon.spaces.create({"name": "One"})
    with said(daemon) as seen:
        since.new_finds(daemon)
        daemon.records.open_everywhere(("request",), "2027-01-01")
        daemon.spaces.stamp_used(daemon.spaces.list())
    plans = [plan(daemon, sql) for sql in seen]
    for index in ("routine_runs_news", "records_open", "turns_last", "lab_rounds_worked"):
        assert any(index in p for p in plans), (index, plans)


def test_the_list_with_her_readings_takes_as_many_reads_for_500_projects_as_for_one(
    client: TestClient, daemon: Daemon
) -> None:
    def add(names: range) -> None:
        with daemon.store.tx():
            for n in names:
                space_id = daemon.spaces.create({"name": f"P{n}", "brief": "One."})["id"]
                readings.put_reading(daemon.store, space_id, f"Kind {n % 8}", "It stands.", [])

    def reads(path: str) -> int:
        client.get(path)  # what is read once in a process is read
        with said(daemon) as seen:
            assert client.get(path).status_code == 200
        return len(seen)

    add(range(1))
    few = [reads("/spaces"), reads("/categories")]
    add(range(1, 500))
    assert [reads("/spaces"), reads("/categories")] == few
    assert all("reading" in s for s in client.get("/spaces").json()["spaces"])


def test_a_body_that_is_no_json_stops_neither_a_write_nor_the_opening(tmp_path: Path) -> None:
    path = tmp_path / "athena.db"
    store = Store(path)
    row = (mint("rec_"), "spc_a", "request", "k", 1, "not json", "person", now_iso())
    store.run(
        "INSERT INTO records(id, space_id, kind, key, rev, body, by, created) VALUES (?,?,?,?,?,?,?,?)", row
    )
    for index in ("records_open", "routine_runs_news"):
        store.run(f"DROP INDEX {index}")
    store.close()
    again = Store(path)  # the indexes are made again over the row
    assert again.query("SELECT body FROM records")[0]["body"] == "not json"
    again.close()


# --- decided cards ----------------------------------------------------------------------------------


def test_decided_cards_are_the_last_ones_and_one_projects_when_asked(
    client: TestClient, daemon: Daemon
) -> None:
    one = daemon.spaces.create({"name": "One"})["id"]
    other = daemon.spaces.create({"name": "Other"})["id"]
    filed = [
        daemon.gate.file(one if n % 2 else other, "add_app", {"origin": f"https://{n}.example"}, "Add")["id"]
        for n in range(6)
    ]
    for card_id in filed[1:]:
        assert client.post(f"/decisions/{card_id}", json={"verdict": "decline"}).status_code == 200
    daemon.store.db.executemany(  # decided in another order than filed
        "UPDATE cards SET resolved = ? WHERE id = ?",
        [(f"2027-01-01T10:00:0{9 - n}Z", card_id) for n, card_id in enumerate(filed) if n],
    )

    def cards(**query: str) -> list[str]:
        return [c["id"] for c in client.get("/cards", params=query).json()["cards"]]

    assert cards(state="resolved") == filed[1:]
    assert cards(state="resolved", limit="2") == filed[1:3]
    assert cards(state="resolved", space_id=one) == [filed[1], filed[3], filed[5]]
    assert cards(state="waiting") == [filed[0]] == cards(state="waiting", space_id=other)
    assert cards(state="waiting", space_id=one) == []
    assert client.get("/cards", params={"state": "resolved", "limit": "0"}).status_code == 400


def test_cards_are_read_through_their_indexes(daemon: Daemon) -> None:
    with said(daemon) as seen:
        daemon.gate.decided(12)
        daemon.gate.list("waiting")
    decided, waiting = (plan(daemon, s) for s in seen)
    assert "cards_decided" in decided and "cards_waiting" in waiting, (decided, waiting)


# --- the needs --------------------------------------------------------------------------------------


def test_listing_the_needs_writes_nothing_until_their_days_change(daemon: Daemon) -> None:
    lifecycle.start(daemon, "Compare three loans for me")
    first = lifecycle.listed(daemon)[0]["expires"]
    writes = daemon.store.db.total_changes
    with said(daemon) as seen:
        assert lifecycle.listed(daemon)[0]["expires"] == first
    assert seen and not any("MAX(t.created)" in sql for sql in seen)  # when each was last talked to
    assert daemon.store.db.total_changes == writes
    Params(daemon.settings).set("need_keep_days", 30)
    assert lifecycle.listed(daemon)[0]["expires"] > first  # the setting reaches the needs already there


# --- one record's newest revision -------------------------------------------------------------------


def test_one_key_is_found_by_its_key(daemon: Daemon) -> None:
    space = project(daemon, WATCH)
    with said(daemon) as seen:
        daemon.records.latest(space, "item", "milk")
    [sql] = [s for s in seen if "JOIN (" in s]
    steps = [p for p in plan(daemon, sql).split(" | ") if "records" in p or p.startswith("SEARCH r")]
    assert steps and all("key=?" in p for p in steps), steps


# --- the background ---------------------------------------------------------------------------------


def test_a_tick_goes_through_a_projects_defaults_only_when_something_moved(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    one, other = project(daemon, WATCH), project(daemon, ["thread"])
    went: list[str] = []
    real = daemon.routines.set_defaults

    def counted(space_id: str) -> None:
        went.append(space_id)
        real(space_id)

    monkeypatch.setattr(daemon.routines, "set_defaults", counted)
    running = host(daemon)
    running.tick()
    assert sorted(went) == sorted([one, other])
    running.tick()  # they have routines now, which is a change: looked at once more, and settled
    went.clear()
    running.tick()
    assert went == []
    daemon.store.run("UPDATE spaces SET kinds = ? WHERE id = ?", (json.dumps([*WATCH, "thread"]), one))
    running.tick()
    assert went == [one]
    assert {r["kind"] for r in daemon.routines.of_space(one)} == {"watch", "inbox"}


# --- the ledger -------------------------------------------------------------------------------------


def _call(daemon: Daemon, space: str, usd: float, ts: str) -> None:
    row = daemon.ledger.record(
        surface="turn", space_id=space, engine="muse", model="m", latency_ms=1, ok=True, cost_usd=usd
    )
    daemon.store.run("UPDATE ledger SET ts = ? WHERE id = ?", (ts, row["id"]))


def test_the_totals_take_in_each_new_call_and_stay_what_adding_up_gives(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "One"})["id"]
    assert daemon.ledger.page(1)["totals"]["calls"] == 0
    for n, ts in enumerate(("2026-11-30T23:59:59Z", "2026-12-01T00:00:00Z", "2026-12-02T10:00:00Z")):
        _call(daemon, space, 0.25 * (n + 1), ts)
        page = daemon.ledger.page(1, months=12)
        assert page["totals"]["calls"] == n + 1
        assert page["totals"] == added_up(daemon)
        assert sum(m["calls"] for m in page["months"]) == n + 1
    assert [m["month"] for m in page["months"]] == ["2026-12", "2026-11"]
    assert [m["cost_usd"] for m in page["months"]] == pytest.approx([1.25, 0.25])
    assert [m["month"] for m in daemon.ledger.page(1, months=1)["months"]] == ["2026-12"]
    with said(daemon) as seen:
        daemon.ledger.page(1, months=12)
    assert not any("SUM(" in s for s in seen)  # nothing new: nothing is added up


def test_a_month_in_its_parts_adds_up_to_it_and_takes_in_each_new_call(
    client: TestClient, daemon: Daemon
) -> None:
    one, two = (daemon.spaces.create({"name": n})["id"] for n in ("One", "Two"))
    for space, usd, ts in ((one, 1.0, "2026-11-02T10:00:00Z"), (two, 2.0, "2026-12-01T10:00:00Z")):
        _call(daemon, space, usd, ts)
    ask = "/ledger?limit=1&months=12&by="
    assert [(p["month"], p["key"], p["cost_usd"]) for p in client.get(ask + "space").json()["by"]] == [
        ("2026-12", two, 2.0),
        ("2026-11", one, 1.0),
    ]
    row = daemon.ledger.record(
        surface="report", space_id="", engine="claude_code", model="m", latency_ms=1, ok=True, cost_usd=9.0
    )
    daemon.store.run("UPDATE ledger SET ts = '2026-12-03T10:00:00Z' WHERE id = ?", (row["id"],))
    _call(daemon, two, 0.5, "2026-12-04T10:00:00Z")
    page = client.get(ask + "surface").json()
    december = [p for p in page["by"] if p["month"] == "2026-12"]
    assert [(p["key"], p["calls"], p["cost_usd"], p["plan_usd"]) for p in december] == [
        ("turn", 2, 2.5, 0.0),
        ("report", 1, 0.0, 9.0),
    ]
    for by in ("space", "surface"):
        page = client.get(ask + by).json()
        for month in page["months"]:
            parts = [p for p in page["by"] if p["month"] == month["month"]]
            for figure in ("calls", "cost_usd", "plan_calls", "plan_usd", "unpriced", "free_calls"):
                assert sum(p[figure] for p in parts) == pytest.approx(month[figure])
    assert {p["month"] for p in client.get("/ledger?months=1&by=space").json()["by"]} == {"2026-12"}
    assert "by" not in client.get("/ledger?months=1").json()


def test_an_erased_projects_calls_are_told_under_no_project_also_when_summed_before(
    client: TestClient, daemon: Daemon
) -> None:
    gone, stays = (daemon.spaces.create({"name": n})["id"] for n in ("Gone", "Stays"))
    for space in (gone, stays, gone):
        _call(daemon, space, 1.0, "2026-12-01T10:00:00Z")
    assert len(daemon.ledger.page(1, months=1, by="space")["by"]) == 2
    daemon.spaces.erase(gone)
    for ledger in (daemon.ledger, type(daemon.ledger)(daemon.store)):  # the one that had summed it, a new one
        told = {p["key"]: p["calls"] for p in ledger.page(1, months=1, by="space")["by"]}
        assert told == {"erased": 2, stays: 1}


def test_a_call_on_the_computers_own_model_stands_apart_from_those_an_account_paid_for(
    client: TestClient, daemon: Daemon
) -> None:
    space = daemon.spaces.create({"name": "One"})["id"]
    for engine in ("local", "scripted", "claude_code", "muse"):
        daemon.ledger.record(
            surface="turn", space_id=space, engine=engine, model="m", latency_ms=1, ok=True, cost_usd=1.0
        )
    page = client.get("/ledger?limit=9&months=1&by=space").json()
    for part in (page["totals"], page["months"][0], page["by"][0]):
        assert (part["calls"], part["free_calls"], part["plan_calls"]) == (4, 2, 1)
        assert (part["cost_usd"], part["plan_usd"]) == (1.0, 1.0)
    assert [r["engine"] for r in page["rows"]] == ["muse", "claude_code", "scripted", "local"]


@pytest.mark.parametrize("ask", ["by=space", "months=2&by=engine", "months=2&by=space&space=core"])
def test_parts_are_of_the_months_of_every_project(client: TestClient, ask: str) -> None:
    assert client.get(f"/ledger?{ask}").status_code == 400


def test_the_moments_of_calls_reach_as_far_back_as_asked_however_many_there_were(
    client: TestClient, daemon: Daemon
) -> None:
    one, two = (daemon.spaces.create({"name": n})["id"] for n in ("One", "Two"))
    part = 200 * 3600 // LEDGER_CALLED_STEPS
    now = clock.now()
    # 900 calls in one part of the time, one long before them, and one before all that is asked for
    here = int(now.timestamp()) // part * part - 3 * part
    long_ago = here - 300 * part
    for at in (here - 500 * part, long_ago, *(here + n % part for n in range(900))):
        _call(daemon, one, 0.1, iso(datetime.fromtimestamp(at, UTC)))
    daemon.ledger.record(
        surface="report", space_id=two, engine="codex", model="m", latency_ms=1, ok=False, at=iso(now)
    )
    with said(daemon) as seen:
        page = client.get("/ledger?limit=1&called=200").json()
    assert page["called"] == [
        {"engine": "codex", "at": [int(now.timestamp()) // part * part]},
        {"engine": "muse", "at": [long_ago, here]},
    ]
    assert "called" not in client.get("/ledger?limit=1").json()
    asked = next(s for s in seen if "strftime" in s)
    assert "SCAN l" not in plan(daemon, asked)  # one range of the index a project, and no other call
    daemon.spaces.erase(one)
    assert client.get("/ledger?limit=1&called=200").json()["called"] == page["called"]


@pytest.mark.parametrize("ask", ["called=0", "called=week", "called=1489", "called=24&space=core"])
def test_the_moments_of_calls_are_of_every_project_and_of_a_time_there_is(
    client: TestClient, ask: str
) -> None:
    assert client.get(f"/ledger?{ask}").status_code == 400


def added_up(daemon: Daemon) -> object:
    """The same totals added up again from the first call, by a ledger that has kept nothing."""
    return type(daemon.ledger)(daemon.store).page(1)["totals"]


# --- unfinished build-ups --------------------------------------------------------------------------


def test_unfinished_build_ups_are_one_projects_or_those_of_none(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "One"})["id"]
    free = client.post("/buildups", json={"sentence": "Help me plan a garden."}).json()["id"]
    grows = client.post("/buildups", json={"sentence": "Add a pond.", "grows": space}).json()["id"]

    def listed(**query: str) -> list[str]:
        return [b["id"] for b in client.get("/buildups", params=query).json()["buildups"]]

    assert listed() == [grows, free]
    assert listed(project="none") == [free]
    assert listed(project=space) == [grows]
    assert listed(project="spc_other") == []


# --- recall -----------------------------------------------------------------------------------------


def test_recall_ranks_each_kind_once_and_gives_it_its_places(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "One"})["id"]
    for n in range(4):
        daemon.memory.write_fact(space, f"The budget of step {n} is agreed.")
        daemon.memory.append_episode(space, f"We spoke about the budget, part {n}.")
    with said(daemon) as seen:
        found = daemon.memory.recall(space, "the budget", limit=2)
    kinds = [m["kind"] for m in found]
    assert kinds.count("fact") == 2 and kinds.count("episode") == 2
    assert sum("MATCH" in s for s in seen) == 2  # facts have an order of their own (ADR 0187)
    assert not any("GLOB" in s for s in seen)  # nothing Arabic was asked: no vowel marks to look behind


# --- plans and holds --------------------------------------------------------------------------------


def test_the_holds_ask_once_for_each_engine_and_model(daemon: Daemon) -> None:
    def asked() -> int:
        with said(daemon) as seen:
            daemon.usage.acting.holding(daemon, clock.now())
        return len(seen)

    for n in range(2):
        daemon.spaces.set_engine(daemon.spaces.create({"name": f"P{n}"})["id"], "codex", f"gpt-{n}")
    two = asked()
    for n in range(20):
        daemon.spaces.set_engine(daemon.spaces.create({"name": f"Q{n}"})["id"], "codex", f"gpt-{n % 2}")
    assert asked() == two


# --- every project's routines -----------------------------------------------------------------------


def test_every_projects_routines_are_one_answer(client: TestClient, daemon: Daemon) -> None:
    made = [project(daemon, WATCH) for _ in range(6)]
    daemon.spaces.create({"name": "Keeps nothing"})
    every = client.get("/routines").json()["routines"]  # made a moment ago: the host has not ticked yet
    assert {r["space_id"] for r in every} == set(made)
    alone = [r for space in made for r in client.get(f"/spaces/{space}/routines").json()["routines"]]
    assert every == alone

    with said(daemon) as seen:
        daemon.routines.everywhere()
    assert len(seen) <= 2 + 5 * len(every)  # by the routines there are, not by the projects


# --- the days on Athena's page ----------------------------------------------------------------------


def test_what_was_kept_and_said_on_a_day_is_read_by_the_day(daemon: Daemon) -> None:
    since, until = "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"
    with said(daemon) as seen:
        for kind in ("fact", "episode"):
            daemon.memory.page("", kind, 200, Look(since=since, until=until, everywhere=True))
        daemon.conversation.between(since, until, 200)
    memory = [plan(daemon, s) for s in seen if "FROM memory" in s]
    assert memory and all("memory_day" in p for p in memory), memory
    turns = plan(daemon, next(s for s in seen if "FROM turns" in s))
    assert "turns_created" in turns, turns
