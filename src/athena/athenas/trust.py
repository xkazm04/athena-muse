"""Whose code may run (ADR 0192). Code runs only when the owner of the app signed exactly these files.

A signature (`signature.json`) names the key it was made with and every file of the package with its SHA-256,
the manifest included, and is an Ed25519 signature over just that. It counts only by a key in `PINNED`, which
is a list in this file and nowhere else: no setting, no variable of the computer and no file can add to it. A
test hands its own key over as an argument.

`PINNED` is empty: the owner has not made a key yet (`scripts/athenas/sign.py key`). Until one stands here
every package with a program is refused, and so is every signature.

**Where a body written on this computer will join** (`own_code`, package C2): not here and not through
`package.read`, which is the door for what comes from outside and knows two answers only, `signed` and
`pictures`. It needs a door of its own that is handed the files by the part of the daemon that had them
written, and a record beside her on this computer (`store.Kept`) of their hashes; then `store.Shelved.trust`
says `own_code`, and `shelf.package` and `shelf.send` have to refuse her.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Collection, Mapping
from typing import Any

from nacl import signing
from nacl.exceptions import CryptoError

from athena.athenas.refused import Refused
from athena.athenas.strict import json_of, keys_of
from athena.people.envelope import canonical
from athena.people.keys import b64, unb64

#: The public keys that may sign, as `sign.py key` prints them.
PINNED: tuple[str, ...] = ()

SIGNATURE = "signature.json"
FORMAT = "athena-signature/1"
TEXT_MAX = 64 * 1024
_HASH = re.compile(r"[0-9a-f]{64}")
_KEY = re.compile(r"[A-Za-z0-9_-]{43}")
_SIGN = re.compile(r"[A-Za-z0-9_-]{86}")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def seal(body: dict[str, Any], key: signing.SigningKey) -> dict[str, Any]:
    """`body` with the key it is signed by and the signature over both."""
    whole = {**body, "key": b64(bytes(key.verify_key))}
    return {**whole, "signature": b64(key.sign(canonical(whole)).signature)}


def sealed_by(said: Mapping[str, Any], pinned: Collection[str]) -> None:
    """Refused unless a pinned key signed everything `said` says."""
    key, sign = said.get("key"), said.get("signature")
    if not isinstance(key, str) or not isinstance(sign, str) or not _KEY.fullmatch(key):
        raise Refused("signature")
    if key not in pinned:
        raise Refused("signer")
    if not _SIGN.fullmatch(sign):
        raise Refused("signature")
    body = {k: v for k, v in said.items() if k != "signature"}
    try:
        signing.VerifyKey(unb64(key)).verify(canonical(body), unb64(sign))
    except (CryptoError, ValueError, RecursionError):
        raise Refused("signature") from None


def signed(hashes: Mapping[str, str], key: signing.SigningKey) -> bytes:
    """`signature.json` for files with these hashes."""
    said = seal({"format": FORMAT, "files": dict(hashes)}, key)
    return (json.dumps(said, indent=1, sort_keys=True) + "\n").encode("ascii")


def check(raw: bytes, hashes: Mapping[str, str], pinned: Collection[str]) -> None:
    """Refused unless `raw` is a pinned key's signature over exactly these files."""
    said = keys_of(json_of(raw, TEXT_MAX), ("format", "files", "key", "signature"))
    if said["format"] != FORMAT:
        raise Refused("signature")
    sealed_by(said, pinned)
    if said["files"] != dict(hashes):
        raise Refused("signature")


def is_hash(value: object) -> bool:
    return isinstance(value, str) and _HASH.fullmatch(value) is not None
