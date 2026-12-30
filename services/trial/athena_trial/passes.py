"""The way in: one-time codes, passes, and the signature every call of the app carries.

The store keeps fingerprints only, made with a key of their own (HMAC-SHA256): of a pass, a code, a
Google account's number, an address that typed a wrong code. Nobody who reads the store can use one, or
find out whose it is by trying numbers."""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import ipaddress
import re
import secrets
from collections.abc import Mapping
from dataclasses import dataclass

from nacl import exceptions, signing

from athena_trial import clock
from athena_trial.contract import CLOCK_SKEW_S, CODE_LENGTH, CODE_LETTERS, redeem_text, signed_text
from athena_trial.refusal import Refuse
from athena_trial.secret import Secret
from athena_trial.settings import Settings
from athena_trial.store import Doc, Tx

#: Bytes of a pass, and of `athena-once`.
PASS_BYTES, ONCE_BYTES = 32, 16


def b64(raw: bytes) -> str:
    """base64url without padding, the wire's form."""
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def unb64(text: str, size: int) -> bytes | None:
    """The bytes a caller wrote, or None when they are not `size` bytes in exactly that writing."""
    try:
        raw = base64.b64decode(text + "=" * (-len(text) % 4), altchars=b"-_", validate=True)
    except (binascii.Error, ValueError):
        return None
    return raw if len(raw) == size and b64(raw) == text else None


@dataclass(frozen=True)
class Fingerprints:
    key: Secret

    def of(self, what: str, text: str) -> str:
        said = f"{what}\n{text}".encode("utf-8", "replace")
        return hmac.new(self.key.open().encode(), said, hashlib.sha256).hexdigest()

    def person(self, google_number: str) -> str:
        return self.of("google", google_number)

    def door(self, address: str) -> str:
        """An address's door. Of IPv6 a whole /64 is one: that much belongs to a single line."""
        try:
            at = ipaddress.ip_address(address)
            if isinstance(at, ipaddress.IPv6Address):
                mapped = at.ipv4_mapped
                at_text = str(mapped or ipaddress.ip_network((at, 64), strict=False).network_address)
            else:
                at_text = str(at)
        except ValueError:
            at_text = address
        return self.of("door", at_text)


# -- a call of the app -------------------------------------------------------------------------------


@dataclass(frozen=True)
class Shown:
    """What a call shows of its pass. Nothing of it is proven before `prove`."""

    fingerprint: str
    time: str
    once: str
    signature: bytes


def shown(headers: Mapping[str, str], fingerprints: Fingerprints, now: float) -> Shown:
    kind, _, text = headers.get("authorization", "").partition(" ")
    if kind.lower() != "bearer" or unb64(text, PASS_BYTES) is None:
        raise Refuse("pass_unknown")
    time, once = headers.get("athena-time", ""), headers.get("athena-once", "")
    signature = unb64(headers.get("athena-signature", ""), 64)
    at = clock.seconds(time)
    if at is None or abs(now - at) > CLOCK_SKEW_S or unb64(once, ONCE_BYTES) is None or signature is None:
        raise Refuse("signature_wrong")
    return Shown(fingerprints.of("pass", text), time, once, signature)


def holder(tx: Tx, call: Shown) -> Doc:
    """The pass's own document: whose it is and the public key it was given to."""
    held = tx.get("passes", call.fingerprint)
    if held is None:
        raise Refuse("pass_unknown")
    return held


def verified(public_key: str, message: bytes, signature: bytes) -> bool:
    raw = unb64(public_key, 32)
    if raw is None or len(signature) != 64:
        return False
    try:
        signing.VerifyKey(raw).verify(message, signature)
    except (exceptions.CryptoError, ValueError):
        return False
    return True


def prove(held: Doc, call: Shown, method: str, path: str, body: bytes) -> None:
    said = signed_text(method, path, call.time, call.once, hashlib.sha256(body).hexdigest())
    if not verified(str(held["public_key"]), said, call.signature):
        raise Refuse("signature_wrong")


def admit(tx: Tx, call: Shown, public_key: str, now: float) -> str:
    """Takes a proven call in, once: the person it is from. In the transaction of what the call does, so
    that a pass replaced or a call repeated in between is seen."""
    held = holder(tx, call)
    if held["public_key"] != public_key:
        raise Refuse("pass_unknown")
    key = hashlib.sha256(f"{call.fingerprint}\n{call.once}".encode()).hexdigest()
    before = tx.get("once", key)
    if before is not None and before["until"] >= now:
        raise Refuse("signature_wrong")
    tx.put("once", key, {"until": int(now) + 2 * CLOCK_SKEW_S + 1})
    return str(held["person"])


# -- codes -------------------------------------------------------------------------------------------

_CHALLENGE = re.compile(r"[A-Za-z0-9_-]{43}")
_VERIFIER = re.compile(r"[A-Za-z0-9._~-]{43,128}")


def new_code() -> str:
    letters = "".join(secrets.choice(CODE_LETTERS) for _ in range(CODE_LENGTH))
    return f"{letters[: CODE_LENGTH // 2]}-{letters[CODE_LENGTH // 2 :]}"


def plain(code: str) -> str:
    """A code as somebody may type it: small letters, spaces and the dash make no difference."""
    return re.sub(r"[\s-]", "", code).upper()


def challenge_ok(challenge: str) -> bool:
    return bool(_CHALLENGE.fullmatch(challenge))


def keep_code(
    tx: Tx, settings: Settings, person_id: str, fingerprint: str, challenge: str, now: float
) -> int:
    """A new code for a person who may have a pass; their code before it ends. Answers until when."""
    person = tx.get("people", person_id)
    if person is None or person["state"] == "waiting":
        raise Refuse("not_invited")
    if person["state"] == "stopped":
        raise Refuse("stopped")
    if person.get("code"):
        tx.drop("codes", person["code"])
    until = int(now) + settings.code_s
    tx.put("codes", fingerprint, {"person": person_id, "until": until, "challenge": challenge})
    person["code"] = fingerprint
    tx.put("people", person_id, person)
    return until


def fits(code: Doc, verifier: str) -> bool:
    """PKCE (RFC 7636, S256). A verifier for a code made without a challenge does not fit either: somebody
    slipped their own code into another person's sign-in (RFC 9700, 2.1.1)."""
    challenge = code.get("challenge", "")
    if not challenge:
        return not verifier
    if not _VERIFIER.fullmatch(verifier):
        return False
    return hmac.compare_digest(b64(hashlib.sha256(verifier.encode()).digest()), challenge)


def redeem_signed(code: str, public_key: str, signature: str) -> None:
    raw = unb64(signature, 64)
    if raw is None or not verified(public_key, redeem_text(code, public_key), raw):
        raise Refuse("signature_wrong")


def door_open(tx: Tx, door: str, now: float) -> None:
    held = tx.get("doors", door)
    if held is not None and held["closed"] > now:
        raise Refuse("too_many_tries", retry_after=int(held["closed"] - now) + 1)


def wrong_try(tx: Tx, settings: Settings, door: str, now: float) -> None:
    held = tx.get("doors", door) or {"wrong": [], "closed": 0}
    wrong = [t for t in held["wrong"] if t > now - settings.door_s] + [int(now)]
    closed = 0
    if len(wrong) >= settings.wrong_tries:
        closed, wrong = int(now) + settings.door_s, []
    tx.put("doors", door, {"wrong": wrong, "closed": closed, "until": int(now) + settings.door_s})
