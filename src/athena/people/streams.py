"""What a shared project sends the people it is shared with (ADR 0066): its streams, declared in one
table, each projected at one door.

``STREAMS`` holds one row per stream: the envelope type it travels as, which way it goes, whose
authority it is, how two writers are kept apart, the table it reads, and the fields its projection may
carry. A projection function makes an envelope body from what the project keeps and nothing else; a
test diffs each one's output against its row, and another proves no row names what never leaves this
computer (core or project memory, drafts, twins, apps, spend, keys, tokens, cards, receipts).

What travels:

- **records**: a revision of an allowlisted kind (``TRAVELS``; never a ``thread``, whose mail is the
  owner's connected account's) and never one whose origin is ``connector``, whatever its kind. A file id
  a record names travels as the file's hash (``sha256:<hex>``), since each copy names its files its
  own way; a file that does not travel (over ``FILE_MAX_BYTES``) is left out of an optional field, and
  a ``file`` record of it does not travel. On arrival a file that has not reached that copy yet (another
  author's, carried in another stream) is treated alike: left out of an optional field, with its hash
  logged; a record that requires it is refused.
- **files**: a file kept anew in the project, whole, up to ``FILE_MAX_BYTES``; a larger one stays here
  and is logged by id (``too_large`` lists them by name for the outbox answer).
- **reports**: each new version of the owner's report, its title and blocks; members only read them.
- **requests**: a member's note (``note``), which arrives as a ``request`` record authored by them.

The trigger is one hook per store, after its write committed (``attach``): a revision appended here by
the person, Athena, a routine or the daemon, a file kept anew, a report version saved. What a member
sent is never sent again as this side's own: the owner passes the member's signed envelope on instead
(``members.forward``, in ``people/apply.py``). A side removed from the project, or one whose copy is
still arriving, sends nothing (``members.ensure_member``); its own write still stands in its copy. A
viewer adds nothing, so a viewer's writes stay in its copy too.

A project shared after it held things (``share``) sends what it holds into its owner's stream at once
(files, then records in the order written, then the report's latest version), so a newcomer's history
has it.
"""

from __future__ import annotations

import json
import logging
import sqlite3
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal

from athena.contracts import FileItem, RecordBy, RecordItem, RecordKind
from athena.errors import ApiError
from athena.people import envelope, log, members, outbox
from athena.people.keys import b64
from athena.people.wire import FILE_MAX_BYTES, Envelope, EnvelopeType

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.contracts import AppEvent
    from athena.store import Store

logger = logging.getLogger(__name__)

Direction = Literal["member->all", "owner->members"]
Authority = Literal["author", "owner"]

#: The conflict policy of every stream: each author writes only their own keys, qualified on arrival.
PER_AUTHOR = "none: per-author keys"


@dataclass(frozen=True)
class Stream:
    """One stream of a shared project. ``member->all`` goes to the owner, who passes it on to the
    other members; ``owner->members`` is the owner's alone. ``reads`` is the table its projection reads;
    ``fields`` the keys of the envelope body it makes, and the only ones."""

    name: str
    type: EnvelopeType
    direction: Direction
    authority: Authority
    conflict: str
    reads: str
    fields: frozenset[str]


STREAMS: tuple[Stream, ...] = (
    Stream(
        name="records",
        type="record",
        direction="member->all",
        authority="author",
        conflict=PER_AUTHOR,
        reads="records",
        fields=frozenset({"kind", "key", "body"}),
    ),
    Stream(
        name="files",
        type="file",
        direction="member->all",
        authority="author",
        conflict=PER_AUTHOR,
        reads="files",
        fields=frozenset({"name", "sha256", "size", "data_b64"}),
    ),
    Stream(
        name="reports",
        type="report",
        direction="owner->members",
        authority="owner",
        conflict=PER_AUTHOR,
        reads="reports",
        fields=frozenset({"version", "title", "blocks"}),
    ),
    Stream(
        name="requests",
        type="request_note",
        direction="member->all",
        authority="author",
        conflict=PER_AUTHOR,
        reads="records",  # it arrives as a request record, and stands as one on its author's side too
        fields=frozenset({"text"}),
    ),
)
BY_TYPE: dict[str, Stream] = {s.type: s for s in STREAMS}

#: The record kinds that travel. A kind added later stays home until it is named here (a shared
#: calendar would be one, with its own row).
TRAVELS: frozenset[RecordKind] = frozenset(
    {"request", "commitment", "agreement", "release", "track", "creator", "stat", "render", "file"}
)
#: Who writes a revision this side sends as its own. A member's revision (``member``) never is.
SENT_BY: frozenset[RecordBy] = frozenset({"person", "athena", "routine", "daemon"})
#: The fields of a record that name one of the project's files, by kind.
FILE_FIELDS: dict[str, tuple[str, ...]] = {
    "file": ("file_id",),
    "track": ("file_id",),
    "render": ("output_file_id",),
}
#: The file fields a record cannot be kept without: the rest are optional references.
FILE_REQUIRED: frozenset[tuple[str, str]] = frozenset({("file", "file_id")})
#: Why a record that requires a file not here yet is refused (its seq is held, as for any refusal).
NOT_ARRIVED = "a file it names has not arrived"
#: A file named by its hash on the wire.
HASH_REF = "sha256:"
NOTE_MAX = 2000  # a member's note, in characters


# --- the projections: what each stream carries, and nothing else ----------------------------------------


def _file_row(store: Store, space_id: str, file_id: str) -> sqlite3.Row | None:
    rows = store.query("SELECT sha256, size FROM files WHERE id = ? AND space_id = ?", (file_id, space_id))
    return rows[0] if rows else None


def project_record(store: Store, item: RecordItem) -> dict[str, object] | None:
    """A revision as the ``records`` stream carries it, or None when it does not travel: its kind is
    not allowlisted, its origin is the owner's connected account, it is a member's, or it is a ``file``
    record of a file that does not travel."""
    if item["kind"] not in TRAVELS or item["by"] not in SENT_BY:
        return None
    if item.get("origin", {}).get("kind") in ("connector", "member"):
        return None
    body: dict[str, Any] = dict(item["body"])
    for field in FILE_FIELDS.get(item["kind"], ()):
        file_id = body.get(field)
        if not isinstance(file_id, str):
            continue
        found = _file_row(store, item["space_id"], file_id)
        if found is None or int(found["size"]) > FILE_MAX_BYTES:
            if (item["kind"], field) in FILE_REQUIRED:
                return None
            del body[field]  # an optional reference to a file that stays here
        else:
            body[field] = HASH_REF + str(found["sha256"])
    return {"kind": item["kind"], "key": item["key"], "body": body}


def project_file(item: FileItem, data: bytes) -> dict[str, object]:
    """A file as the ``files`` stream carries it: whole, by name and hash."""
    return {"name": item["name"], "sha256": item["sha256"], "size": len(data), "data_b64": b64(data)}


def project_report(version: int, spec: dict[str, Any]) -> dict[str, object]:
    """A report version as the ``reports`` stream carries it: its title and its blocks, to be read."""
    title = spec.get("title")
    return {
        "version": version,
        "title": title if isinstance(title, str) else "",
        "blocks": list(spec["blocks"]),
    }


def project_note(text: str) -> dict[str, object]:
    """A note as the ``requests`` stream carries it."""
    return {"text": text}


def local_refs(store: Store, space_id: str, kind: str, body: dict[str, Any]) -> dict[str, Any] | str:
    """A received record's file references as this copy names its files: each ``sha256:<hex>`` becomes
    the id of the file kept here with those bytes. A file not here yet is left out of an optional field
    (its hash logged), as a file over the cap is by its author; when the record requires it, the answer
    is why it cannot be kept (``NOT_ARRIVED``)."""
    out = dict(body)
    for field in FILE_FIELDS.get(kind, ()):
        ref = out.get(field)
        if not isinstance(ref, str) or not ref.startswith(HASH_REF):
            continue
        rows = store.query(
            "SELECT id FROM files WHERE space_id = ? AND sha256 = ? ORDER BY rowid LIMIT 1",
            (space_id, ref.removeprefix(HASH_REF)),
        )
        if rows:
            out[field] = str(rows[0]["id"])
            continue
        if (kind, field) in FILE_REQUIRED:
            return NOT_ARRIVED
        logger.warning(
            "a received %s record is kept without its %s: file sha256 %s has not arrived",
            kind,
            field,
            ref.removeprefix(HASH_REF),
        )
        del out[field]
    return out


def too_large(store: Store, space_id: str) -> list[str]:
    """The names of the project's files that stay here: each is over ``FILE_MAX_BYTES``."""
    rows = store.query(
        "SELECT name FROM files WHERE space_id = ? AND size > ? ORDER BY rowid", (space_id, FILE_MAX_BYTES)
    )
    return [str(r["name"]) for r in rows]


# --- sending -----------------------------------------------------------------------------------------


def _publish(
    daemon: Daemon, row: sqlite3.Row, kind: EnvelopeType, body: dict[str, object]
) -> Envelope | None:
    """One envelope of this side's own stream: logged as its own and filed for the owner, or, on the
    owner's side, for every member who is in. None when this side sends nothing in the share now."""
    store = daemon.store
    keys = members.keys_for(daemon)
    share_id = str(row["share_id"])
    try:
        members.ensure_member(store, keys, share_id)
    except ApiError as e:
        logger.info("a %s of %s stays in this copy: %s", kind, share_id, e.reason)
        return None
    if row["role_of_me"] == "viewer":
        return None
    with store.tx():  # its seq, its log row and its outbox rows at once
        seq = log.next_seq(store, share_id, keys.fingerprint)
        env = envelope.make(keys, type=kind, share_id=share_id, seq=seq, body=body)
        if envelope.check_size(env) is not None:
            logger.warning("a %s of %s stays in this copy: larger than one envelope", kind, share_id)
            return None
        log.record_own(store, env)
        if row["role_of_me"] == members.OWNER:
            members.forward(store, env, keys.fingerprint)  # to every member who is in
        else:
            outbox.enqueue(store, env, str(row["owner_fp"]))
    return env


def send_revision(daemon: Daemon, item: RecordItem) -> Envelope | None:
    """A revision appended here, sent when its project is shared and it travels."""
    if item["by"] not in SENT_BY:
        return None
    row = members.project_of_space(daemon.store, item["space_id"])
    if row is None:
        return None
    body = project_record(daemon.store, item)
    return _publish(daemon, row, "record", body) if body is not None else None


def send_file(daemon: Daemon, item: FileItem) -> Envelope | None:
    """A file kept anew here, sent whole when its project is shared; one over the cap stays here."""
    row = members.project_of_space(daemon.store, item["space_id"])
    if row is None:
        return None
    if item["size"] > FILE_MAX_BYTES:
        logger.warning(
            "file %s of a shared project stays here: %d bytes, over the %d a file may travel as",
            item["id"],
            item["size"],
            FILE_MAX_BYTES,
        )
        return None
    data = daemon.files.path(item).read_bytes()
    return _publish(daemon, row, "file", project_file(item, data))


def send_report(daemon: Daemon, space_id: str) -> Envelope | None:
    """The owner's newest report version, sent once: nothing when it was sent already, or when this
    side is not the project's owner (members only read the owner's)."""
    store = daemon.store
    row = members.project_of_space(store, space_id)
    if row is None or row["role_of_me"] != members.OWNER:
        return None
    with store.tx():  # one at a time, so a version goes once
        found = store.query(
            "SELECT version, spec FROM reports WHERE space_id = ? ORDER BY version DESC LIMIT 1", (space_id,)
        )
        if not found:
            return None
        version = int(found[0]["version"])
        sent = store.query(
            "SELECT MAX(CAST(json_extract(envelope, '$.body.version') AS INTEGER)) AS v FROM people_log "
            "WHERE share_id = ? AND author_fp = ? AND type = 'report'",
            (row["share_id"], row["owner_fp"]),
        )[0]["v"]
        if sent is not None and int(sent) >= version:
            return None
        spec = json.loads(found[0]["spec"])
        return _publish(daemon, row, "report", project_report(version, spec))


def note(daemon: Daemon, space_id: str, text: str) -> Envelope:
    """A note to the people this project is shared with, for its owner's Athena to act on only through
    the owner's own cards. It arrives as a ``request`` record authored by this side, and stands so here
    too, keyed by the envelope's id."""
    words = text.strip() if isinstance(text, str) else ""
    if not words or len(words) > NOTE_MAX:
        raise ApiError("bad_request", f"A note is 1 to {NOTE_MAX} characters.")
    row = members.project_of_space(daemon.store, space_id)
    if row is None:
        raise ApiError("bad_request", "This project is not shared with anyone.")
    keys = members.keys_for(daemon)
    members.ensure_member(daemon.store, keys, str(row["share_id"]))
    if row["role_of_me"] == "viewer":
        raise ApiError("bad_request", "You can see this project, not add to it.")
    env = _publish(daemon, row, "request_note", project_note(words))
    if env is None:
        raise ApiError("bad_request", "The note could not be sent.")
    me = members.member(daemon.store, str(row["share_id"]), keys.fingerprint)
    fields = note_request(env, str(me["name"]) if me is not None else "")
    daemon.records.put(space_id, "request", fields, "member", {"kind": "member", "ref": keys.fingerprint})
    return env


def note_request(env: Envelope, asked_by: str) -> dict[str, Any]:
    """The ``request`` record a note stands as, on every side: open, keyed by its envelope."""
    return {
        "key": env["id"],
        "asked_by": asked_by or "a person this project is shared with",
        "what": str(env["body"]["text"]),
        "received_at": env["created"],
        "status": "open",
    }


def share(daemon: Daemon, space_id: str, my_name: str, reach: str | None = None) -> str:
    """Share a project (``members.share``) and, the first time, send what it already holds into the
    owner's stream: its files, then every revision that travels in the order written, then its report's
    newest version, so whoever is let in later has it all in the history."""
    store = daemon.store
    keys = members.keys_for(daemon)
    held = members.project_of_space(store, space_id)
    share_id = members.share(store, keys, space_id, my_name, reach)
    if held is None:
        for item in daemon.files.list(space_id)[::-1]:  # oldest first
            send_file(daemon, item)
        for revision in daemon.records.revisions(space_id):
            send_revision(daemon, revision)
        send_report(daemon, space_id)
    return share_id


# --- the hooks --------------------------------------------------------------------------------------


def attach(daemon: Daemon) -> None:
    """Hang the streams on the daemon's stores: each fires after its write committed, and a failure
    is logged, never raised into the write (the records' ``on_revision``, the files' ``on_ingest``, and
    the ``report`` event every saved version is told by, after its transaction)."""

    def revised(item: RecordItem) -> None:
        send_revision(daemon, item)

    def kept(item: FileItem) -> None:
        send_file(daemon, item)

    def heard(event: AppEvent) -> None:
        if event.get("type") == "report" and isinstance(event.get("space_id"), str):
            send_report(daemon, str(event["space_id"]))

    daemon.records.on_revision = revised
    daemon.files.on_ingest = kept
    daemon.events.listen(heard)
