"""The trial's pass and the key pair it was given to, at rest: one value, sealed as a model key is
(`keys.py`, ADR 0033), so the two are always a pair. The key pair is the trial's alone and not the one
people share projects with (`people/keys.py`): our service never learns that one.

They leave this module only inside `Held`, which signs with the one and sends the other. They are in no table,
no export, no log line and no environment, so no program Athena starts is handed them."""

from __future__ import annotations

import json
from pathlib import Path

from nacl import signing

from athena.connectors.seal import MemorySeal, SealPort, SealUnavailable, select_seal
from athena.keys import SEAL_DIR
from athena.trial import wire

SEAL_NAME = "trial.pass"


class NoSeal(Exception):
    """This computer has no safe place to keep a pass."""


class Held:
    """A pass and its key pair, in use. `repr` shows neither."""

    def __init__(self, pass_: str, seed: bytes) -> None:
        self.__pass, self.__key = pass_, signing.SigningKey(seed)

    def headers(self, method: str, path: str, body: bytes = b"") -> dict[str, str]:
        """What signs one call in: the pass, the time, a number used once, and the signature over all of the
        call. Made anew for every call, a repeated one too."""
        time, once = wire.now(), wire.new_once()
        text = wire.signed_text(method, path, time, once, wire.digest(body))
        return {
            "authorization": f"Bearer {self.__pass}",
            "athena-time": time,
            "athena-once": once,
            "athena-signature": wire.b64(self.__key.sign(text).signature),
        }

    def __repr__(self) -> str:
        return "Held(pass=***, key=***)"


class NewKey:
    """A key pair made for one exchange. It is kept only with the pass that came for it."""

    def __init__(self) -> None:
        self.__key = signing.SigningKey.generate()
        self.public = wire.b64(bytes(self.__key.verify_key))

    def redeem(self, code: str) -> str:
        """The signature that shows our service who holds the private half."""
        return wire.b64(self.__key.sign(wire.redeem_text(code, self.public)).signature)

    def sealed_with(self, pass_: str) -> str:
        return json.dumps({"pass": pass_, "seed": self.__key.encode().hex()})

    def __repr__(self) -> str:
        return "NewKey(***)"


class Custody:
    def __init__(self, data_dir: Path | None, *, seal: SealPort | None = None) -> None:
        """`seal` replaces the platform's choice (tests). With no data folder it is kept in memory."""
        self._seal: SealPort | None = seal
        if seal is None:
            try:
                self._seal = MemorySeal() if data_dir is None else select_seal(data_dir / SEAL_DIR)
            except (SealUnavailable, OSError):
                self._seal = None

    def __repr__(self) -> str:
        return "Custody(pass=***)"

    @property
    def can_keep(self) -> bool:
        return self._seal is not None

    def held(self) -> Held | None:
        """The pass and its key; None when there is none, or none that opens here (`locked`)."""
        if self._seal is None:
            return None
        try:
            kept = json.loads(self._seal.unseal(SEAL_NAME) or "{}")
            return Held(str(kept["pass"]), bytes.fromhex(kept["seed"]))
        except (SealUnavailable, OSError, ValueError, KeyError, TypeError):
            return None

    def locked(self) -> bool:
        """A pass rests here and does not open: the folder came from another computer or account."""
        return self._seal is not None and self._seal.holds(SEAL_NAME) and self.held() is None

    def keep(self, pass_: str, key: NewKey) -> None:
        if self._seal is None:
            raise NoSeal
        try:
            self._seal.seal(SEAL_NAME, key.sealed_with(pass_))
        except SealUnavailable as e:
            raise NoSeal from e

    def drop(self) -> None:
        if self._seal is not None:
            self._seal.destroy(SEAL_NAME)
