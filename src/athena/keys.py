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
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import typing
from pathlib import Path

from athena.connectors.seal import MemorySeal, SealPort, SealUnavailable, select_seal
from athena.contracts import KeyProvider, KeySource, KeySources
from athena.errors import ApiError

KEY_MAX = 512
PROVIDERS: tuple[KeyProvider, ...] = typing.get_args(KeyProvider)
#: Each provider's environment variable, which wins over a saved key.
ENV_NAMES: dict[KeyProvider, str] = {"meta": "META_API_KEY", "anthropic": "ANTHROPIC_API_KEY"}
ENV_NAME = ENV_NAMES["meta"]
FILE_NAME = "meta-key.json"  # the Meta key's plaintext file of before the seal; read only to move it in
SEAL_DIR = "keys"
SEAL_NAMES: dict[KeyProvider, str] = {p: f"model-key.{p}" for p in PROVIDERS}
SEAL_NAME = SEAL_NAMES["meta"]
#: The seals that encrypt or hand the value to the operating system's keystore.
OS_SEALS = ("dpapi", "keyring")

logger = logging.getLogger(__name__)


class KeyStore:
    def __init__(self, data_dir: Path | None, *, seal: SealPort | None = None) -> None:
        """`seal` replaces the platform's choice (tests). With no data dir the keys are kept in memory."""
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

    def _env(self, provider: KeyProvider) -> str | None:
        value = os.environ.get(ENV_NAMES[provider], "").strip()
        return value or None

    def _legacy_key(self, provider: KeyProvider) -> str | None:
        if self._legacy is None or provider != "meta":
            return None
        try:
            data = json.loads(self._legacy.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        key = data.get("key") if isinstance(data, dict) else None
        return key.strip() if isinstance(key, str) and key.strip() else None

    def _sealed(self, provider: KeyProvider) -> str | None:
        if self._seal is None:
            return None
        try:
            value = self._seal.unseal(SEAL_NAMES[provider])
        except SealUnavailable:
            return None
        return value if value and value.strip() else None

    def _migrate(self) -> None:
        """Moves a plaintext `meta-key.json` into the seal and deletes it, once. The file is deleted
        only after the sealed value reads back equal; on any failure it stays, and `notice` says so."""
        key = self._legacy_key("meta")
        if key is None or self._legacy is None:
            return
        if self._seal is None:
            self.notice = "This computer has no seal for the key, so it stays in a plain file."
            return
        try:
            self._seal.seal(SEAL_NAME, key)
            moved = self._seal.unseal(SEAL_NAME) == key
        except SealUnavailable:
            moved = False
        if not moved:
            self.notice = "The key could not be sealed, so it stays in a plain file."
            return
        try:
            self._legacy.unlink()
        except OSError:
            self.notice = "The key is sealed, but its old plain file could not be deleted."

    @property
    def seal_kind(self) -> str:
        """What protects a saved key: `dpapi`, `keyring`, `file`, `memory`, or "" for nothing."""
        return self._seal.kind if self._seal is not None else ""

    def source(self, provider: KeyProvider = "meta") -> KeySource:
        """Where the key `get(provider)` returns rests: `env`; `sealed` (DPAPI or the keystore); `file`
        (the owner-only file seal, or a plain file the seal could not take); `memory`; or `absent`."""
        if self._env(provider):
            return "env"
        if self._sealed(provider):
            kind = self.seal_kind
            if kind in OS_SEALS:
                return "sealed"
            return "memory" if kind == "memory" else "file"
        return "file" if self._legacy_key(provider) else "absent"

    def sources(self) -> KeySources:
        """Where each provider's key rests, for Settings."""
        return {"meta": self.source("meta"), "anthropic": self.source("anthropic")}

    def get(self, provider: KeyProvider = "meta") -> str | None:
        return self._env(provider) or self._sealed(provider) or self._legacy_key(provider)

    # -- writing ----------------------------------------------------------------------------------

    def save(self, key: str, provider: KeyProvider = "meta") -> None:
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
        if provider == "meta" and self._legacy is not None:
            with contextlib.suppress(OSError):
                self._legacy.unlink(missing_ok=True)
            self.notice = ""

    def delete(self, provider: KeyProvider = "meta") -> None:
        if self._seal is not None:
            self._seal.destroy(SEAL_NAMES[provider])
        if provider == "meta" and self._legacy is not None:
            with contextlib.suppress(OSError):
                self._legacy.unlink(missing_ok=True)
            self.notice = ""
