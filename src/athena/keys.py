"""Custody of the model keys, one per provider (ADR 0004, ADR 0033). A key never leaves this module except
through `get()`.

Each provider's key (Meta for Muse, Anthropic for the Claude API) rests in the operating system's seal
(`connectors/seal.py`) under its own name: DPAPI on Windows, the platform keystore elsewhere when the
`connectors` extra is installed, else the owner-only file that says it is the weakest rung. A daemon
with no data dir keeps them in memory. The provider's environment variable (`META_API_KEY`,
`ANTHROPIC_API_KEY`) wins over all of them.

Before the seal, the Meta key was plain JSON in `meta-key.json` in the data dir. Opening a store moves
such a file into the seal and deletes it, once; if the seal cannot take it, the file stays where it
was (a key is never lost to a migration) and `source()` says `file`.

A seal that cannot be read now (a locked keystore) is not "no key" (ADR 0059): `source()` says
`locked`, `locked()` says why, and `get()` answers nothing rather than an old plain file that a newer
sealed key may have replaced. The move is monotonic: the file is sealed only into an empty seal,
deleted only once the seal holds its key, and never sealed over another key. A deletion that does not
finish is said, never swallowed.
"""

from __future__ import annotations

import json
import logging
import os
import typing
from pathlib import Path

from athena.connectors.seal import MemorySeal, SealPort, SealUnavailable, select_seal
from athena.contracts import KeyOwner, KeyProvider, KeySource, KeySources
from athena.errors import ApiError

KEY_MAX = 512
PROVIDERS: tuple[KeyProvider, ...] = typing.get_args(KeyProvider)
#: Those whose key only draws: kept as the others are, and no engine runs on one (ADR 0229).
DRAWERS: tuple[KeyOwner, ...] = ("leonardo",)
#: Each provider's environment variable, which wins over a saved key.
ENV_NAMES: dict[KeyOwner, str] = {
    "meta": "META_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "openai": "OPENAI_API_KEY",  # ADR 0083: kept and read like the others before its engine is built
    "leonardo": "LEONARDO_API_KEY",
}
FILE_NAME = "meta-key.json"  # the Meta key's plaintext file of before the seal; read only to move it in
SEAL_DIR = "keys"
SEAL_NAMES: dict[KeyOwner, str] = {
    **{p: f"model-key.{p}" for p in PROVIDERS},
    **{p: f"drawing-key.{p}" for p in DRAWERS},
}
SEAL_NAME = SEAL_NAMES["meta"]
#: The seals that encrypt or hand the value to the operating system's keystore.
OS_SEALS = ("dpapi", "keyring")

logger = logging.getLogger(__name__)


class KeyStore:
    def __init__(self, data_dir: Path | None, *, seal: SealPort | None = None) -> None:
        """`seal` replaces the platform's choice (tests). With no data dir the keys are kept in memory."""
        #: Where this computer's keys rest: the trial's pass does beside them (`trial/custody.py`).
        self.folder = data_dir
        self._legacy = data_dir / FILE_NAME if data_dir is not None else None
        self._seal: SealPort | None
        if seal is not None:
            self._seal = seal
        elif data_dir is None:
            self._seal = MemorySeal()
        else:
            try:
                self._seal = select_seal(data_dir / SEAL_DIR)
            except (SealUnavailable, OSError):
                self._seal = None
        #: Plain words when the plaintext file could not be moved into the seal; empty otherwise.
        self.notice = ""
        self._migrate()
        if self.notice:
            logger.warning("model key: %s", self.notice)  # the words only, never the key

    def __repr__(self) -> str:
        return f"KeyStore(sources={self.sources()!r}, key=***)"

    # -- where a key rests ------------------------------------------------------------------------

    def _env(self, provider: KeyOwner) -> str | None:
        value = os.environ.get(ENV_NAMES[provider], "").strip()
        return value or None

    def _legacy_key(self, provider: KeyOwner) -> str | None:
        if self._legacy is None or provider != "meta":
            return None
        try:
            data = json.loads(self._legacy.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        key = data.get("key") if isinstance(data, dict) else None
        return key.strip() if isinstance(key, str) and key.strip() else None

    def _unsealed(self, provider: KeyOwner) -> tuple[str | None, str]:
        """The provider's sealed key or None, and why the seal could not be read ("" when it could)."""
        if self._seal is None:
            return None, ""
        try:
            value = self._seal.unseal(SEAL_NAMES[provider])
        except SealUnavailable as e:
            return None, str(e) or "the seal could not be read"
        return (value if value and value.strip() else None), ""

    def _sealed(self, provider: KeyOwner) -> str | None:
        return self._unsealed(provider)[0]

    def _drop_legacy(self, done: str) -> bool:
        """Deletes the old plain file; on failure `notice` says so (never the key). True when gone."""
        if self._legacy is None:
            return True
        try:
            self._legacy.unlink(missing_ok=True)
        except OSError as e:
            self.notice = f"{done}, but its old plain file could not be deleted ({type(e).__name__})."
            return False
        return True

    def _migrate(self) -> None:
        """Moves a plaintext `meta-key.json` into the seal and deletes it, once, and monotonically
        (ADR 0059): the file is sealed only into an empty seal, deleted only once the seal holds its
        key, and left alone beside a different sealed key or a seal that cannot be read. On any
        failure the file stays, and `notice` says so."""
        key = self._legacy_key("meta")
        if key is None or self._legacy is None:
            return
        if self._seal is None:
            self.notice = "This computer has no seal for the key, so it stays in a plain file."
            return
        sealed, locked = self._unsealed("meta")
        if locked:
            self.notice = (
                f"The key's seal could not be read ({locked}), so its old plain file was left as it is."
            )
            return
        if sealed is not None and sealed != key:
            # A newer key (saved while the file could not be deleted), or another data folder's in a
            # shared keystore: the sealed key wins and the file is kept, so neither is lost.
            self.notice = (
                "A different key is sealed, so it is used; the old plain file beside it was kept. "
                f"Delete {FILE_NAME} from the data folder once it is not needed."
            )
            return
        if sealed is None:
            try:
                self._seal.seal(SEAL_NAME, key)
                moved = self._seal.unseal(SEAL_NAME) == key
            except SealUnavailable:
                moved = False
            if not moved:
                self.notice = "The key could not be sealed, so it stays in a plain file."
                return
        self._drop_legacy("The key is sealed")

    @property
    def seal_kind(self) -> str:
        """What protects a saved key: `dpapi`, `keyring`, `file`, `memory`, or "" for nothing."""
        return self._seal.kind if self._seal is not None else ""

    def locked(self, provider: KeyOwner = "meta") -> str:
        """Why the provider's saved key cannot be read now (its seal is locked or unavailable), in plain
        words; "" when it can, or when the environment's key wins. Never read as "no key" (ADR 0059)."""
        if self._env(provider):
            return ""
        return self._unsealed(provider)[1]

    def source(self, provider: KeyOwner = "meta") -> KeySource:
        """Where the key `get(provider)` returns rests: `env`; `sealed` (DPAPI or the keystore); `file`
        (the owner-only file seal, or a plain file the seal could not take); `memory`; `locked` (a
        seal that cannot be read now, ADR 0059); or `absent`."""
        if self._env(provider):
            return "env"
        sealed, locked = self._unsealed(provider)
        if locked:
            return "locked"
        if sealed:
            kind = self.seal_kind
            if kind in OS_SEALS:
                return "sealed"
            return "memory" if kind == "memory" else "file"
        return "file" if self._legacy_key(provider) else "absent"

    def sources(self) -> KeySources:
        """Where each provider's key rests, for Settings."""
        return {
            "meta": self.source("meta"),
            "anthropic": self.source("anthropic"),
            "openai": self.source("openai"),
        }

    def get(self, provider: KeyOwner = "meta") -> str | None:
        """The key, or None. A seal that cannot be read answers None, never the old plain file: a newer
        key may rest in the seal (ADR 0059); `locked()` says why."""
        env = self._env(provider)
        if env:
            return env
        sealed, locked = self._unsealed(provider)
        if locked:
            return None
        return sealed or self._legacy_key(provider)

    # -- writing ----------------------------------------------------------------------------------

    def save(self, key: str, provider: KeyOwner = "meta") -> None:
        key = key.strip()
        if not key:
            raise ApiError("bad_request", "the key is empty")
        if any(c.isspace() for c in key):
            raise ApiError("bad_request", "a key has no spaces in it; check what you pasted")
        if len(key) > KEY_MAX:
            raise ApiError("bad_request", "that is too long to be a key")
        if self._seal is None:
            raise ApiError(
                "engine_unavailable",
                "This computer has no seal for the key, so it was not kept; "
                f"set {ENV_NAMES[provider]} instead",
            )
        try:
            self._seal.seal(SEAL_NAMES[provider], key)
        except SealUnavailable as e:
            raise ApiError(
                "engine_unavailable", f"The key could not be sealed ({e}), so it was not kept"
            ) from None
        # A plain file left by a migration that could not seal would otherwise outlive the new key.
        # The new key is sealed and wins whatever happens to the file (ADR 0059); a file that will
        # not go is said, never swallowed.
        if provider == "meta" and self._legacy is not None:
            if self._drop_legacy("The new key is sealed"):
                self.notice = ""
            else:
                logger.warning("model key: %s", self.notice)

    def delete(self, provider: KeyOwner = "meta") -> None:
        """Removes the provider's key from the seal (and Meta's old plain file). A removal that cannot
        be confirmed, or a file that will not go, raises ApiError with what is left (ADR 0059)."""
        left: list[str] = []
        if self._seal is not None:
            self._seal.destroy(SEAL_NAMES[provider])
            still, locked = self._unsealed(provider)
            if locked:
                left.append(f"its seal could not be read to confirm it is gone ({locked})")
            elif still is not None:
                left.append("its seal still holds it")
        if (
            provider == "meta"
            and self._legacy is not None
            and not self._drop_legacy("The sealed key is removed")
        ):
            left.append(f"its old plain file ({FILE_NAME} in the data folder) could not be deleted")
        if left:
            self.notice = "The key was not fully removed: " + "; ".join(left) + "."
            logger.warning("model key: %s", self.notice)  # the words only, never the key
            raise ApiError("engine_unavailable", self.notice)
        if provider == "meta":
            self.notice = ""
