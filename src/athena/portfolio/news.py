"""What the windows are told of her journal and her readings (ADR NEXT-sp): the transaction that changes one
names it (`Store.tell`), and it is said once that is on disk."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.portfolio import reader

if TYPE_CHECKING:
    from athena.app import Daemon


def attach(daemon: Daemon) -> None:
    def heard(news: set[tuple[str, str]]) -> None:
        for what, space_id in sorted(news):
            if what == "journal":
                daemon.events.publish({"type": "journal_changed"})
            elif what == "reading":
                daemon.events.publish({"type": "space_changed", "space_id": space_id})
            elif what == "words" and daemon.data_dir is not None:  # something of the project was forgotten
                reader.drop_failed(daemon.data_dir, space_id)

    daemon.store.heard = heard
