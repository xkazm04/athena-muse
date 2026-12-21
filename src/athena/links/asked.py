"""One thing a connected app asked for, while it runs: whose it is, the cards it causes, and its stop.

`turn.run_turn(by_app=...)` runs a real turn for it. Inside `acting()` every card filed, through whichever
door, says "<label> asks: ..." (`gate.ASKER`), counts against the app's limits and is kept as one the app
caused (`gate.FILING`), and any receipt written names the app. `ended` is set when the person revokes the
app: the turn stops where it is, and a program her engine started is ended with it.
"""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from athena.gate import ASKER, FILING

if TYPE_CHECKING:
    from athena.links.store import Links
    from athena.receipts import Receipts


class Asked:
    def __init__(self, links: Links, receipts: Receipts, link_id: str, label: str, space_id: str) -> None:
        self._links = links
        self._receipts = receipts
        self.link_id = link_id
        self.label = label
        self.space_id = space_id
        self.ended = threading.Event()
        self.cards: list[str] = []

    @property
    def stopped(self) -> str:
        """Why the turn stopped, once `ended` is set."""
        return f"You revoked {self.label}, so she stopped"

    def admit(self) -> None:
        self._links.admit_card(self.link_id)

    def filed(self, card_id: str, space_id: str) -> None:
        self._links.keep_card(self.link_id, card_id, space_id)
        self.cards.append(card_id)

    @contextmanager
    def acting(self) -> Iterator[None]:
        """What runs inside runs for this app. Entered once per thread that works for it: the turn's own,
        and the MCP server's when her engine calls her tools itself."""
        asker, filing = ASKER.set(self.label), FILING.set(self)
        try:
            with self._receipts.acting(f"agent:{self.label}", self.space_id, lease_id=self.link_id):
                yield
        finally:
            FILING.reset(filing)
            ASKER.reset(asker)
