"""`GET /spaces` costs the same at any number of projects (ADR 0061). The list and what waits in each project
are read in grouped queries, one `now` for the whole request: at most LIST_SELECTS SELECTs, the same
count at 5 projects as at 200. The counts it carries are the ones each project's pending view gives,
on a fixture seeded with every kind that waits and every rule that leaves one out."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta, timezone

from starlette.testclient import TestClient

from athena import pending, wake
from athena.app import Daemon
from athena.clock import iso, mint, now_iso
from athena.contracts import ReceiptOutcome

#: The most SELECTs `GET /spaces` may cost, whatever the number of projects (the plan's bound).
LIST_SELECTS = 12
KINDS = ["request", "commitment", "thread"]
LATE = iso(datetime.now(UTC) - timedelta(days=20))  # due three weeks ago, whatever today is


@contextmanager
def selects(db: sqlite3.Connection) -> Iterator[list[str]]:
    """Every SELECT the connection runs inside the block (a statement a trigger runs is not one)."""
    seen: list[str] = []

    def trace(sql: str) -> None:
        head = sql.lstrip().split(None, 1)[0].upper() if sql.strip() else ""
        if head in ("SELECT", "WITH"):
            seen.append(sql)

    db.set_trace_callback(trace)
    try:
        yield seen
    finally:
        db.set_trace_callback(None)


def _space(daemon: Daemon, n: int, *, phase: str | None = None) -> str:
    """A project row written straight to the table: past the open limit, as an older or a paired store may
    hold, and fast enough for hundreds."""
    space = mint("spc_")
    now = now_iso()
    daemon.store.run(
        "INSERT INTO spaces(id, name, brief, apps, hue, created, updated, kinds, phase)"
        " VALUES (?,?,?,?,?,?,?,?,?)",
        (space, f"Project {n}", "", "[]", n % 360, now, now, json.dumps(KINDS), phase),
    )
    return space


def _receipt(daemon: Daemon, space: str, key: str, outcome: ReceiptOutcome, **extra: str) -> str:
    written = daemon.receipts.write(
        space_id=space,
        actor=extra.pop("actor", "routine"),
        action="gmail.send",
        target="ada@example.org",
        summary="Send the invoice",
        outcome=outcome,
        key=key,
        **extra,  # type: ignore[arg-type]
    )
    return written["id"]


def _request(daemon: Daemon, space: str, who: str, due: str, status: str = "open") -> None:
    body = {"asked_by": who, "what": "a quote", "received_at": "2026-11-01T00:00:00Z", "status": status}
    daemon.records.put(space, "request", {**body, "due": due}, "person")


def _failed_run(daemon: Daemon, routine_id: str, outcome: str = "failed") -> None:
    at = iso(datetime.now(UTC) - timedelta(minutes=5))
    run = {"id": mint("run_"), "routine_id": routine_id, "started": at, "ended": at, "outcome": outcome}
    daemon.routines.write_run({**run, "found": 0, "kept": 0, "cards": 0})  # type: ignore[typeddict-item]


def _busy(daemon: Daemon, space: str, n: int) -> None:
    """One of everything the list reads per project: a memory, an open draft, a waiting card, an action
    that may have happened, an overdue request and a routine that failed."""
    daemon.memory.add(space, f"Fact {n}")
    daemon.drafts.create(space, "Send the weekly invoices")
    daemon.gate.file(space, "add_app", {"origin": "https://example.org"}, "Add example.org")
    _receipt(daemon, space, f"k_{n}", "unknown")
    _request(daemon, space, f"Client {n}", LATE)
    (inbox,) = [r for r in daemon.routines.ensure_defaults(space) if r["kind"] == "inbox"]
    _failed_run(daemon, inbox["id"])


def _list_selects(client: TestClient, daemon: Daemon) -> tuple[int, list[dict[str, object]]]:
    with selects(daemon.store.db) as seen:
        r = client.get("/spaces")
    assert r.status_code == 200
    return len(seen), r.json()["spaces"]


def _quiet(daemon: Daemon) -> None:
    """No report recomposes in the background while records are seeded (the shape trigger): it shares
    the connection, and its reads are not the list's."""
    daemon.records.on_change = None


def test_the_list_costs_the_same_at_5_and_at_200_projects(client: TestClient, daemon: Daemon) -> None:
    _quiet(daemon)
    spaces = [_space(daemon, n) for n in range(5)]
    for n, space in enumerate(spaces):
        _busy(daemon, space, n)
    few, listed = _list_selects(client, daemon)
    assert len(listed) == 5 and all(s["pending"]["total"] == 4 for s in listed)  # type: ignore[index]
    for n in range(5, 200):
        _busy(daemon, _space(daemon, n), n)
    many, listed = _list_selects(client, daemon)
    assert len(listed) == 200 and all(s["pending"]["total"] == 4 for s in listed)  # type: ignore[index]
    assert many == few <= LIST_SELECTS, (few, many)


def test_the_partial_indexes_answer_what_waits(daemon: Daemon) -> None:
    for index, sql, params in (
        ("cards_waiting", pending.WAITING, pending.TWIN_CARDS),
        ("receipts_unknown", pending.UNKNOWN, ()),
    ):
        plan = " ".join(str(r[3]) for r in daemon.store.query(f"EXPLAIN QUERY PLAN {sql}", params))
        assert index in plan, plan


def test_the_lists_counts_are_each_projects_pending_view(client: TestClient, daemon: Daemon) -> None:
    _quiet(daemon)
    now = datetime.now(UTC)
    quiet = _space(daemon, 0)
    a, b, closed = _space(daemon, 1), _space(daemon, 2), _space(daemon, 3)
    # Cards: a twin's draft and another card waiting; one decided, which waits no more.
    daemon.gate.file(a, "twin_send", {"to": "ada@example.org", "text": "x"}, "Send to Ada")
    daemon.gate.file(a, "add_app", {"origin": "https://example.org"}, "Add example.org")
    decided = daemon.gate.file(b, "add_app", {"origin": "https://example.com"}, "Add example.com")
    daemon.gate.resolve(decided["id"], "decline")
    # What may have happened, under every rule that leaves one out.
    _receipt(daemon, a, "k_open", "unknown")
    _receipt(daemon, a, "k_twice", "unknown")
    _receipt(daemon, a, "k_twice", "unknown")  # one line for the key
    _receipt(daemon, a, "k_went", "unknown")
    _receipt(daemon, a, "k_went", "ok")
    _receipt(daemon, b, "k_refused", "failed")
    _receipt(daemon, b, "k_refused", "unknown")  # a failure before it never hides it
    _receipt(daemon, b, "k_later", "unknown")
    _receipt(daemon, b, "k_later", "failed")  # a refusal after it settles nothing
    carded = daemon.gate.file(b, "app_act", {"origin": "https://example.com"}, "Start a render")
    _receipt(daemon, b, "k_card", "unknown", actor="person", card_id=carded["id"])  # its card says it
    twin = mint("twn_")
    daemon.store.run(
        "INSERT INTO twins(id, space_id, state, need, sketch, asked, created, updated)"
        " VALUES (?,?,?,?,?,?,?,?)",
        (twin, b, "live", "", "{}", "{}", now_iso(), now_iso()),
    )
    daemon.twins.save("missions", twin, b, "msn_1", {"state": "open", "_pending": {"key": "k_twin"}})
    daemon.twins.save("missions", twin, b, "msn_2", {"state": "open"})
    _receipt(daemon, b, "k_twin", "unknown", actor="twin")  # its mission keeps it pending
    _receipt(daemon, b, "k_twin_gone", "unknown", actor="twin")  # its mission let it go
    _receipt(daemon, closed, "k_closed", "unknown")
    # Requests: late, on time, done, revised from late to done, and one far off.
    east = (now - timedelta(days=19)).astimezone(timezone(timedelta(hours=2))).isoformat(timespec="seconds")
    _request(daemon, a, "Ben", LATE[:10])  # a date alone
    _request(daemon, a, "Cy", iso(now + timedelta(days=3)))
    _request(daemon, a, "Di", LATE, status="done")
    _request(daemon, b, "Ed", LATE)
    _request(daemon, b, "Ed", LATE, status="done")  # its latest revision is done
    _request(daemon, b, "Flo", east)
    _request(daemon, closed, "Gus", LATE)
    # Routines: failing, fine, paused and failing, missed runs asleep, and a closed project's.
    for space in (a, b, closed):
        daemon.routines.ensure_defaults(space)
    (inbox_a,) = daemon.routines.of_space(a)
    _failed_run(daemon, inbox_a["id"])
    (inbox_b,) = [r for r in daemon.routines.of_space(b) if r["kind"] == "inbox"]
    _failed_run(daemon, inbox_b["id"], "ran")
    paused = daemon.routines.change(inbox_b["id"], {"state": "paused"})
    _failed_run(daemon, paused["id"])
    (inbox_closed,) = daemon.routines.of_space(closed)
    _failed_run(daemon, inbox_closed["id"])
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (closed,))
    wake.record(
        daemon, now - timedelta(hours=1), now + timedelta(hours=1), "stopped"
    )  # a's inbox missed runs

    counts = pending.counts_all(daemon, now)
    views = {s: pending.view(daemon, s, now)["counts"] for s in (quiet, a, b, closed)}
    assert {s: c for s, c in views.items() if c["total"]} == counts
    assert quiet not in counts and views[a]["unknown"] == 2 and views[b]["unknown"] == 3
    listed = {s["id"]: s for s in client.get("/spaces").json()["spaces"]}
    for space, view in views.items():
        assert listed[space].get("pending") == (view if view["total"] else None)
    detail = client.get(f"/spaces/{b}").json()
    assert detail["pending"] == client.get(f"/spaces/{b}/pending").json()["counts"]
