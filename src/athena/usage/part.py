"""The usage service, built once by the daemon: the parts, the view and the loop that keeps it current.

The loop runs with the routine host (off in the tests). It wakes once a minute; each part decides what is
due. Under local-only no program is started and no provider is called."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import threading
from pathlib import Path
from typing import TYPE_CHECKING

from athena.contracts import UsageView
from athena.usage.accounts import Accounts
from athena.usage.across import Across
from athena.usage.acting import Acting
from athena.usage.money import Money
from athena.usage.params import Params
from athena.usage.plans import Plans

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.events import Events
    from athena.settings import Settings
    from athena.store import Store

log = logging.getLogger(__name__)
TICK_S = 60.0


class Usage:
    def __init__(self, store: Store, settings: Settings, events: Events, data_dir: Path | None) -> None:
        self._events = events
        self._one = threading.Lock()  # one round at a time: the loop's or the person's Refresh
        self.params = Params(settings)
        self.accounts = Accounts(store, data_dir, changed=self.changed)
        self.plans = Plans(store, self.params, self.accounts)
        self.money = Money(store, self.params, data_dir)
        self.acting = Acting(store, self.params, self.plans, self.accounts, self.money)
        self.across = Across(self.params, self.plans, self.money, self.acting, self.changed)

    def view(self, daemon: Daemon) -> UsageView:
        return {
            "plans": self.plans.view(daemon),
            "keys": self.money.view(daemon),
            "holding": self.acting.holding(daemon),
        }

    def round(self, daemon: Daemon, *, force: bool = False) -> None:
        """One look at everything due, then what follows from it. Blocking."""
        with self._one:
            changed = False
            try:
                daemon.trial.poll(force=force)  # it tells its own news
            except Exception as e:
                log.warning("the trial was not read (%s)", type(e).__name__)
            for poll in (self.plans.poll, self.money.poll):
                try:
                    changed = poll(daemon, force=force) or changed
                except Exception as e:  # one part never stops the other
                    log.warning("usage was not read (%s)", type(e).__name__)
            notices = self.acting.after_poll(daemon, tell=self._events.heard())
        for notice in notices:
            self._events.publish({"type": "usage", "notice": notice})
        if changed and not notices:
            self.changed()

    def changed(self) -> None:
        self._events.publish({"type": "usage"})

    async def watch(self, daemon: Daemon) -> None:
        from athena import updates  # it reads the daemon, which is built with this part

        while True:
            for part in (self.round, updates.poll):  # the second: is a newer Athena out (ADR 0184)
                with contextlib.suppress(Exception):
                    await asyncio.to_thread(part, daemon)
            await asyncio.sleep(TICK_S)
