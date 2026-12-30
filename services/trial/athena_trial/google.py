"""Who is signed in: a Firebase ID token of a Google account, checked here.

The checks are those Firebase names for a service without its library
(https://firebase.google.com/docs/auth/admin/verify-id-tokens, read 30 December 2026): RS256 by one of
Google's published keys, audience and issuer of our project, times, a subject; and beyond them that the
sign-in was with Google and the address is verified.

The signature is checked with whole numbers and no library. That is safe for checking alone: nothing here
is secret, and the padded digest is built whole and compared whole, never parsed."""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from athena_trial.refusal import Refuse

#: The keys of `securetoken@system.gserviceaccount.com`, as JSON Web Keys.
CERTS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
#: How far Google's clock and ours may differ, in seconds.
LEEWAY_S = 60
#: The keys are asked for again no sooner than this, however many unknown key names arrive.
ASK_AGAIN_S = 60
#: The largest token looked at; a real one has about a thousand characters.
TOKEN_CHARS = 8_192
_SHA256 = bytes.fromhex("3031300d060960864801650304020105000420")


@dataclass(frozen=True)
class Person:
    """A signed-in Google account: its number, which never changes, and its address."""

    number: str
    email: str


class SignIn(Protocol):
    async def person(self, token: str) -> Person:
        """Whose token this is; raises `Refuse("sign_in")` when it does not hold."""


def _part(text: str) -> bytes:
    return base64.b64decode(text + "=" * (-len(text) % 4), altchars=b"-_", validate=True)


def signed_by(modulus: int, exponent: int, message: bytes, signature: bytes) -> bool:
    """RSASSA-PKCS1-v1_5 with SHA-256 (RFC 8017, 8.2.2)."""
    size = (modulus.bit_length() + 7) // 8
    number = int.from_bytes(signature, "big")
    if size < 256 or len(signature) != size or number >= modulus:
        return False
    digest = _SHA256 + hashlib.sha256(message).digest()
    whole = b"\x00\x01" + b"\xff" * (size - len(digest) - 3) + b"\x00" + digest
    return pow(number, exponent, modulus).to_bytes(size, "big") == whole


class GoogleSignIn:
    def __init__(self, project: str, http: httpx.AsyncClient, now: Callable[[], float] = time.time) -> None:
        self._project = project
        self._http = http
        self._now = now
        self._keys: dict[str, tuple[int, int]] = {}
        self._until = 0.0
        self._asked = float("-inf")

    async def person(self, token: str) -> Person:
        try:
            if len(token) > TOKEN_CHARS:
                raise ValueError
            head, body, signature = token.split(".")
            header, claims = json.loads(_part(head)), json.loads(_part(body))
            signed = _part(signature)
            if header["alg"] != "RS256":
                raise ValueError
            key = await self._key(str(header["kid"]))
            if key is None or not signed_by(*key, f"{head}.{body}".encode(), signed):
                raise ValueError
            return self._holds(claims)
        except (ValueError, KeyError, TypeError, AttributeError, IndexError, RecursionError, binascii.Error):
            raise Refuse("sign_in") from None

    def _holds(self, claims: dict[str, Any]) -> Person:
        now = self._now()
        if (
            claims["aud"] != self._project
            or claims["iss"] != f"https://securetoken.google.com/{self._project}"
            or not isinstance(claims["sub"], str)
            or not claims["sub"]
            or not now - LEEWAY_S < int(claims["exp"])
            or not int(claims["iat"]) <= now + LEEWAY_S
            or not int(claims["auth_time"]) <= now + LEEWAY_S
            or claims["email_verified"] is not True
            or claims["firebase"]["sign_in_provider"] != "google.com"
        ):
            raise ValueError
        # Google's own number and not Firebase's `sub`, which is new when a sign-in is deleted and made again
        number, email = claims["firebase"]["identities"]["google.com"][0], claims["email"]
        if not isinstance(number, str) or not number or not isinstance(email, str) or not email:
            raise ValueError
        return Person(number, email.strip().lower())

    async def _key(self, name: str) -> tuple[int, int] | None:
        now = self._now()
        stale = now >= self._until
        if (stale or name not in self._keys) and now >= self._asked + ASK_AGAIN_S:
            self._asked = now
            try:
                answer = await self._http.get(CERTS)
                answer.raise_for_status()
                self._keys = {
                    str(k["kid"]): (
                        int.from_bytes(_part(k["n"]), "big"),
                        int.from_bytes(_part(k["e"]), "big"),
                    )
                    for k in answer.json()["keys"]
                    if k.get("kty") == "RSA"
                }
                age = re.search(r"max-age=(\d+)", answer.headers.get("cache-control", ""))
                self._until = now + max(int(age.group(1)) if age else 0, ASK_AGAIN_S)
                stale = False
            except (httpx.HTTPError, ValueError, KeyError, TypeError):
                self._asked = float("-inf") if stale else now
        if stale:  # an old key may be one Google has taken back
            raise Refuse("paused", "Google's keys cannot be read just now, so nobody can be signed in.")
        return self._keys.get(name)


class FakeSignIn:
    """For tests and for a try on one computer: `fake:somebody@example.com` is that person."""

    async def person(self, token: str) -> Person:
        kind, _, email = token.partition(":")
        if kind != "fake" or not re.fullmatch(r"[^@\s]+@[^@\s]+", email):
            raise Refuse("sign_in")
        return Person(f"number of {email.lower()}", email.lower())
