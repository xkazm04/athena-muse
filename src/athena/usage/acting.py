"""STUB (package 3): what Athena does with the readings: holds, the account switch, notices."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from athena.contracts import EngineId, UsageHold, UsageNotice
from athena.usage.accounts import Accounts
from athena.usage.money import Money
from athena.usage.params import Params
from athena.usage.plans import Plans

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store


class Acting:
    def __init__(self, store: Store, params: Params, plans: Plans, accounts: Accounts, money: Money) -> None:
        self._store, self._params = store, params
        self._plans, self._accounts, self._money = plans, accounts, money

    def hold(
        self, daemon: Daemon, engine: EngineId, model: str, now: datetime | None = None
    ) -> UsageHold | None:
        """Why a routine that can wait should wait, on `engine` and `model`; None when it may run. Only a
        known, fresh reading holds."""
        return None

    def holding(self, daemon: Daemon, now: datetime | None = None) -> list[UsageHold]:
        """The holds in force for the engines in use (Settings' and each project's own)."""
        return []

    def after_poll(self, daemon: Daemon, now: datetime | None = None) -> list[UsageNotice]:
        """After a poll: switches account when it should, and answers the notices not yet given."""
        return []
