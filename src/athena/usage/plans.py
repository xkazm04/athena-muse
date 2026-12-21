"""STUB (package 1): the watched plans, their readings, pace and forecast."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from athena.contracts import EngineId, UsageHistory, UsagePlan
from athena.errors import ApiError
from athena.usage.accounts import Accounts
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store


class Plans:
    def __init__(self, store: Store, params: Params, accounts: Accounts) -> None:
        self._store, self._params, self._accounts = store, params, accounts

    def view(self, daemon: Daemon, now: datetime | None = None) -> list[UsagePlan]:
        """Every plan, its state and windows as they stand at `now`. Reads rows only; starts nothing."""
        return []

    def plan_for(self, daemon: Daemon, engine: EngineId, now: datetime | None = None) -> UsagePlan | None:
        """The plan `engine`'s next call would use (for Claude, the active account's); None when none."""
        return None

    def poll(self, daemon: Daemon, *, force: bool = False, now: datetime | None = None) -> bool:
        """Reads each watched plan that is due (`force`: all of them now). Blocking. True when anything
        a window shows has changed. Never raises for a program that failed: its row says why."""
        return False

    def history(self, source: str, window: str, days: int, now: datetime | None = None) -> UsageHistory:
        raise ApiError("bad_request", "not built yet")
