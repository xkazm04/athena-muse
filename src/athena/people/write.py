"""Putting the version of a shared record that stands into this copy (ADR 0070).

Used when it arrives (``apply.py``) and again when a file it names came after it (``fill``), whoever
brought that file: another person, or the person here."""

from __future__ import annotations

import json
from collections.abc import Collection
from typing import TYPE_CHECKING, Any, cast

from athena.contracts import RecordBy, RecordKind, RecordOrigin
from athena.errors import ApiError
from athena.people import items
from athena.records.kinds import NAMED_KEY
from athena.records.store import DEFAULT_ORIGIN

if TYPE_CHECKING:
    from athena.app import Daemon


class Refused(Exception):
    """An envelope asks for something that cannot be; the text says what."""


def record(
    daemon: Daemon,
    me: str,
    space_id: str,
    kind: RecordKind,
    of: str,
    author: str,
    by: RecordBy,
    key: str,
    wire: dict[str, Any],
    at: str = "",
) -> str | None:
    """Write a version by ``author`` of ``of``'s record, and answer its key here; None while a file it is
    nothing without has not arrived. `at`: the key the record has here, when it was written before: a
    reading whose subject changed stays one record, as it is on the other side (ADR NEXT-q)."""
    body = items.from_wire(daemon.store, space_id, me, kind, wire)
    if body is None:
        return None
    if kind in NAMED_KEY:
        body["key"] = key
    origin: RecordOrigin = {"kind": "member", "ref": author}
    writer: RecordBy = "member"
    if author == me:  # this side's own, come back to an install put back from a backup
        writer, origin = by, {"kind": DEFAULT_ORIGIN.get(by, "model"), "ref": ""}
    qualifier = items.record_qualifier(of, me, kind, wire)
    try:
        put = daemon.records.put(
            space_id, kind, body, writer, origin, qualifier=qualifier, merged=True, at=at
        )
    except ApiError as e:
        raise Refused(e.reason) from e
    kept = daemon.records.kinds(space_id)
    if kind not in kept:
        daemon.records.set_kinds(space_id, {"kinds": [*kept, kind]})
    return put["key"]


def fill(daemon: Daemon, me: str, share_id: str, space_id: str, arrived: Collection[str]) -> None:
    """Write again the records that name a file which came whole after them."""
    if not arrived:
        return
    store = daemon.store
    named = " OR ".join("l.envelope LIKE ?" for _ in arrived)
    rows = store.query(
        "SELECT l.item, l.envelope FROM people_items i JOIN people_log l ON l.envelope_id = i.envelope_id "
        f"WHERE i.share_id = ? AND i.gone = 0 AND i.kind != '' AND l.type = 'record' AND ({named})",
        (share_id, *(f"%{items.HASH_REF}{sha}%" for sha in arrived)),
    )
    for row in rows:
        said = json.loads(row["envelope"]).get("body")
        held = items.get(store, share_id, str(row["item"]))
        if said is None or held is None:
            continue
        kind = cast(RecordKind, held.kind)
        if held.local_key and store.query(
            "SELECT 1 FROM records WHERE space_id = ? AND kind = ? AND key = ? AND shared IS NULL LIMIT 1",
            (space_id, kind, held.local_key),
        ):
            continue  # the person changed it here since: theirs is newer than the version that stands
        try:
            local = record(
                daemon,
                me,
                space_id,
                kind,
                held.of,
                held.author,
                said["by"],
                held.wire_key,
                said["body"],
                held.local_key if kind == "stat" else "",
            )
        except Refused:  # it stands as it was written before the file came
            continue
        if local is not None:
            items.keep(store, share_id, held._replace(local_key=local))
