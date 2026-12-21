"""What a shared project's items are, and which version of one stands (ADR 0070).

An **item** is a record or a file. Its identity is the hash of whose it is, its kind and its key on the
wire (a file's is the hash of its bytes), so every copy names it alike and a removal names it without
its words. ``people_items`` holds, for each, the version that stands here.

**The merge rule**, the same on every copy, whatever order things arrive in: each version carries a
``clock``, one more than the highest its author had seen of that item. The highest clock stands; between
two written without knowing of each other, the higher author fingerprint, then the higher envelope id.
A removal is a version like any other, so an edit made after it brings the item back and one made
before it does not. No device's time is ever compared. What did not stand is not applied; its envelope
stays in the log.

**Who may write what.** Everyone who may add may also remove, any item: the person asked that what one
removes goes from everyone. Editing someone else's item is for the kinds people work on together
(``EDITED_BY_ALL``). The rest stay their author's: an agreement or a song's verdict is what the rights
rule reads (``records.may_render``), and another person must not be able to say "agreed" in yours.

**Naming across copies.** Here another person's record is keyed ``<fp8>:<key>`` and a file ``fil_...``;
elsewhere neither name means anything. On the wire a record another one refers to is
``@<fingerprint>:<key>``, and a file is ``sha256:<hex>``.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any, NamedTuple

from athena.contracts import RecordKind
from athena.people.wire import FILE_MAX_BYTES
from athena.store import Store

QUALIFIER = 8  # the leading characters of a fingerprint that another person's keys are qualified with
FILE = ""  # an item's kind when it is a file

#: The record kinds that travel. A ``thread`` never does: its mail is a connected account's. A kind
#: added later stays home until it is named here.
TRAVELS: frozenset[RecordKind] = frozenset(
    {
        "request",
        "commitment",
        "agreement",
        "release",
        "track",
        "creator",
        "stat",
        "render",
        "file",
        "event",
        "rsvp",
        "note",
    }
)
#: The kinds anyone who may add may also revise, whoever wrote them.
EDITED_BY_ALL: frozenset[RecordKind] = frozenset({"request", "commitment", "event", "note"})
#: The fields that name one of the project's files, by kind; ``note`` and ``event`` hold a list.
FILE_FIELDS: dict[str, tuple[str, ...]] = {
    "file": ("file_id",),
    "track": ("file_id",),
    "render": ("output_file_id",),
    "note": ("files",),
    "event": ("files",),
}
#: The file field a record cannot be kept without: it waits for the bytes.
FILE_REQUIRED: frozenset[tuple[str, str]] = frozenset({("file", "file_id")})
#: The fields that name another record of the project by its key.
KEY_REFS: dict[str, tuple[str, ...]] = {
    "track": ("creator_key",),
    "agreement": ("creator_key",),
    "file": ("track_key",),
    "render": ("track_key",),
    "release": ("track_key",),
    "rsvp": ("event_key",),
}
#: The field a kind is keyed by when that field names something of the project: on the wire the key is
#: that thing's name there.
KEYED_BY: dict[str, str] = {
    "agreement": "creator_key",
    "render": "track_key",
    "release": "track_key",
    "rsvp": "event_key",
    "file": "file_id",
}
HASH_REF = "sha256:"
_AT = re.compile(r"@([0-9a-f]{64}):(.+)\Z", re.DOTALL)


class Item(NamedTuple):
    item: str
    kind: str
    local_key: str
    of: str
    wire_key: str
    clock: int
    author: str
    envelope_id: str
    gone: bool


def record_item(of: str, kind: str, wire_key: str) -> str:
    return hashlib.sha256(f"{of}\n{kind}\n{wire_key}".encode()).hexdigest()[:32]


def file_item(sha256: str) -> str:
    return hashlib.sha256(f"file\n{sha256}".encode()).hexdigest()[:32]


_COLUMNS = "item, kind, local_key, of_fp, wire_key, clock, author_fp, envelope_id, gone"


def _item(r: Any) -> Item:
    return Item(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], bool(r[8]))


def get(store: Store, share_id: str, item: str) -> Item | None:
    rows = store.query(
        f"SELECT {_COLUMNS} FROM people_items WHERE share_id = ? AND item = ?", (share_id, item)
    )
    return _item(rows[0]) if rows else None


def by_key(store: Store, share_id: str, kind: str, local_key: str) -> Item | None:
    """The item that stands here as this record (or, for a file, as these bytes)."""
    rows = store.query(
        f"SELECT {_COLUMNS} FROM people_items WHERE share_id = ? AND kind = ? AND local_key = ? AND gone = 0",
        (share_id, kind, local_key),
    )
    return _item(rows[0]) if rows else None


def stands_over(held: Item | None, clock: int, author: str, envelope_id: str) -> bool:
    """The merge rule: whether this version stands over the one held."""
    return held is None or (clock, author, envelope_id) > (held.clock, held.author, held.envelope_id)


def keep(store: Store, share_id: str, row: Item) -> None:
    store.run(
        f"INSERT OR REPLACE INTO people_items (share_id, {_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (share_id, *row[:8], int(row.gone)),
    )


# --- naming across copies ---------------------------------------------------------------------------


def qualifier(of: str, me: str) -> str:
    """What this copy puts before the keys of ``of``'s records: nothing before its own."""
    return "" if of == me else of[:QUALIFIER]


def record_qualifier(of: str, me: str, kind: str, wire: dict[str, Any]) -> str:
    """The same for one record. Bo's answer to my event names whose event it is, so it is not taken for
    my answer to Bo's: ``<Bo>:<me>:dinner`` beside ``<Bo>:dinner``."""
    whose = qualifier(of, me)
    about = wire.get(KEYED_BY.get(kind, ""))
    if whose and isinstance(about, str) and about.startswith(f"@{me}:"):
        return f"{whose}:{me[:QUALIFIER]}"
    return whose


def _ref_out(store: Store, share_id: str, me: str, ref: str) -> str:
    """A record's local key as the wire names it: whose it is, and its key there. It is named so whether
    or not that record is here (it may have been removed, or not written yet), so every copy says the
    same."""
    prefix, colon, rest = ref.partition(":")
    if colon and len(prefix) == QUALIFIER:
        rows = store.query(
            "SELECT fp FROM people_members WHERE share_id = ? AND substr(fp, 1, ?) = ? AND fp != ?",
            (share_id, QUALIFIER, prefix, me),
        )
        if rows:
            return f"@{rows[0]['fp']}:{rest}"
    return f"@{me}:{ref}"


def _ref_in(me: str, ref: str) -> str:
    found = _AT.match(ref)
    if found is None:
        return ref
    prefix = qualifier(found[1], me)
    return f"{prefix}:{found[2]}" if prefix else found[2]


def _files_out(store: Store, space_id: str, kind: str, body: dict[str, Any]) -> bool:
    """Name a body's files by their bytes, in place. A file that does not travel is left out of an
    optional field; False when the record is nothing without it."""

    def named(file_id: object) -> str | None:
        rows = store.query(
            "SELECT sha256, size FROM files WHERE id = ? AND space_id = ?", (file_id, space_id)
        )
        return HASH_REF + str(rows[0]["sha256"]) if rows and rows[0]["size"] <= FILE_MAX_BYTES else None

    for field in FILE_FIELDS.get(kind, ()):
        held = body.get(field)
        if isinstance(held, list):
            kept = [n for n in map(named, held) if n is not None]
            body.pop(field)
            if kept:
                body[field] = kept
        elif isinstance(held, str):
            name = named(held)
            if name is not None:
                body[field] = name
            elif (kind, field) in FILE_REQUIRED:
                return False
            else:
                del body[field]
    return True


def _files_in(store: Store, space_id: str, kind: str, body: dict[str, Any]) -> bool:
    """Name a received body's files as this copy does, in place. One whose bytes are not here yet is left
    out (the record is written again once they are, ``write.fill``); False when the record is nothing
    without it."""

    def named(ref: object) -> str | None:
        if not isinstance(ref, str) or not ref.startswith(HASH_REF):
            return None
        rows = store.query(
            "SELECT id FROM files WHERE space_id = ? AND sha256 = ? LIMIT 1",
            (space_id, ref.removeprefix(HASH_REF)),
        )
        return str(rows[0]["id"]) if rows else None

    for field in FILE_FIELDS.get(kind, ()):
        held = body.get(field)
        if isinstance(held, list):
            kept = [n for n in map(named, held) if n is not None]
            body.pop(field)
            if kept:
                body[field] = kept
        elif held is not None:
            name = named(held)
            if name is not None:
                body[field] = name
            elif (kind, field) in FILE_REQUIRED:
                return False
            else:
                del body[field]
    return True


def to_wire(
    store: Store, share_id: str, space_id: str, me: str, kind: str, body: dict[str, Any]
) -> dict[str, Any] | None:
    """A record's body as the wire names things, or None when it is nothing without a file that stays."""
    out = dict(body)
    if not _files_out(store, space_id, kind, out):
        return None
    for field in KEY_REFS.get(kind, ()):
        if isinstance(out.get(field), str):
            out[field] = _ref_out(store, share_id, me, out[field])
    return out


def from_wire(store: Store, space_id: str, me: str, kind: str, body: dict[str, Any]) -> dict[str, Any] | None:
    """A received body as this copy names things, or None while a file it needs has not arrived."""
    out = dict(body)
    if not _files_in(store, space_id, kind, out):
        return None
    for field in KEY_REFS.get(kind, ()):
        if isinstance(out.get(field), str):
            out[field] = _ref_in(me, out[field])
    return out


def travels(kind: str) -> RecordKind | None:
    return kind if kind in TRAVELS else None
