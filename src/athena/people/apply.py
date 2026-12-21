"""What the streams' envelopes do once they passed the door (ADR 0066): one handler per row of
``streams.STREAMS``, registered in ``inbound.HANDLERS``.

The door has already checked the signature, the author's standing and role, that the body names no
other project, and that the project still takes contributions. Each ``*_ok`` here checks only the
body's shape, before the log takes it; what the body says is checked when it is applied, and a body
that cannot take effect here is answered with ``not_allowed`` and its reason, which the door logs as
``refused`` in its place (its seq held) and passes on. Nothing here raises for it.

- ``record``: a revision of the author's, written ``by`` member with origin ``member`` and the author's
  fingerprint, keyed ``<fp8>:<key>`` so it never touches anyone else's record; its file references are
  read back as this copy names its files (``streams.local_refs``). Both of the records' rules apply to
  it (a second named source, stale evidence): a member is never the person. A kind this copy does not
  keep yet is added to the kinds it keeps, as the person's own choice would add it, so her record tools
  are offered there (a newcomer's copy starts with none).
- ``file``: the bytes, checked against their size and hash, kept among the project's files with an
  origin naming the member, and not sent on as this side's own.
- ``report``: the owner's version, kept read-only per share in ``people_reports``; never composed,
  recomposed or saved as this project's own report.
- ``request_note``: a ``request`` record authored by the member, ``open``. It calls no tool and files
  no card: Athena reads it through the records' door, as words from that person (ADR 0064), and acts
  on it only through the person's own cards.

On the owner's side each one taken is passed on to the other members as its author signed it
(``members.forward``).
"""

from __future__ import annotations

import binascii
import hashlib
import json
from collections.abc import Callable
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.contracts import RecordKind, RecordOrigin
from athena.errors import ApiError
from athena.people import members, streams
from athena.people.envelope import refuse
from athena.people.keys import unb64
from athena.people.wire import FILE_MAX_BYTES, Envelope, Refusal
from athena.records.kinds import KEY_MAX, NAMED_KEY
from athena.store import Store

if TYPE_CHECKING:
    from athena.people.inbound import Ctx, Scope

FILE_NAME_MAX = 255
TITLE_MAX = 300
QUALIFIER = 8  # the leading characters of an author's fingerprint their keys are qualified with
SHA256_HEX = 64


def qualifier(fp: str) -> str:
    return fp[:QUALIFIER]


def _origin(scope: Scope) -> RecordOrigin:
    return {"kind": "member", "ref": scope.author_fp}


def _name(store: Store, scope: Scope) -> str:
    found = members.member(store, scope.share_id, scope.author_fp)
    return str(found["name"]) if found is not None else ""


# --- shapes --------------------------------------------------------------------------------------------


def record_ok(body: dict[str, Any]) -> bool:
    return (
        {"kind", "body"} <= set(body) <= {"kind", "key", "body", "origin"}
        and isinstance(body["kind"], str)
        and isinstance(body["body"], dict)
        and ("key" not in body or (isinstance(body["key"], str) and 0 < len(body["key"]) <= KEY_MAX))
        and ("origin" not in body or isinstance(body["origin"], dict))
    )


def file_ok(body: dict[str, Any]) -> bool:
    return (
        set(body) == {"name", "sha256", "size", "data_b64"}
        and isinstance(body["name"], str)
        and 0 < len(body["name"]) <= FILE_NAME_MAX
        and isinstance(body["sha256"], str)
        and len(body["sha256"]) == SHA256_HEX
        and isinstance(body["size"], int)
        and not isinstance(body["size"], bool)
        and body["size"] >= 0
        and isinstance(body["data_b64"], str)
    )


def report_ok(body: dict[str, Any]) -> bool:
    return (
        set(body) == {"version", "title", "blocks"}
        and isinstance(body["version"], int)
        and not isinstance(body["version"], bool)
        and body["version"] >= 1
        and isinstance(body["title"], str)
        and len(body["title"]) <= TITLE_MAX
        and isinstance(body["blocks"], list)
        and all(isinstance(b, dict) for b in body["blocks"])
    )


def note_ok(body: dict[str, Any]) -> bool:
    return set(body) == {"text"} and isinstance(body["text"], str) and bool(body["text"].strip())


# --- what each does -------------------------------------------------------------------------------------


def on_record(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> Refusal | None:
    body = env["body"]
    kind = cast(RecordKind, body["kind"])
    if kind not in streams.TRAVELS:
        return refuse("not_allowed", "records of that kind are not shared")
    fields = streams.local_refs(store, scope.space_id, kind, dict(cast(dict[str, Any], body["body"])))
    if isinstance(fields, str):
        return refuse("not_allowed", fields)
    if kind in NAMED_KEY and "key" in body:
        fields["key"] = body["key"]
    if (refused := _keep(ctx, scope, kind, fields)) is not None:
        return refused
    members.forward(store, env, scope.author_fp)
    return None


def _keep(ctx: Ctx, scope: Scope, kind: RecordKind, fields: dict[str, Any]) -> Refusal | None:
    """Write a member's revision, and keep its kind in this copy when it did not yet (the store's
    ``set_kinds``, the call the person's own choice of kinds makes)."""
    records = ctx.daemon.records
    try:
        records.put(
            scope.space_id, kind, fields, "member", _origin(scope), qualifier=qualifier(scope.author_fp)
        )
    except ApiError as e:
        return refuse("not_allowed", e.reason)
    kept = records.kinds(scope.space_id)
    if kind not in kept:
        records.set_kinds(scope.space_id, {"kinds": [*kept, kind]})
    return None


def on_file(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> Refusal | None:
    body = env["body"]
    try:
        data = unb64(str(body["data_b64"]))
    except (ValueError, binascii.Error):
        return refuse("not_allowed", "the file's contents could not be read")
    if len(data) > FILE_MAX_BYTES:
        return refuse("too_large")
    if len(data) != body["size"] or hashlib.sha256(data).hexdigest() != body["sha256"]:
        return refuse("not_allowed", "the file's contents are not the file it names")
    files = ctx.daemon.files
    try:
        staged = files.incoming(scope.space_id) / clock.mint("ppl_")
        staged.write_bytes(data)
        files.ingest(
            scope.space_id, staged, str(body["name"]), f"shared by {_name(store, scope)}", tell=False
        )
    except ApiError as e:
        return refuse("not_allowed", e.reason)
    except OSError as e:
        return refuse("not_allowed", f"the file could not be kept ({type(e).__name__})")
    members.forward(store, env, scope.author_fp)
    return None


def on_report(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> Refusal | None:
    if scope.author_role != "owner":  # the door refused it already; this is not a member's to send
        return refuse("not_allowed")
    body = env["body"]
    store.run(
        "INSERT OR IGNORE INTO people_reports (share_id, version, title, blocks, received) "
        "VALUES (?, ?, ?, ?, ?)",
        (
            scope.share_id,
            body["version"],
            body["title"],
            json.dumps(body["blocks"], ensure_ascii=False),
            clock.now_iso(),
        ),
    )
    return None


def on_note(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> Refusal | None:
    fields = streams.note_request(env, _name(store, scope))
    if (refused := _keep(ctx, scope, "request", fields)) is not None:
        return refused
    members.forward(store, env, scope.author_fp)
    return None


Apply = Callable[[Store, "Ctx", Envelope, "Scope"], "Refusal | None"]

#: Each stream's handler and the shape its body must have, by envelope type (one per ``STREAMS`` row).
HANDLERS: dict[str, tuple[Apply, Callable[[dict[str, Any]], bool]]] = {
    "record": (on_record, record_ok),
    "file": (on_file, file_ok),
    "report": (on_report, report_ok),
    "request_note": (on_note, note_ok),
}


def received_reports(store: Store, share_id: str) -> list[dict[str, Any]]:
    """The owner's report versions this side was sent, newest first, as they came: to be read only."""
    rows = store.query(
        "SELECT version, title, blocks, received FROM people_reports WHERE share_id = ? "
        "ORDER BY version DESC",
        (share_id,),
    )
    return [
        {
            "version": int(r["version"]),
            "title": str(r["title"]),
            "blocks": json.loads(r["blocks"]),
            "received": str(r["received"]),
        }
        for r in rows
    ]
