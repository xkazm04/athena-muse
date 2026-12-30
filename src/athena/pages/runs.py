"""How far the writing of a page came, in the table `page_runs`: one row a project, kept after each step, so
that what ends in the middle goes on from there and no step that ended is paid for twice."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from statistics import median
from typing import Any, Literal, cast

from athena import clock
from athena.codes import english
from athena.contracts import PageRun, PageView
from athena.store import Store

Phase = Literal["waiting", "writing", "trying", "mending"]

#: What each step took, in seconds, until this computer has times of its own: a community garden and a book of
#: recipes on 29 December 2026 (claude-opus-5-6, in the app).
MEASURED = {"fill": 13.0, "page": 277.0, "first": 3.0, "look": 20.0, "use": 150.0, "mend": 38.0}
#: So many of the newest times count.
TIMES = 5
#: A step that took this much longer than usual has no minutes left to tell.
LATE = 1.5
#: No window answered for this long: none is open.
WAITS_S = 180.0


@dataclass
class Row:
    state: str  # running, done, stopped, failed
    body: dict[str, Any]
    started: str
    ended: str | None = None


def fresh(before: int, promise: Any, *, anew: bool = False) -> dict[str, Any]:
    """`before`: the version in use when it began, 0 for none; `ours`: the versions it made; `n`: the one that
    is tried; `best`: the one that is mended next; `opened`: those that can be shown; `scene`: its code, ""
    when there is none to be had, None while nobody knows; `theme`: the project's own look, the same with {};
    `ready`, `line`: see `PageRun`; `took`: seconds by
    step, of an engine that is one."""
    return {
        "id": clock.mint("run_"),
        "phase": "waiting",
        "since": clock.now_iso(),
        "before": before,
        "anew": anew,
        "promise": promise,
        "ours": [],
        "n": None,
        "best": None,
        "opened": [],
        "mends": 0,
        "tries": 0,
        "scene": None,
        "theme": None,
        "ready": None,
        "line": None,
        "failed": None,
        "cost_usd": None,
        "simulated": False,
        "took": {},
    }


def get(store: Store, space_id: str) -> Row | None:
    rows = store.query("SELECT * FROM page_runs WHERE space_id = ?", (space_id,))
    if not rows:
        return None
    r = rows[0]
    return Row(r["state"], json.loads(r["body"]), r["started"], r["ended"])


def put(store: Store, space_id: str, now: Row) -> None:
    store.run(
        "INSERT INTO page_runs(space_id, state, body, started, ended) VALUES (?,?,?,?,?)"
        " ON CONFLICT(space_id) DO UPDATE SET state = excluded.state, body = excluded.body,"
        " started = excluded.started, ended = excluded.ended",
        (space_id, now.state, json.dumps(now.body, ensure_ascii=False), now.started, now.ended),
    )


def running(store: Store) -> list[tuple[str, Row]]:
    """Every project whose page is being written, or has one that waits to take its place."""
    rows = store.query("SELECT * FROM page_runs ORDER BY started")
    each = [(str(r["space_id"]), Row(r["state"], json.loads(r["body"]), r["started"])) for r in rows]
    return [(space, now) for space, now in each if now.state == "running" or now.body["ready"]]


def took(store: Store) -> dict[str, float]:
    """What each step took on this computer lately, in seconds; as it was measured where nothing is known."""
    out: dict[str, list[float]] = {}
    for r in store.query("SELECT body FROM page_runs ORDER BY started DESC"):
        for step, times in json.loads(r["body"])["took"].items():
            out.setdefault(step, []).extend(reversed(times))
    return {**MEASURED, **{step: float(median(times[:TIMES])) for step, times in out.items()}}


def theirs(body: dict[str, Any], used: int) -> bool:
    """Whether the version in use is the person's own choice since: they took one back or went to another.
    Then nothing of this run takes its place any more."""
    return used not in (0, body["before"], *body["ours"])


def seconds(since: str) -> float:
    at = clock.parse_iso(since)
    return max(0.0, (clock.now() - at).total_seconds()) if at else 0.0


def _left(body: dict[str, Any], took_: dict[str, float]) -> list[float]:
    """What is still to come, in seconds, the step that runs first: until it can be used, and after that until
    she is through, with one mend, which nearly every page needs."""
    tail = [took_["use"], took_["mend"], took_["use"]]
    if body["n"] is not None and body["n"] == body.get("seen_only"):
        tail = [took_["look"]]
    whole = [took_["fill"], took_["page"], took_["first"], *(tail if body["anew"] else [])]
    phase, opened = body["phase"], bool(body["opened"])
    if phase == "waiting":
        return whole
    if phase == "writing":
        return whole[1:]
    if phase == "mending":
        return [took_["mend"], took_["use"] if opened or body["anew"] else took_["first"]]
    if body["n"] not in body["opened"]:
        return whole[2:]
    return tail[:1] if body["mends"] else tail


def told(view: PageView, now: Row, used: int, took_: dict[str, float]) -> None:
    """Lays into the view what the person is told of it."""
    body = now.body
    out: PageRun = {
        "id": body["id"],
        "step": cast("Any", body["phase"] if now.state == "running" else now.state),
    }
    if now.state == "running":
        view["state"] = "checking" if body["phase"] == "trying" else "writing"
        since = seconds(body["since"])
        if body["phase"] == "trying":
            out["n"] = body["n"]
            if body["n"] not in body["opened"]:
                out["first"] = True
            if since > WAITS_S:
                out["waits"] = True
        first, *rest = _left(body, took_)
        if "waits" not in out and since <= LATE * first:
            out["minutes"] = max(1, math.ceil((max(0.0, first - since) + sum(rest)) / 60))
    if body["ready"] and body["ready"] != used and not theirs(body, used):
        out["ready"] = body["ready"]
    if "new" in view and view["new"]["n"] in body["ours"]:
        del view["new"]  # the run offers its versions itself, when they were tried
    if body.get("absent"):
        out["absent"] = body["absent"]
    if body["line"]:
        out["line"] = body["line"]
    view["run"] = out
    if body["failed"]:
        view["reason"], view["reason_code"] = english(body["failed"]), body["failed"]
    if body["cost_usd"]:
        view["cost_usd"] = body["cost_usd"]
    if body["simulated"]:
        out["simulated"] = True
