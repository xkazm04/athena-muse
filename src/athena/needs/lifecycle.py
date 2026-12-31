"""A need's life (docs/concepts/next-gen-ui/LIFECYCLE.md §1, §4): started by its first words, kept for
`need_keep_days` after the person last used it (a turn, a tick), then erased with its conversation, records
and files; or made a project, with its page as it stands.

A need is a space with `life` `once`: parts, records, files and cards work in it as in a project. It is not
listed with the projects, not counted to their cap, runs no routine, is not shared, and writes nothing to
memory.

The page of a build-up has such a space from the first sentence on (ADR 0138), without an `expires`: it is
in no list, no day takes it, and it lives and goes with its build-up."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.codes import said
from athena.contracts import (
    BLOCKS_MAX,
    BRIEF_MAX,
    HUE_MAX,
    NAME_MAX,
    SPACE_PREFIX,
    TEXT_MAX,
    BlockMade,
    SpaceSummary,
    Turn,
)
from athena.errors import ApiError
from athena.report import versions
from athena.report.validate import OVERVIEW, check
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)


#: In `meta`: the days, in seconds, every need's expiry was last set by.
STAMPED = "needs_stamped_by"


def _name_of(text: str) -> str:
    """The need's name: its first words, cut between words at the name cap."""
    words = " ".join(text.split())
    if len(words) <= NAME_MAX:
        return words
    cut = words[:NAME_MAX].rsplit(" ", 1)[0] if " " in words[:NAME_MAX] else words[: NAME_MAX - 1]
    return cut[: NAME_MAX - 1].rstrip(" ,.;:") + "…"


def _days(daemon: Daemon) -> float:
    return Params(daemon.settings).number("need_keep_days")


def _until(daemon: Daemon, talked: datetime) -> str:
    """When a need last talked to at `talked` is forgotten."""
    return clock.iso(talked + timedelta(days=_days(daemon)))


def require(daemon: Daemon, space_id: str) -> None:
    if not daemon.spaces.is_need(space_id) or daemon.spaces.is_talk(space_id):
        raise ApiError("unknown_ref", said("needs.not_one"))


def start(daemon: Daemon, text: Any, title: Any = None, *, talk: bool = False) -> SpaceSummary:
    """A need from the person's first words, headed by `title` where the caller has a shorter name for it
    (the made-up homes of `scripts/home_fixture.py`). Nothing is asked and nothing is signed.
    `talk`: the place of the page a build-up is still talked about, which no day takes."""
    for words in (text,) if title is None else (text, title):
        if not isinstance(words, str) or not 1 <= len(words.strip()) <= TEXT_MAX:
            raise ApiError("bad_request", f"say something between 1 and {TEXT_MAX} characters")
    about = (text if title is None else title).strip()
    space_id = clock.mint(SPACE_PREFIX)
    now = clock.now()
    daemon.store.run(
        "INSERT INTO spaces(id, name, brief, apps, hue, created, updated, life, expires) "
        "VALUES (?,?,?,'[]',?,?,?,'once',?)",
        (
            space_id,
            _name_of(about),
            about[:BRIEF_MAX],
            int(space_id[len(SPACE_PREFIX) :], 16) % (HUE_MAX + 1),
            clock.iso(now),
            clock.iso(now),
            None if talk else _until(daemon, now),
        ),
    )
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return daemon.spaces.get(space_id)


def touch(daemon: Daemon, space_id: str) -> None:
    """A turn in a need pushes its expiry out again, and puts it at the head of the quiet list."""
    now = clock.now()
    daemon.store.run(
        "UPDATE spaces SET expires = ?, updated = ? WHERE id = ? AND life = 'once' AND expires IS NOT NULL",
        (_until(daemon, now), clock.iso(now), space_id),
    )


def expiries(daemon: Daemon) -> dict[str, datetime]:
    """When each need is forgotten: from when it was last used, by the days as they are set now. A list that
    is ticked in the shop and never written to again is in use: every record kept in it counts."""
    rows = daemon.store.query(
        "SELECT s.id, MAX(s.created,"
        " COALESCE((SELECT MAX(t.created) FROM turns t WHERE t.space_id = s.id), ''),"
        " COALESCE((SELECT MAX(r.created) FROM records r WHERE r.space_id = s.id), '')) AS used"
        " FROM spaces s WHERE s.life = 'once' AND s.expires IS NOT NULL"
    )
    days = timedelta(days=_days(daemon))
    return {r["id"]: used + days for r in rows if (used := clock.parse_iso(r["used"])) is not None}


def _restamp(daemon: Daemon) -> None:
    """Each need's expiry as it is now (`expiries`), so a change of the setting reaches the needs already
    there."""
    rows = daemon.store.query("SELECT id, expires FROM spaces WHERE life = 'once' AND expires IS NOT NULL")
    kept = {r["id"]: r["expires"] for r in rows}
    days = str(timedelta(days=_days(daemon)).total_seconds())
    moved = [
        (due, space_id)
        for space_id, at in expiries(daemon).items()
        if (due := clock.iso(at)) != kept.get(space_id)  # one begun between the two reads is not in it
    ]
    with daemon.store.tx() as db:
        db.executemany("UPDATE spaces SET expires = ? WHERE id = ?", moved)
        db.execute(
            "INSERT INTO meta(key, value) VALUES (?, ?)"
            " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (STAMPED, days),
        )


def _stamped(daemon: Daemon) -> bool:
    """Whether every need's expiry was set by the days as they are now: a turn sets its own need's, so only a
    change of the setting leaves the others behind."""
    rows = daemon.store.query("SELECT value FROM meta WHERE key = ?", (STAMPED,))
    return bool(rows) and rows[0]["value"] == str(timedelta(days=_days(daemon)).total_seconds())


def listed(daemon: Daemon) -> list[SpaceSummary]:
    """The quiet list: every need still kept, the one last talked to first, each with when it goes. One
    whose time is up and that the sweep has not reached yet goes now."""
    if not _stamped(daemon):
        _restamp(daemon)
    _forget_due(daemon)
    return daemon.spaces.needs()


def forget(daemon: Daemon, space_id: str) -> None:
    """Erases a need as a project is erased: conversation, records, files, cards. What a paid key cost
    stays on the ledger. Refused while Athena is answering in it."""
    require(daemon, space_id)
    daemon.spaces.erase(space_id)
    daemon.agents.forget_space(space_id)
    daemon.events.publish({"type": "space_changed", "space_id": space_id, "erased": True})


def sweep(daemon: Daemon, now: datetime | None = None) -> int:
    """Erases every need whose time is up; one she is answering in waits for the next sweep."""
    _restamp(daemon)
    return _forget_due(daemon, now)


def _forget_due(daemon: Daemon, now: datetime | None = None) -> int:
    rows = daemon.store.query(
        "SELECT id FROM spaces WHERE life = 'once' AND expires < ?", (clock.iso(now or clock.now()),)
    )
    gone = 0
    for r in rows:
        try:
            forget(daemon, r["id"])
        except ApiError as e:
            log.info("need %s is not erased yet: %s", r["id"], e.reason)
        else:
            gone += 1
    return gone


def keep(daemon: Daemon, space_id: str, body: dict[str, Any]) -> SpaceSummary:
    """Makes a need a project, static or open-ended, and keeps its page as it stands: the answer it was
    kept with is named on the project, and the parts she last showed become its report, pinned."""
    require(daemon, space_id)
    life = body.get("life")
    if life not in ("static", "open"):
        raise ApiError("bad_request", "life must be static or open")
    daemon.spaces.ensure_room()
    if "name" in body:
        daemon.spaces.update(space_id, {"name": body["name"]})  # refuses a name out of range first
    turns = daemon.conversation.list(space_id)
    from athena.needs.turn import is_thread

    answer = next(  # a question's own thread is no answer (needs/asks.py)
        (t for t in reversed(turns) if t["role"] == "athena" and "stopped" not in t and not is_thread(t)),
        None,
    )
    daemon.store.run(
        "UPDATE spaces SET life = ?, expires = NULL, kept_turn = ?, updated = ? WHERE id = ?",
        ("open" if life == "open" else None, answer["id"] if answer else "", clock.now_iso(), space_id),
    )
    _keep_parts(daemon, space_id, turns)
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    if life == "open":  # LIFECYCLE.md, 6: no folder to read, so she drafts its roadmap from what was said
        from athena.openwork import draft  # imported here: it reaches the engine, which imports the app

        draft.start(daemon, space_id)
    return daemon.spaces.get(space_id)


def shown_last(turns: list[Turn]) -> list[dict[str, Any]]:
    """The parts of the newest reply that showed any: what stands on the need's page."""
    for turn in reversed(turns):
        found = [
            dict(block)
            for part in turn.get("parts") or []
            if part["kind"] == "blocks"
            for block in part["shown"]["blocks"]
        ]
        if found:
            return found
    return []


def _keep_parts(daemon: Daemon, space_id: str, turns: list[Turn]) -> None:
    """The parts on the page become the project's report, pinned so a recompose keeps them: its overview
    first, across the page (COMPOSITION.md 5: with the checklist, what the person comes back to), its value
    the newest drawing (report/compose.py). Each other part is `kept-<its id on the need's page>`, so a
    tile of the overview, whose id starts with its part's, still opens its line."""
    shown = shown_last(turns)
    overview = [b for b in shown if b["kind"] == OVERVIEW][:1]
    parts = [b for b in shown if b["kind"] != OVERVIEW][: BLOCKS_MAX - len(overview)]
    kinds = daemon.records.kinds(space_id)
    if not parts or not kinds:
        return
    span = 8 if len(parts) == 1 else 4  # beside the kept answer's four columns
    taken: set[str] = set()

    def kept_id(block: dict[str, Any], n: int) -> str:
        made = f"kept-{block['id']}" if isinstance(block.get("id"), str) and block["id"] else ""
        made = made if made and made not in taken else f"kept-{n + 1}"
        taken.add(made)
        return made

    blocks = [{**b, "id": OVERVIEW, "span": 12} for b in overview]
    blocks += [{**b, "id": kept_id(b, n), "span": span} for n, b in enumerate(parts)]
    checked = check({"v": 1, "blocks": blocks}, kinds, daemon.spaces.get(space_id)["name"])
    if checked.default:
        return
    made: dict[str, BlockMade] = {b["id"]: "reused" for b in checked.spec["blocks"]}
    with daemon.store.tx() as db:
        versions.save(db, space_id, checked.spec, by="person", saved="pinned", made=made, pinned=True)
        for block in checked.spec["blocks"]:
            db.execute(
                "INSERT OR IGNORE INTO report_pins(space_id, block_id, pinned_at) VALUES (?,?,?)",
                (space_id, block["id"], clock.now_iso()),
            )
