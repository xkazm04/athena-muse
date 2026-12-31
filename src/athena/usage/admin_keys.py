"""Custody of the admin keys, which read what a whole organisation spent (ADR 0071). They rest beside the
model keys (`keys.py`, ADR 0033), in the same seal under names of their own, and the same rules hold: the
environment's key wins, a seal that cannot be read is `locked` and never "no key" (ADR 0059), and a key
leaves this module only through `get()`.

An admin key can manage an organisation, not only read its costs, so Athena sends one to nothing but the
cost report (`costs.py`). Meta has no cost report, so it has no admin key here."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

from athena.connectors.seal import FileSeal, MemorySeal, SealPort, SealUnavailable, _path_for, select_seal
from athena.contracts import UsageProvider
from athena.errors import ApiError
from athena.keys import KEY_MAX, SEAL_DIR

NAMES: dict[UsageProvider, str] = {"meta": "Meta", "anthropic": "Anthropic", "openai": "OpenAI"}
#: The providers with a cost report, and each one's environment variable, which wins over a saved key.
ENV_NAMES: dict[UsageProvider, str] = {"anthropic": "ANTHROPIC_ADMIN_KEY", "openai": "OPENAI_ADMIN_KEY"}
SEAL_NAMES: dict[UsageProvider, str] = {p: f"admin-key.{p}" for p in ENV_NAMES}
#: How Anthropic's keys start, and how its admin keys do: the Console's, and a Claude Enterprise
#: organisation's (its admin keys page).
ANTHROPIC_KEY = "sk-ant-"
ANTHROPIC_ADMIN = ("sk-ant-admin", "sk-ant-api01-")
Source = Literal["env", "saved", "locked", "absent"]


def fault(provider: UsageProvider, key: str) -> str | None:
    """Why `key` cannot be an admin key, in plain words that never quote it; None when it may be. Pure.
    What cannot go in a header is refused here, because the client's own error would quote the key."""
    if not key:
        return "the key is empty"
    if any(c.isspace() for c in key):
        return "a key has no spaces in it; check what you pasted"
    if len(key) > KEY_MAX:
        return "that is too long to be a key"
    if not (key.isascii() and key.isprintable()):
        return "a key has only plain letters, digits and signs; check what you pasted"
    if provider == "anthropic" and key.startswith(ANTHROPIC_KEY) and not key.startswith(ANTHROPIC_ADMIN):
        return (
            "that is a normal Anthropic key, which cannot read costs. An admin key is made in the Claude "
            "Console, under Admin keys, by an admin of an organisation; an account of one person has none"
        )
    return None


def _known(provider: str) -> UsageProvider:
    for p in ENV_NAMES:
        if p == provider:
            return p
    if provider == "meta":
        raise ApiError("bad_request", "Meta has no cost report Athena can read, so it needs no admin key")
    raise ApiError("bad_request", "admin keys are kept for Anthropic and OpenAI only")


class AdminKeys:
    def __init__(self, data_dir: Path | None, *, seal: SealPort | None = None) -> None:
        """`seal` replaces the platform's choice (tests). With no data dir the keys are kept in memory."""
        self._seal: SealPort | None = seal
        if seal is None:
            try:
                self._seal = select_seal(data_dir / SEAL_DIR) if data_dir is not None else MemorySeal()
            except (SealUnavailable, OSError):
                self._seal = None

    def __repr__(self) -> str:
        return f"AdminKeys({', '.join(f'{p}={self.source(p)}' for p in ENV_NAMES)}, key=***)"

    @property
    def seal_kind(self) -> str:
        """What protects a saved key, as `KeyStore.seal_kind` says it."""
        return self._seal.kind if self._seal is not None else ""

    def _read(self, provider: UsageProvider) -> tuple[Source, str]:
        """Where the provider's key rests, and with it the key, or why it cannot be read."""
        if provider not in ENV_NAMES:
            return "absent", ""
        env = os.environ.get(ENV_NAMES[provider], "").strip()
        if env:
            return "env", env
        if self._seal is None:
            return "locked", "this computer has no seal Athena can open"
        name = SEAL_NAMES[provider]
        try:
            value = self._seal.unseal(name)
        except SealUnavailable as e:
            return "locked", str(e) or "the seal could not be read"
        if value and value.strip():
            return "saved", value
        # The file seals (DPAPI too) answer nothing for a file they cannot open, as they do for no file.
        if isinstance(self._seal, FileSeal) and _path_for(self._seal.root, name).exists():
            return "locked", "the sealed key could not be opened"
        return "absent", ""

    def source(self, provider: UsageProvider) -> Source:
        return self._read(provider)[0]

    def locked(self, provider: UsageProvider) -> str:
        """Why a saved key cannot be read now, in plain words; "" when it can, or there is none."""
        source, words = self._read(provider)
        return words if source == "locked" else ""

    def get(self, provider: UsageProvider) -> str | None:
        source, key = self._read(provider)
        return key if source in ("env", "saved") else None

    def save(self, provider: str, key: object) -> UsageProvider:
        known = _known(provider)
        if not isinstance(key, str):
            raise ApiError("bad_request", "send the key as text")
        key = key.strip()
        why = fault(known, key)
        if why is not None:
            raise ApiError("bad_request", why)
        instead = f"so it was not kept; set {ENV_NAMES[known]} instead"
        if self._seal is None:
            raise ApiError("engine_unavailable", f"This computer has no seal for the key, {instead}")
        refused = ""
        try:
            self._seal.seal(SEAL_NAMES[known], key)
        except SealUnavailable as e:
            refused = str(e) or "the seal refused it"
        if refused:
            raise ApiError("engine_unavailable", f"The key could not be sealed ({refused}), {instead}")
        return known

    def delete(self, provider: str) -> UsageProvider:
        """Removes the saved key, or says that it could not be confirmed gone (ADR 0059). A key in the
        environment is not Athena's to remove, and still wins."""
        known = _known(provider)
        if self._seal is None:
            raise ApiError("engine_unavailable", "This computer has no seal Athena can open")
        name = SEAL_NAMES[known]
        self._seal.destroy(name)
        left = ""
        try:
            if self._seal.unseal(name) is not None:
                left = "its seal still holds it"
            elif isinstance(self._seal, FileSeal) and _path_for(self._seal.root, name).exists():
                left = "its sealed file could not be deleted"
        except SealUnavailable as e:
            left = f"its seal could not be read to confirm it is gone ({e})"
        if left:
            raise ApiError("engine_unavailable", f"The key was not fully removed: {left}")
        return known
