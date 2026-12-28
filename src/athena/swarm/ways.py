"""What the two kinds of swarm do each in their own way (docs/concepts/swarms). A swarm that builds makes
commits in a folder and hands over runs; a question (`research.Research`) makes claims and hands over records.
Everything else is one: the plan and its signature, who starts when, rounds, limits, Stop, questions to the
person, restarts. The conductor asks `_way` at each of these places and nowhere else what kind a swarm is."""

from __future__ import annotations

import threading
from collections.abc import Callable, Collection, Mapping, Sequence
from contextlib import AbstractContextManager
from typing import Any, Protocol

from athena.calls import Called
from athena.codes import Said
from athena.contracts import PieceKind, SwarmChapter, SwarmPiece
from athena.engine import Engine
from athena.swarm.plan import Plan
from athena.swarm.store import Kept


class Way(Protocol):
    @property
    def kinds(self) -> Collection[PieceKind]:
        """The kinds of piece its plan may have."""

    # --- before the signature

    def why_not(self, space_id: str, *, fresh: bool = False) -> Said | None:
        """Why none can start in a project now."""

    def asked(self, space_id: str, body: Mapping[str, Any]) -> tuple[str, str, dict[str, Any]]:
        """What a new one is for, from the window's words: the goal's id or none, a title, and what its row
        keeps."""

    def drafted(self, kept: Kept, engine: Engine, spent: Callable[[Called], None]) -> tuple[Plan, list[str]]:
        """The plan, and the ways to run a test file."""

    def faults(
        self, pieces: Sequence[SwarmPiece], chapters: Sequence[SwarmChapter], attempts_max: int
    ) -> list[Said]:
        """Why a plan may not be signed."""

    def ground(self, kept: Kept) -> AbstractContextManager[dict[str, Any]]:
        """What it stands on, held still while it is signed."""

    def takes(self, kept: Kept) -> dict[str, Any]:
        """Inside the transaction that signs: what it takes for itself, and what its row keeps of that."""

    # --- while it goes

    def opened(self, kept: Kept) -> None:
        """After a restart, before its tries are asked after."""

    def settle_piece(self, kept: Kept, piece: SwarmPiece, stop: threading.Event) -> None:
        """Looks at what came in for a piece, and takes it in or sends it back."""

    def think_over(self, kept: Kept, piece: SwarmPiece) -> None:
        """Changes the plan for a piece that failed as often as it may, or asks the person."""

    def settle_chapter(self, kept: Kept, chapter: str, stop: threading.Event) -> None:
        """A chapter whose pieces are all in or gone."""

    # --- its end

    def hand_over(self, kept: Kept, stop: threading.Event) -> bool:
        """One step of the end. True when it did something."""

    def let_go(self, kept: Kept) -> None:
        """Inside the transaction that ends it without handing over: what it took is free again."""

    def drop(self, kept: Kept) -> None:
        """After that, when nothing of its work is to stay."""
