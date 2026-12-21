"""One Ed25519 signing key per install (ADR 0066), minted on first use and sealed like a peer token.

The seed is sealed through :mod:`athena.connectors.seal` (DPAPI on Windows) under
``<data_dir>/people/sealed``; with no data directory it is kept in the process only. It is never in
the database, an export, a log line or a return value: ``Keys`` exposes the public key, the
fingerprint, the short code, ``sign`` and ``unseal``, and nothing that reads the seed back.

The same key opens what others seal for this install (ADR 0070): a parcel is a libsodium sealed box to
the Curve25519 form of its receiver's signing key, so no second key has to be exchanged or read aloud.
"""

from __future__ import annotations

import base64
import hashlib
from pathlib import Path

from nacl.public import SealedBox
from nacl.signing import SigningKey, VerifyKey

from athena.connectors.seal import MemorySeal, SealPort, select_seal
from athena.people.wire import FINGERPRINT_CODE_GROUPS

SEAL_NAME = "people.signing"


def b64(raw: bytes) -> str:
    """base64url without padding, the wire's form."""
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def fingerprint_of(public_b64: str) -> str:
    """Hex SHA-256 of the raw public key."""
    return hashlib.sha256(unb64(public_b64)).hexdigest()


def seal_for(public_b64: str, data: bytes) -> bytes:
    """``data`` sealed so only the holder of ``public_b64``'s signing key can read it."""
    return SealedBox(VerifyKey(unb64(public_b64)).to_curve25519_public_key()).encrypt(data)


def code_of(fp: str) -> str:
    """The short code to read aloud: base32 of the digest's leading bytes, ``FINGERPRINT_CODE_GROUPS``
    groups of two characters, dash-separated (eight groups are 80 bits)."""
    chars = FINGERPRINT_CODE_GROUPS * 2
    text = base64.b32encode(bytes.fromhex(fp)[: chars * 5 // 8]).decode("ascii")[:chars]
    return "-".join(text[i : i + 2] for i in range(0, chars, 2))


class Keys:
    """The install's signing key. The seed stays inside; ``repr`` shows only the fingerprint."""

    def __init__(self, seed: bytes) -> None:
        self.__key = SigningKey(seed)
        self.public_b64 = b64(bytes(self.__key.verify_key))
        self.fingerprint = fingerprint_of(self.public_b64)

    @property
    def code(self) -> str:
        return code_of(self.fingerprint)

    def sign(self, data: bytes) -> str:
        """Ed25519 signature over ``data``, base64url without padding."""
        return b64(self.__key.sign(data).signature)

    def unseal(self, sealed: bytes) -> bytes:
        """What was sealed for this install; ``CryptoError`` when it was sealed for someone else or
        altered."""
        return SealedBox(self.__key.to_curve25519_private_key()).decrypt(sealed)

    def __repr__(self) -> str:
        return f"Keys(fp={self.fingerprint[:8]})"


def load_or_mint(data_dir: Path | None, *, seal: SealPort | None = None) -> Keys:
    """The install's key: unsealed when there is one, else minted and sealed. A key that cannot be
    sealed (no seal can work here) raises ``SealUnavailable`` rather than living unsealed."""
    if seal is None:
        seal = MemorySeal() if data_dir is None else select_seal(Path(data_dir) / "people" / "sealed")
    held = seal.unseal(SEAL_NAME)
    if held:
        return Keys(unb64(held))
    seed = SigningKey.generate().encode()
    seal.seal(SEAL_NAME, b64(seed))
    return Keys(seed)
