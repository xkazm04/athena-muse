"""STUB (package 2): what each provider's key cost this month, against its budget."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING

from athena.contracts import UsageKey, UsageProvider
from athena.errors import ApiError
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store


class Money:
    def __init__(self, store: Store, params: Params, data_dir: Path | None) -> None:
        self._store, self._params, self._data_dir = store, params, data_dir

    def view(self, daemon: Daemon, now: datetime | None = None) -> list[UsageKey]:
        """One entry per provider with a stored key, spend this month, a budget or an admin key."""
        return []

    def key_for(
        self, daemon: Daemon, provider: UsageProvider, now: datetime | None = None
    ) -> UsageKey | None:
        return None

    def poll(self, daemon: Daemon, *, force: bool = False, now: datetime | None = None) -> bool:
        """Reads the cost reports that are due, for the providers with an admin key. Blocking. True when a
        figure changed. Never raises for a provider that failed: its `real` says why."""
        return False

    def set_admin_key(self, provider: str, key: object) -> None:
        raise ApiError("bad_request", "not built yet")

    def clear_admin_key(self, provider: str) -> None:
        raise ApiError("bad_request", "not built yet")
