"""The signed envelope (ADR 0066, ADR 0070): canonical JSON, one signature over its head, and a digest
that binds the body to it.

``check`` runs before anything of an envelope is read. It answers ``None`` when the envelope is whole
and signed by the key given, else the typed refusal; it never raises for what an envelope holds, however
broken. The reason is a sentence a person may be shown, so it names no mechanism.

A **husk** is an envelope without its ``body`` and ``salt``: what is left of it once the item it carried
was removed from the project. Its signature still proves its author and its place, and the salt that
went with the body keeps the digest from being guessed back into words.
"""

from __future__ import annotations

import hashlib
import json
import secrets
from typing import Any, cast

from nacl.exceptions import CryptoError
from nacl.signing import VerifyKey

from athena import clock
from athena.people import keys as keymod
from athena.people.wire import (
    CEREMONY,
    ENVELOPE_ID_PREFIX,
    ENVELOPE_MAX_BYTES,
    ENVELOPE_TYPES,
    SEQ_MAX,
    WIRE_VERSION,
    Envelope,
    EnvelopeType,
    Refusal,
    RefusalError,
)

_HEAD = ("v", "id", "type", "share_id", "author_fp", "seq", "created", "digest")
_WHOLE = frozenset((*_HEAD, "salt", "body", "sig"))
_HUSK = frozenset((*_HEAD, "sig"))
ID_MAX = 64
DEPTH_MAX = 32  # how deep a body may nest: past any real one, far inside the parser's own limit

#: What broken input makes Python raise while it is parsed, measured or hashed.
BROKEN = (ValueError, TypeError, KeyError, OverflowError, RecursionError, CryptoError)

REASONS: dict[RefusalError, str] = {
    "bad_signature": "This message could not be proven to come from who it says, so it was not read.",
    "unknown_member": "This message is from someone who is not in this project.",
    "wrong_project": "This message belongs to a different project.",
    "expired": "This invitation has run out.",
    "not_allowed": "This person is not allowed to do that in this project.",
    "too_large": "This message is too large to accept.",
    "closed": "This project is closed to new contributions.",
}
#: The HTTP status a refusal is answered with, by the loopback routes and the overlay inbox alike.
STATUS: dict[RefusalError, int] = {
    "bad_signature": 400,
    "unknown_member": 403,
    "wrong_project": 409,
    "expired": 410,
    "not_allowed": 403,
    "too_large": 413,
    "closed": 409,
}
MALFORMED = "malformed"


def refuse(error: RefusalError, detail: str | None = None) -> Refusal:
    out = Refusal(ok=False, error=error, reason=REASONS[error])
    if detail:
        out["detail"] = detail
    return out


def canonical(value: object) -> bytes:
    """Sorted keys, no whitespace, UTF-8: the one form anything is signed or hashed in."""
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode("utf-8")


def digest_of(salt: str, body: dict[str, object]) -> str:
    return hashlib.sha256(salt.encode("ascii") + canonical(body)).hexdigest()


def _head(env: dict[str, Any]) -> bytes:
    return canonical({k: env[k] for k in _HEAD})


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
    """One signed envelope authored by ``keys``."""
    salt = secrets.token_hex(16)
    env: dict[str, Any] = {
        "v": WIRE_VERSION,
        "id": envelope_id or clock.mint(ENVELOPE_ID_PREFIX),
        "type": type,
        "share_id": share_id,
        "author_fp": keys.fingerprint,
        "seq": seq,
        "created": created or clock.now_iso(),
        "digest": digest_of(salt, body),
        "salt": salt,
        "body": body,
    }
    env["sig"] = keys.sign(_head(env))
    return cast(Envelope, env)


def dump(env: Envelope) -> str:
    return json.dumps(env, separators=(",", ":"), ensure_ascii=False)


def husk(env: Envelope) -> Envelope:
    """The envelope without what it said."""
    return cast(Envelope, {k: v for k, v in env.items() if k not in ("body", "salt")})


def is_husk(env: Envelope) -> bool:
    return "body" not in env


def _shallow(value: object, left: int = DEPTH_MAX) -> bool:
    if isinstance(value, dict):
        return left > 0 and all(_shallow(v, left - 1) for v in value.values())
    if isinstance(value, list):
        return left > 0 and all(_shallow(v, left - 1) for v in value)
    return True


def shaped(env: object) -> bool:
    """Whether ``env`` has an envelope's fields, each of its type and within bounds. Nothing is proven
    yet: only its type, project and author are read, to find the key to prove it with."""
    if not isinstance(env, dict) or frozenset(env) not in (_WHOLE, _HUSK):
        return False
    texts = ("id", "share_id", "author_fp", "created", "digest", "sig")
    if not all(isinstance(env[k], str) and len(env[k]) <= 128 for k in texts) or len(env["id"]) > ID_MAX:
        return False
    if env["v"] != WIRE_VERSION or env["type"] not in ENVELOPE_TYPES:
        return False
    seq = env["seq"]
    if not isinstance(seq, int) or isinstance(seq, bool) or not 0 <= seq <= SEQ_MAX:
        return False
    if (seq == 0) != (env["type"] in CEREMONY):
        return False
    if "body" not in env:
        return env["type"] not in CEREMONY
    return isinstance(env["salt"], str) and len(env["salt"]) == 32 and isinstance(env["body"], dict)


def check(env: object, pub_b64: str) -> Refusal | None:
    """None when ``env`` is whole, small enough, and signed by ``pub_b64``, whose fingerprint is its
    author's; otherwise the refusal."""
    try:
        if not shaped(env):
            return refuse("bad_signature", MALFORMED)
        e = cast(dict[str, Any], env)
        if keymod.fingerprint_of(pub_b64) != e["author_fp"]:
            return refuse("bad_signature", "author key mismatch")
        VerifyKey(keymod.unb64(pub_b64)).verify(_head(e), keymod.unb64(e["sig"]))
        if "body" in e:
            if not _shallow(e["body"]):
                return refuse("bad_signature", MALFORMED)
            whole = canonical(e["body"])
            if len(whole) > ENVELOPE_MAX_BYTES:
                return refuse("too_large")
            if hashlib.sha256(e["salt"].encode("ascii") + whole).hexdigest() != e["digest"]:
                return refuse("bad_signature", "altered")
    except BROKEN:
        return refuse("bad_signature", MALFORMED)
    return None


def fits(body: dict[str, object]) -> bool:
    """Whether a body made here may travel as one envelope."""
    return len(canonical(body)) <= ENVELOPE_MAX_BYTES
