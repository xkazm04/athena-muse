"""What each envelope does to this copy once the door proved it (ADR 0066, ADR 0070).

One handler per type that travels in a stream. A handler answers what the log keeps of it (``Kept``), or
raises ``Refused`` when it asks for something that cannot be; the door places it either way. A handler
runs inside the door's transaction, so an envelope is never logged without its effect or the other way
round.

Everything here is another person's word. A record is written ``by`` member with that person as its
origin, so Athena reads it as theirs (ADR 0064) and nothing in it is the person's own instruction; a
name or a title is data to show. The one exception is this side's own envelope coming back to an install
restored from a backup, which is written as it first was.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from athena import clock
from athena.contracts import RecordKind
from athena.people import items, links, roster, streams, write
from athena.people.items import EDITED_BY_ALL, FILE, Item
from athena.people.keys import Keys
from athena.people.parcel import hex_ok
from athena.people.roster import name_ok, view_ok
from athena.people.wire import (
    FILE_MAX_BYTES,
    PERSON_MAX_BYTES,
    SEQ_MAX,
    Envelope,
    ReceivedReport,
)
from athena.people.write import Refused
from athena.records.kinds import KEY_MAX
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon

FILE_NAME_MAX = 255
TITLE_MAX = 300
WIRE_KEY_MAX = KEY_MAX + 80  # a key naming another record carries whose it is
MALFORMED = "it is not in the form this version reads"


class Kept(NamedTuple):
    item: str | None = None
    words: bool = True  # False: the log keeps its place and its proof, not what it said


@dataclass
class Copy:
    """This side's copy of one shared project, for the length of one parcel."""

    daemon: Daemon
    keys: Keys
    share_id: str
    space_id: str
    owner_fp: str
    owns: bool
    known: int = 0  # how far the sender has this side's own stream, none missing
    ready: dict[str, Path] = field(default_factory=dict)  # files whose bytes are whole here now
    arrived: set[str] = field(default_factory=set)  # files that came whole with this parcel
    unlink: list[Path] = field(default_factory=list)  # bytes to delete once their removal is committed

    @property
    def me(self) -> str:
        return self.keys.fingerprint


def _need(ok: bool) -> None:
    if not ok:
        raise Refused(MALFORMED)


def _version(raw: object) -> bool:
    return isinstance(raw, int) and not isinstance(raw, bool) and 1 <= raw <= SEQ_MAX


# --- records ------------------------------------------------------------------------------------------


def changes(env: Envelope) -> str | None:
    """Whose record this envelope changes, when it is another person's and one that anyone may change."""
    body: dict[str, Any] = dict(env.get("body", {}))
    of, kind = body.get("of"), body.get("kind")
    other = env["type"] == "record" and of != env["author_fp"] and hex_ok(of, 64)
    return str(of) if other and isinstance(kind, str) and items.travels(kind) in EDITED_BY_ALL else None


def on_record(copy: Copy, env: Envelope) -> Kept:
    body: dict[str, Any] = dict(env["body"])
    store, author = copy.daemon.store, env["author_fp"]
    _need(
        {"kind", "key", "clock", "by", "body"} <= set(body) <= streams.FIELDS["record"]
        and isinstance(body["kind"], str)
        and isinstance(body["key"], str)
        and 0 < len(body["key"]) <= WIRE_KEY_MAX
        and _version(body["clock"])
        and body["by"] in streams.SENT_BY
        and isinstance(body["body"], dict)
    )
    kind = items.travels(body["kind"])
    if kind is None:
        raise Refused("records of that kind are not shared")
    of = body.get("of", author)
    if of != author and changes(env) is None:
        raise Refused("this record is its author's alone to change")
    item = items.record_item(of, kind, body["key"])
    held = items.get(store, copy.share_id, item)
    if not items.stands_over(held, body["clock"], author, env["id"]):
        return Kept(item, words=held is None or not held.gone)
    at = held.local_key if held is not None and kind == "stat" else ""
    local = write.record(
        copy.daemon, copy.me, copy.space_id, kind, of, author, body["by"], body["key"], body["body"], at
    )
    if local is None:
        local = held.local_key if held is not None else ""
    items.keep(
        store,
        copy.share_id,
        Item(item, kind, local, of, body["key"], body["clock"], author, env["id"], gone=False),
    )
    return Kept(item)


# --- files --------------------------------------------------------------------------------------------


def on_file(copy: Copy, env: Envelope) -> Kept:
    body: dict[str, Any] = dict(env["body"])
    store, author = copy.daemon.store, env["author_fp"]
    _need(
        set(body) == streams.FIELDS["file"]
        and isinstance(body["name"], str)
        and 0 < len(body["name"]) <= FILE_NAME_MAX
        and hex_ok(body["sha256"], 64)
        and isinstance(body["size"], int)
        and not isinstance(body["size"], bool)
        and body["size"] >= 0
        and _version(body["clock"])
    )
    sha, size = str(body["sha256"]), int(body["size"])
    if size > FILE_MAX_BYTES:
        raise Refused("the file is too large to share")
    item = items.file_item(sha)
    held = items.get(store, copy.share_id, item)
    if not items.stands_over(held, body["clock"], author, env["id"]):
        return Kept(item, words=held is None or not held.gone)
    if author != copy.me and _bytes_of(copy, author) + size > PERSON_MAX_BYTES:
        raise Refused("this person has shared as many files here as one person may")
    items.keep(
        store, copy.share_id, Item(item, FILE, sha, author, "", body["clock"], author, env["id"], gone=False)
    )
    if not store.query("SELECT 1 FROM files WHERE space_id = ? AND sha256 = ?", (copy.space_id, sha)):
        if sha in copy.ready:
            keep_file(copy, sha, body["name"], author)
        else:
            store.run(
                "INSERT OR REPLACE INTO people_wants (share_id, sha256, size, name, author_fp) "
                "VALUES (?, ?, ?, ?, ?)",
                (copy.share_id, sha, size, body["name"], author),
            )
    return Kept(item)


def _bytes_of(copy: Copy, author: str) -> int:
    """What this person's files take, or will, in this project."""
    rows = copy.daemon.store.query(
        "SELECT COALESCE(SUM(json_extract(l.envelope, '$.body.size')), 0) AS n FROM people_items i "
        "JOIN people_log l ON l.envelope_id = i.envelope_id "
        "WHERE i.share_id = ? AND i.kind = '' AND i.gone = 0 AND i.author_fp = ?",
        (copy.share_id, author),
    )
    return int(rows[0]["n"])


def keep_file(copy: Copy, sha: str, name: str, author: str) -> None:
    """Take a file whose bytes are whole into the project, and owe it to everyone else."""
    store = copy.daemon.store
    who = roster.member(store, copy.share_id, author)
    origin = f"shared by {who['name']}" if who is not None else "shared"
    kept = copy.daemon.files.keep(copy.space_id, copy.ready[sha], sha, name, origin, shared=True)
    copy.arrived.add(sha)
    store.run("DELETE FROM people_wants WHERE share_id = ? AND sha256 = ?", (copy.share_id, sha))
    if copy.owns:
        for member in roster.everyone(store, copy.share_id):
            if member["state"] == "active" and member["fp"] not in (author, copy.me):
                links.owe(store, copy.share_id, str(member["fp"]), sha, kept["size"])


# --- the rest -----------------------------------------------------------------------------------------


def on_gone(copy: Copy, env: Envelope) -> Kept:
    body: dict[str, Any] = dict(env["body"])
    store, author = copy.daemon.store, env["author_fp"]
    _need(set(body) == streams.FIELDS["gone"] and hex_ok(body["item"], 32) and _version(body["clock"]))
    held = items.get(store, copy.share_id, body["item"])
    if not items.stands_over(held, body["clock"], author, env["id"]):
        return Kept(body["item"])
    if held is None:  # removed before this copy heard of it
        held = Item(body["item"], FILE, "", author, "", 0, author, "", gone=True)
    elif not held.gone and held.local_key:
        if held.kind == FILE:
            path = copy.daemon.files.drop(copy.space_id, held.local_key)
            if path is not None:
                copy.unlink.append(path)
        else:
            copy.daemon.records.drop(copy.space_id, cast(RecordKind, held.kind), held.local_key)
    streams.buried(
        store,
        copy.share_id,
        held._replace(clock=body["clock"], author=author, envelope_id=env["id"]),
    )
    return Kept(body["item"])


def on_report(copy: Copy, env: Envelope) -> Kept:
    body: dict[str, Any] = dict(env["body"])
    _need(
        set(body) == streams.FIELDS["report"]
        and _version(body["version"])
        and isinstance(body["title"], str)
        and len(body["title"]) <= TITLE_MAX
        and isinstance(body["blocks"], list)
        and all(isinstance(b, dict) for b in body["blocks"])
    )
    store = copy.daemon.store
    if copy.owns:  # this side's own, come back
        store.run(
            "UPDATE people_projects SET reported = MAX(reported, ?) WHERE share_id = ?",
            (body["version"], copy.share_id),
        )
        return Kept()
    store.run(
        "INSERT OR REPLACE INTO people_reports (share_id, version, title, blocks, received) "
        "VALUES (?, ?, ?, ?, ?)",
        (
            copy.share_id,
            body["version"],
            body["title"],
            json.dumps(body["blocks"], ensure_ascii=False),
            clock.now_iso(),
        ),
    )
    return Kept()


def on_project(copy: Copy, env: Envelope) -> Kept:
    """The project's character, from its owner: this copy keeps the kinds it keeps, goes by its name
    unless the person renamed their copy, and takes nothing new once it is closed."""
    body: dict[str, Any] = dict(env["body"])
    _need(
        set(body) == streams.FIELDS["project"]
        and name_ok(body["name"])
        and isinstance(body["kinds"], list)
        and all(isinstance(k, str) for k in body["kinds"])
        and isinstance(body["closed"], bool)
    )
    if copy.owns:
        return Kept()
    daemon = copy.daemon
    row = roster.project(daemon.store, copy.share_id)
    assert row is not None
    before = json.loads(row["told"]) if row["told"] else None
    name = daemon.spaces.get(copy.space_id)["name"]
    if name != body["name"] and (before is None or name == before["name"]):
        daemon.spaces.update(copy.space_id, {"name": body["name"]})
        daemon.events.publish({"type": "space_changed", "space_id": copy.space_id})
    kept = daemon.records.kinds(copy.space_id)
    new = [cast(RecordKind, k) for k in body["kinds"] if k in items.TRAVELS and k not in kept]
    if new:
        daemon.records.set_kinds(copy.space_id, {"kinds": [*kept, *new]})
    daemon.store.run(
        "UPDATE people_projects SET told = ?, closed = ? WHERE share_id = ?",
        (json.dumps(body, ensure_ascii=False), int(body["closed"]), copy.share_id),
    )
    return Kept()


def welcome_ok(body: dict[str, Any]) -> bool:
    return (
        set(body) == {"project_name", "members", "admitted", "invite_id"}
        and name_ok(body["project_name"])
        and isinstance(body["members"], list)
        and all(view_ok(m) for m in body["members"])
        and hex_ok(body["admitted"], 64)
        and isinstance(body["invite_id"], str)
    )


def remove_ok(body: dict[str, Any]) -> bool:
    return (
        set(body) == {"fp", "upto", "why"}
        and hex_ok(body["fp"], 64)
        and isinstance(body["upto"], int)
        and body["why"] in ("removed", "left", "declined")
    )


def on_welcome(copy: Copy, env: Envelope) -> Kept:
    _need(welcome_ok(env["body"]))
    store = copy.daemon.store
    was = roster.my_state(store, copy.share_id, copy.me)
    roster.on_welcome(store, copy.share_id, copy.me, env["body"], env["seq"])
    if was == "pending" and roster.my_state(store, copy.share_id, copy.me) == "active":
        back(copy)
    return Kept()


def back(copy: Copy) -> None:
    """This side is in (again): what it removed or wrote while it was not may be said now."""
    store = copy.daemon.store
    links.answered(store, copy.share_id)
    row = roster.project(store, copy.share_id)
    if row is not None and roster.may_add(store, row, copy.me):
        streams.catch_up(store, copy.keys, row)


def on_remove(copy: Copy, env: Envelope) -> Kept:
    _need(remove_ok(env["body"]))
    if copy.owns and roster.my_state(copy.daemon.store, copy.share_id, str(env["body"]["fp"])) == "pending":
        return Kept()  # the owner's own, forgotten with a backup: whoever waits on a newer card waits on
    roster.on_remove(copy.daemon.store, copy.share_id, copy.me, env["body"], env["seq"])
    if copy.owns:
        links.stop(copy.daemon.store, copy.share_id, str(env["body"]["fp"]))
    return Kept()


def on_leave(copy: Copy, env: Envelope) -> Kept:
    """Heard by the owner, who says it to everyone in the owner's own stream (the door, once this one
    has its place). Anyone else waits for that."""
    _need(env["body"] == {})
    return Kept()


HANDLERS: dict[str, Callable[[Copy, Envelope], Kept]] = {
    "record": on_record,
    "file": on_file,
    "gone": on_gone,
    "report": on_report,
    "project": on_project,
    "welcome": on_welcome,
    "remove": on_remove,
    "leave": on_leave,
}


def received_reports(store: Store, share_id: str) -> list[ReceivedReport]:
    """The owner's report versions this side was sent, newest first, as they came: to be read only."""
    rows = store.query(
        "SELECT version, title, blocks, received FROM people_reports WHERE share_id = ? "
        "ORDER BY version DESC",
        (share_id,),
    )
    return [
        ReceivedReport(
            version=int(r["version"]),
            title=str(r["title"]),
            blocks=json.loads(r["blocks"]),
            received=str(r["received"]),
        )
        for r in rows
    ]
