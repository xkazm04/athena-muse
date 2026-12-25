"""What Athena prepares behind a lab (ADR NEXT-a): the next questions and drafts, off the person's way.

Its door only: nothing is prepared yet, so nothing is under way and nothing fails. Each of these is called
outside a transaction, after the commit it follows, and answers at once."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena.contracts import LabDoing

if TYPE_CHECKING:
    from athena.app import Daemon


def after(daemon: Daemon, space_id: str) -> None:
    """The person moved the design: what she prepares follows it."""


def think(daemon: Daemon, space_id: str) -> None:
    """Starts preparing when no question is ready and none is under way, and again after a failure."""


def stop(daemon: Daemon, space_id: str) -> None:
    """Ends what runs for this lab; nothing starts until the person does something."""


def doing(daemon: Daemon, space_id: str) -> list[LabDoing]:
    """What she is on in this lab now."""
    return []
