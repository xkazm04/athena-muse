"""The signed envelope (ADR 0066): canonical JSON, one signature over everything but ``sig``.

``verify`` runs before anything of an envelope is read. It answers ``None`` when the envelope is
whole and signed by the key given, else the typed refusal; the reason is a sentence a person may be
shown, so it names no mechanism.
"""

from __future__ import annotations

import json
from typing import Any, cast

from nacl.exceptions import BadSignatureError
from nacl.signing import VerifyKey

from athena import clock
from athena.people import keys as keymod
from athena.people.wire import (
    ENVELOPE_ID_PREFIX,
    ENVELOPE_MAX_BYTES,
    ENVELOPE_TYPES,
    WIRE_VERSION,
    Envelope,
    EnvelopeType,
    Refusal,
    RefusalError,
)

_FIELDS = ("v", "id", "type", "share_id", "author_fp", "seq", "created", "body", "sig")

REASONS: dict[RefusalError, str] = {
    "bad_signature": "This message could not be proven to come from who it says, so it was not read.",
    "unknown_member": "This message is from someone who is not in this project.",
    "wrong_project": "This message belongs to a different project.",
    "replayed": "This message was already received, so it was set aside.",
    "expired": "This invitation has run out.",
    "not_allowed": "This person is not allowed to do that in this project.",
    "too_large": "This message is too large to accept.",
    "closed": "This project is closed to new contributions.",
}
#: The HTTP status a refusal is answered with, by the loopback routes and the overlay inbox alike: a
#: message that is not whole or not proven 400, one the sender may not send 403, one that does not fit
#: this copy now (another project, already here, closed) 409, an invitation run out 410, too large 413.
STATUS: dict[RefusalError, int] = {
    "bad_signature": 400,
    "unknown_member": 403,
    "wrong_project": 409,
    "replayed": 409,
    "expired": 410,
    "not_allowed": 403,
    "too_large": 413,
    "closed": 409,
}


def refuse(error: RefusalError, detail: str | None = None) -> Refusal:
    out = Refusal(ok=False, error=error, reason=REASONS[error])
    if detail:
        out["detail"] = detail
    return out


def canonical(env: dict[str, Any] | Envelope) -> bytes:
    """The bytes that are signed: the envelope without ``sig``, sorted keys, no whitespace, UTF-8."""
    bare = {k: v for k, v in env.items() if k != "sig"}
    return json.dumps(bare, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def make(
    keys: keymod.Keys,
    *,
    type: EnvelopeType,
    share_id: str,
    seq: int,
    body: dict[str, object],
    envelope_id: str | None = None,
    created: str | None = None,
) -> Envelope:
    """One signed envelope authored by ``keys``. ``seq`` comes from the outbox."""
    bare: dict[str, Any] = {
        "v": WIRE_VERSION,
        "id": envelope_id or clock.mint(ENVELOPE_ID_PREFIX),
        "type": type,
        "share_id": share_id,
        "author_fp": keys.fingerprint,
        "seq": seq,
        "created": created or clock.now_iso(),
        "body": body,
    }
    bare["sig"] = keys.sign(canonical(bare))
    return cast(Envelope, bare)


def size_of(env: dict[str, Any] | Envelope) -> int:
    return len(json.dumps(env, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))


def check_size(env: dict[str, Any] | Envelope) -> Refusal | None:
    if size_of(env) > ENVELOPE_MAX_BYTES:
        return refuse("too_large")
    return None


def _shaped(env: object) -> bool:
    if not isinstance(env, dict) or set(env) != set(_FIELDS):
        return False
    return (
        env["v"] == WIRE_VERSION
        and env["type"] in ENVELOPE_TYPES
        and all(isinstance(env[k], str) for k in ("id", "share_id", "author_fp", "created", "sig"))
        and isinstance(env["seq"], int)
        and not isinstance(env["seq"], bool)
        and isinstance(env["body"], dict)
    )


def shaped(env: object) -> bool:
    """Whether ``env`` has exactly the envelope's fields, each of its type. Nothing is verified: the
    door reads ``type``, ``share_id`` and ``author_fp`` only to find the key to verify with."""
    return _shaped(env)


def verify(env: object, pub_b64: str) -> Refusal | None:
    """None when ``env`` is whole, small enough, and signed by ``pub_b64`` whose fingerprint is its
    author's; otherwise the refusal. Nothing of the body is read."""
    if not _shaped(env):
        return refuse("bad_signature", "malformed")
    e = cast(dict[str, Any], env)
    if (big := check_size(e)) is not None:
        return big
    try:
        if keymod.fingerprint_of(pub_b64) != e["author_fp"]:
            return refuse("bad_signature", "author key mismatch")
        VerifyKey(keymod.unb64(pub_b64)).verify(canonical(e), keymod.unb64(e["sig"]))
    except (BadSignatureError, ValueError, TypeError):
        return refuse("bad_signature")
    return None
