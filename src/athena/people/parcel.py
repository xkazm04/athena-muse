"""The parcel (ADR 0070): what one person's Athena hands another's, and how it is wrapped.

Inside: a magic, the length of a JSON object (``wire.Parcel``), that object, then the raw bytes of the
file pieces it names. The sender signs the object, which names the receiver and the hash of the raw
bytes. Outside: a sealed box to the receiver's key. So whoever carries a parcel (a mail server, a
shared folder, a USB stick) reads nothing in it, not even whose it is, and can only lose it or bring it
twice, and both are harmless.

A **bundle** is a file of parcels for any number of people. It does not say for whom: a reader tries
each parcel with its own key, and one that does not open is someone else's.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any, cast

from nacl.exceptions import CryptoError
from nacl.signing import VerifyKey

from athena import clock
from athena.people import envelope
from athena.people.envelope import BROKEN, canonical
from athena.people.keys import Keys, seal_for, unb64
from athena.people.roster import reach_ok
from athena.people.wire import FILE_MAX_BYTES, SEQ_MAX, WIRE_VERSION, Envelope, Parcel

MAGIC = b"AP2\n"
BUNDLE_MAGIC = b"ATHENA-PEOPLE 2\n"
PEOPLE_MAX = 1000  # authors one parcel may speak of
_NEEDED = frozenset(
    {
        "v",
        "share_id",
        "sender",
        "to",
        "made",
        "have",
        "want",
        "envelopes",
        "refused",
        "pieces",
        "bytes",
        "sig",
    }
)
_OPTIONAL = frozenset({"ids", "notice", "accept", "reach"})


class BundleError(ValueError):
    """The file is not a bundle; the text is fit to show."""


def seal(
    keys: Keys,
    to_fp: str,
    to_pub: str,
    share_id: str,
    *,
    have: dict[str, tuple[int, str]],
    want: list[tuple[str, int]],
    envelopes: list[Envelope],
    refused: list[str],
    pieces: list[tuple[str, int, bytes]],
    extra: dict[str, Any],
) -> bytes:
    raw = b"".join(data for _, _, data in pieces)
    made: dict[str, Any] = {
        "v": WIRE_VERSION,
        "share_id": share_id,
        "sender": keys.fingerprint,
        "to": to_fp,
        "made": clock.now_iso(),
        "have": have,
        "want": want,
        "envelopes": envelopes,
        "refused": refused,
        "pieces": [(sha, at, len(data)) for sha, at, data in pieces],
        "bytes": hashlib.sha256(raw).hexdigest(),
        **extra,
    }
    made["sig"] = keys.sign(canonical(made))
    text = canonical(made)
    return seal_for(to_pub, b"".join((MAGIC, len(text).to_bytes(4, "big"), text, raw)))


def unseal(keys: Keys, sealed: bytes) -> tuple[Parcel, bytes] | None:
    """The parcel and its raw bytes, when it was sealed for this install and is in shape; None for
    someone else's or a broken one. It is not proven to be its sender's yet (``proven``)."""
    try:
        whole = keys.unseal(sealed)
        if whole[:4] != MAGIC:
            return None
        end = 8 + int.from_bytes(whole[4:8], "big")
        parcel, raw = json.loads(whole[8:end]), whole[end:]
        return (cast(Parcel, parcel), raw) if _shaped(parcel, raw, keys.fingerprint) else None
    except BROKEN:
        return None


def _is(value: object, low: int, high: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def hex_ok(value: object, length: int) -> bool:
    return isinstance(value, str) and len(value) == length and set(value) <= set("0123456789abcdef")


def _row(value: object, length: int) -> bool:
    return isinstance(value, list) and len(value) == length


def _shaped(p: Any, raw: bytes, me: str) -> bool:
    if not isinstance(p, dict) or not _NEEDED <= set(p) <= _NEEDED | _OPTIONAL:
        return False
    if p["v"] != WIRE_VERSION or p["to"] != me or not hex_ok(p["sender"], 64):
        return False
    if not all(isinstance(p[k], str) and len(p[k]) <= 128 for k in ("share_id", "made", "sig")):
        return False
    have, want, pieces, ids = p["have"], p["want"], p["pieces"], p.get("ids", {})
    return (
        isinstance(have, dict)
        and len(have) <= PEOPLE_MAX
        and all(
            hex_ok(k, 64) and _row(v, 2) and _is(v[0], 0, SEQ_MAX) and hex_ok(v[1], 16)
            for k, v in have.items()
        )
        and isinstance(want, list)
        and all(_row(w, 2) and hex_ok(w[0], 64) and _is(w[1], 0, FILE_MAX_BYTES) for w in want)
        and isinstance(ids, dict)
        and all(
            hex_ok(k, 64) and isinstance(v, list) and all(isinstance(t, str) for t in v)
            for k, v in ids.items()
        )
        and isinstance(p["envelopes"], list)
        and isinstance(p["refused"], list)
        and all(isinstance(r, str) for r in p["refused"])
        and isinstance(pieces, list)
        and all(
            _row(x, 3) and hex_ok(x[0], 64) and _is(x[1], 0, FILE_MAX_BYTES) and _is(x[2], 0, len(raw))
            for x in pieces
        )
        and sum(x[2] for x in pieces) == len(raw)
        and ("reach" not in p or reach_ok(p["reach"]))
    )


def proven(parcel: Parcel, raw: bytes, pub: str) -> bool:
    """Whether ``pub``'s holder made this parcel, raw bytes included."""
    try:
        VerifyKey(unb64(pub)).verify(
            canonical({k: v for k, v in parcel.items() if k != "sig"}), unb64(parcel["sig"])
        )
    except (*BROKEN, CryptoError):
        return False
    return hashlib.sha256(raw).hexdigest() == parcel["bytes"]


# --- the bundle file --------------------------------------------------------------------------------------


def bundle(parcels: list[bytes]) -> bytes:
    return BUNDLE_MAGIC + b"".join(len(p).to_bytes(4, "big") + p for p in parcels)


def unbundle(raw: bytes) -> list[bytes]:
    if not raw.startswith(BUNDLE_MAGIC):
        raise BundleError("This file is not a bundle this version can read.")
    out: list[bytes] = []
    at = len(BUNDLE_MAGIC)
    while at < len(raw):
        size = int.from_bytes(raw[at : at + 4], "big")
        at += 4
        if size == 0 or at + size > len(raw):
            raise BundleError("This bundle is cut short, so nothing in it was read. Ask for it again.")
        out.append(raw[at : at + size])
        at += size
    return out


def invitation_file(env: Envelope) -> bytes:
    """An invitation as a file: plain, since it is for whoever it is given to, and holds no key."""
    return (envelope.dump(env) + "\n").encode("utf-8")


def read_invitation(raw: bytes) -> dict[str, Any] | None:
    """The invitation a file holds, unproven; None when it holds none."""
    try:
        found = json.loads(raw.decode("utf-8"))
    except BROKEN:
        return None
    return found if isinstance(found, dict) and found.get("type") == "invite" else None
