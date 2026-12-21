"""Results land in place (ADR 0050): a turn's events in order, and a project's regions by revision.

Two rules let a window refuse a late or out-of-order result instead of drawing it over a newer one:

- **A turn's stream is numbered.** Every event of one turn carries the turn's `turn_id` and `seq`, 1
  for its `start` and one more for each event after it (`stamp`). A window drawing turn T applies an
  event only when it belongs to T and its `seq` is above the last one it applied (`turn_late`): an
  event of another turn (one the person left, or a project they switched away from) or one that
  arrives after a later one is refused.
- **A project's regions carry its revision.** A project keeps one revision (`spaces.rev`) that grows
  by one whenever something one of its regions shows changes: its records (`records_changed`) or its
  report's arrangement (`report`, on a compose or a pin change). Every event that changes a region
  says which (`region`) and the revision after the change (`region_rev`); every read of a region
  (`RecordList`, `ReportView`) carries the revision it was read at, read before the rows are. A
  window keeps, per project and region, the revision it drew last and refuses any result older than
  that (`late`). An equal revision is the same state again and may be drawn. Report parts shown in
  a reply (`blocks`) carry the records revision their figures were counted at: they belong to their
  turn and are never refused, and a newer records revision tells the window the figures have aged.

The revision is kept in the store, so a restart never goes back, and is erased with the project.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import TYPE_CHECKING, Any

from athena.store import Store

if TYPE_CHECKING:
    from athena.events import Events


def rev_of(store: Store, space_id: str) -> int:
    """The project's revision now; 0 for core, a project never changed, or one that is gone."""
    if not space_id:
        return 0
    rows = store.query("SELECT rev FROM spaces WHERE id = ?", (space_id,))
    return int(rows[0]["rev"] or 0) if rows else 0


def bump(store: Store, space_id: str) -> int:
    """One more revision of the project, answered; 0 (nothing kept) for core or a project that is gone."""
    if not space_id:
        return 0
    with store.tx() as db:
        db.execute("UPDATE spaces SET rev = COALESCE(rev, 0) + 1 WHERE id = ?", (space_id,))
        row = db.execute("SELECT rev FROM spaces WHERE id = ?", (space_id,)).fetchone()
    return int(row["rev"] or 0) if row is not None else 0


def late(drawn: int | None, rev: int) -> bool:
    """The window's rule for a region: a result at `rev` is late when the window already drew a newer
    one (`drawn`). Nothing drawn yet, or the same revision again, is never late."""
    return drawn is not None and rev < drawn


def turn_late(drawing: str | None, last_seq: int, event: dict[str, Any]) -> bool:
    """The window's rule for a turn's events: late unless it belongs to the turn being drawn and comes
    after the last one applied. A `start` begins a turn of its own, so it is never late."""
    if event.get("type") == "start":
        return False
    return event.get("turn_id") != drawing or int(event.get("seq", 0)) <= last_seq


def stamp(events: Iterator[dict[str, Any]]) -> Iterator[dict[str, Any]]:
    """`events` (a turn's stream, `start` first) with the turn's `turn_id` and a `seq` on every one.
    The turn id is the one its `start` carries; the inner stream is closed with this one, so a stream
    left early still lets go of its project. Stamping a stamped stream numbers it again, so a caller
    that adds a line of its own to a turn (a twin's setup) stamps the whole stream once more."""
    turn_id: str | None = None
    seq = 0
    try:
        for event in events:
            if turn_id is None and isinstance(event.get("turn_id"), str):
                turn_id = event["turn_id"]
            seq += 1
            out = dict(event)
            if turn_id is not None:
                out["turn_id"] = turn_id
            out["seq"] = seq
            yield out
    finally:
        close = getattr(events, "close", None)
        if close is not None:
            close()


def report_arranged(events: Events, store: Store, space_id: str) -> int:
    """The report was arranged again (composed, pinned, rolled back, edited, reused, or a source
    forgotten): the project's revision moves on, and the windows hear it with it. Answers it."""
    rev = bump(store, space_id)
    events.publish({"type": "report", "space_id": space_id, "region": "report", "region_rev": rev})
    return rev
