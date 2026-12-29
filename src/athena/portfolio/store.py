"""Where her readings of the projects and her journal are kept (ADR NEXT-sp).

A reading has two halves: hers, written over each time she reads the project, and the person's, which stands
over hers until they give it back. The steps of a project with goals of its own are neither: they are made
from its roadmap each time it is asked for (`road`), so they cannot fall behind it.

Her half, and a page, were made of memories. Once one of those was forgotten they are not there for whoever
reads here, whatever the table still holds (`memory_told`)."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Collection
from typing import Any, NamedTuple, cast

from athena import memory_told
from athena.clock import now_iso
from athena.contracts import (
    READING_STEPS_MAX,
    Category,
    CategoryList,
    JournalDay,
    ProjectReading,
    ReadingBody,
    ReadingStep,
    RoadState,
    SpaceSummary,
)
from athena.store import Store

JOURNAL_LISTED = 60  # pages one read answers, at most


def put_reading(
    store: Store,
    space_id: str,
    category: str,
    stand: str,
    steps: list[ReadingStep],
    at: str | None = None,
    *,
    given: Collection[str] = (),
    worded: frozenset[tuple[str, str]] | None = None,
) -> bool:
    """What she read of a project, as it stood `at` (now, when it is not given), out of the memories and
    exchanges `given`. The person's own word on it stays. False, and nothing kept, when the project is there
    no more. When one of `given` was forgotten or put in other words since `worded` was taken, what she made
    of it is not kept, and she is to read the project again."""
    body = json.dumps({"category": category, "stand": stand, "steps": steps}, ensure_ascii=False)
    with store.tx() as db:
        kept = db.execute(
            "INSERT INTO project_readings (space_id, body, at, given)"
            " SELECT id, ?, ?, ? FROM spaces WHERE id = ?"
            " ON CONFLICT (space_id) DO UPDATE SET body = excluded.body, at = excluded.at,"
            " given = excluded.given, lost = NULL",
            (body, at or now_iso(), json.dumps(sorted(given)), space_id),
        )
        if kept.rowcount and worded is not None and memory_told.moved(db, given, worded):
            memory_told.unread(store, db, space_id, now_iso())
        return kept.rowcount > 0


def set_own(store: Store, space_id: str, own: ReadingBody | None) -> None:
    """The person's word on a reading, laid over what they said before; None gives it back to her."""
    with store.tx() as db:
        row = db.execute("SELECT own FROM project_readings WHERE space_id = ?", (space_id,)).fetchone()
        kept = {} if own is None else {**_obj(row["own"] if row else None), **own}
        db.execute(
            "INSERT INTO project_readings (space_id, body, at, own) VALUES (?, '{}', '', ?)"
            " ON CONFLICT (space_id) DO UPDATE SET own = excluded.own",
            (space_id, json.dumps(kept, ensure_ascii=False) if kept else None),
        )
        db.execute(
            "DELETE FROM project_readings WHERE space_id = ? AND at = '' AND own IS NULL AND lost IS NULL",
            (space_id,),
        )


def _obj(text: str | None) -> dict[str, Any]:
    """A stored object, or an empty one where what is stored cannot be read."""
    found = _read(text)
    return found if isinstance(found, dict) else {}


def _read(text: str | None) -> Any:
    try:
        return json.loads(text) if text else None
    except ValueError:
        return None


#: `body` and `at` of a reading, as they are shown: a hidden one is as if she had not read the project.
_SHOWN = (
    f"CASE WHEN p.space_id IN ({memory_told.HIDDEN_READINGS}) THEN '{{}}' ELSE p.body END AS body,"
    f" CASE WHEN p.space_id IN ({memory_told.HIDDEN_READINGS}) THEN '' ELSE p.at END AS at"
)


def reading_of(row: sqlite3.Row, updated: str, goals: list[ReadingStep] | None = None) -> ProjectReading:
    """One row (`_SHOWN`) as it goes out. `updated`: when the project last changed. `goals`: its own, which
    stand in the place of any steps."""
    hers, own = _obj(row["body"]), _obj(row["own"])
    steps = goals if goals is not None else own.get("steps", hers.get("steps", []))
    return {
        "category": str(own.get("category") or hers.get("category") or ""),
        "category_by": "person" if own.get("category") else "athena",
        "stand": str(hers.get("stand") or ""),
        "steps": cast("list[ReadingStep]", steps),
        "steps_by": "person" if goals is None and "steps" in own else "athena",
        "goals": goals is not None,
        "at": row["at"] or updated,
        "stale": row["at"] < updated,
    }


#: What a goal's own state is on the road. One the person dropped is not on it.
_ON_THE_ROAD: dict[str, RoadState] = {"done": "done", "running": "now", "review": "now"}


def road(goals: list[dict[str, Any]]) -> list[ReadingStep]:
    """The steps of a project with goals of its own, in the person's order: at most READING_STEPS_MAX, with
    the one that is now, the last that are done before it, and what comes after it. What is worked on is
    now; with nothing worked on, the first that is not done."""
    on = [g for g in goals if g.get("status") != "dropped"]
    done = [g for g in on if g.get("status") == "done"]
    rest = [g for g in on if g.get("status") != "done"]
    rest.sort(key=lambda g: _ON_THE_ROAD.get(str(g.get("status"))) != "now")
    keep = max(READING_STEPS_MAX - len(rest), min(len(done), 2))
    steps: list[ReadingStep] = [{"text": str(g.get("title", "")), "state": "done"} for g in done[-keep:]]
    for n, g in enumerate(rest[: READING_STEPS_MAX - len(steps)]):
        steps.append({"text": str(g.get("title", "")), "state": "ahead" if n else "now"})
    return steps


def has_road(store: Store, project: SpaceSummary) -> bool:
    """Whether the project's road is its own goals, so none has to be read out of it."""
    if project.get("life") != "open":
        return False
    rows = store.query("SELECT body FROM open_projects WHERE space_id = ?", (project["id"],))
    goals = _obj(rows[0]["body"]).get("goals") if rows else None
    return isinstance(goals, list) and bool(road([g for g in goals if isinstance(g, dict)]))


def stamp(store: Store, summaries: list[SpaceSummary], space_id: str | None = None) -> None:
    """Sets `reading` on each project she has read, in one read. Call it after `stamp_used`: a reading is
    stale once the project was used after it."""
    which, params = (" WHERE p.space_id = ?", (space_id,)) if space_id is not None else ("", ())
    rows = {
        r["space_id"]: r
        for r in store.query(
            f"SELECT p.space_id, {_SHOWN}, p.own, json_extract(o.body, '$.goals') AS goals"
            f" FROM project_readings p LEFT JOIN open_projects o ON o.space_id = p.space_id{which}",
            params,
        )
    }
    for summary in summaries:
        row = rows.get(summary["id"])
        if row is None or not (row["at"] or row["own"]):
            continue
        goals = _read(row["goals"]) if summary.get("life") == "open" else None
        steps = road([g for g in goals if isinstance(g, dict)]) if isinstance(goals, list) else []
        summary["reading"] = reading_of(row, summary.get("used") or summary["updated"], steps or None)


class ReadAt(NamedTuple):
    at: str = ""  # when she read the project; "" when nothing she read of it stands
    made_up: bool = False  # because no model was connected (`reader.SIMULATED`)
    owed: bool = False  # what she had read went with something the person took away


def read_at(store: Store) -> dict[str, ReadAt]:
    rows = store.query(f"SELECT p.space_id, {_SHOWN}, p.at AS stood, p.lost FROM project_readings p")
    return {
        r["space_id"]: ReadAt(
            r["at"],
            str(_obj(r["body"]).get("stand", "")).startswith("(Simulated)"),
            r["lost"] is not None or r["at"] != r["stood"],
        )
        for r in rows
    }


def named(store: Store) -> list[tuple[sqlite3.Row, str]]:
    """Every open project's row and the name of its kind, "" without one; needs are not among them."""
    rows = store.query(
        f"SELECT s.id, s.partner_sight, s.engine, s.model, {_SHOWN}, p.own FROM spaces s"
        " LEFT JOIN project_readings p ON p.space_id = s.id"
        " WHERE s.id != '' AND COALESCE(s.life, '') != 'once' AND COALESCE(s.phase, '') != 'closed'"
    )
    return [(r, str(_obj(r["own"]).get("category") or _obj(r["body"]).get("category") or "")) for r in rows]


def categories(store: Store) -> CategoryList:
    """The kinds of project there are, by how many are in each; closed ones and needs are not counted."""
    found: dict[str, int] = {}
    unread = 0
    for _, name in named(store):
        if name:
            found[name] = found.get(name, 0) + 1
        else:
            unread += 1
    out: list[Category] = [
        {"name": n, "projects": c} for n, c in sorted(found.items(), key=lambda i: (-i[1], i[0]))
    ]
    return {"categories": out, "unread": unread}


# --- her journal ----------------------------------------------------------------------------------


def put_page(
    store: Store,
    day: str,
    page: str,
    projects: list[str],
    *,
    given: Collection[str] = (),
    worded: frozenset[tuple[str, str]] = frozenset(),
) -> JournalDay | None:
    """The page of one day, in the place of the one there was, made of the memories and exchanges `given`.
    None, and nothing kept, when one of the projects it holds words of is there no more, or one of `given`
    was forgotten or put in other words since `worded` was taken."""
    at = now_iso()
    with store.tx() as db:
        marks = ",".join("?" * len(projects))
        there = db.execute(f"SELECT COUNT(*) FROM spaces WHERE id IN ({marks})", projects).fetchone()[0]
        if there < len(set(projects)) or (given and memory_told.moved(db, given, worded)):
            return None
        db.execute(
            "INSERT INTO journal (day, page, projects, at, given) VALUES (?, ?, ?, ?, ?)"
            " ON CONFLICT (day) DO UPDATE SET page = excluded.page, projects = excluded.projects,"
            " at = excluded.at, given = excluded.given",
            (day, page, json.dumps(projects), at, json.dumps(sorted(given))),
        )
        store.tell(("journal", ""))
    return {"day": day, "page": page, "projects": projects, "at": at}


def written_at(store: Store, day: str) -> str | None:
    """When the page of that day was written, one that is not shown too; None when there is none."""
    rows = store.query("SELECT at FROM journal WHERE day = ?", (day,))
    return rows[0]["at"] if rows else None


def drop_page(store: Store, day: str) -> bool:
    with store.tx() as db:
        there = db.execute("DELETE FROM journal WHERE day = ?", (day,)).rowcount > 0
        if there:
            store.tell(("journal", ""))
        return there


def pages(
    store: Store, before: str | None = None, limit: int = JOURNAL_LISTED
) -> tuple[list[JournalDay], bool]:
    """Her pages, the newest first, those before the day `before` when it is given; whether there are more."""
    limit = max(1, min(limit, JOURNAL_LISTED))
    rows = store.query(
        "SELECT day, page, projects, at FROM journal WHERE day < ?"
        f" AND day NOT IN ({memory_told.HIDDEN_PAGES}) ORDER BY day DESC LIMIT ?",
        (before or "9999", limit + 1),
    )
    days: list[JournalDay] = []
    for r in rows[:limit]:
        about = _read(r["projects"])
        projects = [str(p) for p in about] if isinstance(about, list) else []
        days.append({"day": r["day"], "page": r["page"], "projects": projects, "at": r["at"]})
    return days, len(rows) > limit
