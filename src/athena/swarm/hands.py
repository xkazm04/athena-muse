"""The seam between who decides (`conductor`) and who works: this computer (`here`), a paired one (`away`)
or a test's fake. An order holds words, commits and names of files; the commands a try runs come from the
roadmap of the computer it runs on, never from the order."""

from __future__ import annotations

import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

from athena.codes import Said
from athena.contracts import PieceKind, RunCheck, RunUsed, TryStatus


@dataclass(frozen=True)
class Order:
    id: str  # the try's; the same order twice starts once
    space_id: str
    kind: PieceKind
    title: str
    done_when: str
    repo: Path  # the person's repository on this computer; of a `look_up` no place, as `base` and `area`
    base: str  # the commit it starts from, the yardstick in it
    area: tuple[str, ...]
    tests: tuple[str, ...] = ()  # files in `base` it must pass and may not change
    test_with: tuple[str, ...] = ()
    remarks: tuple[str, ...] = ()
    minutes: int = 30
    #: The commit of the try that was sent back, and the base that one had: its files stand in the copy from
    #: the start. On this computer alone; a paired one begins anew.
    begun: tuple[str, str] | None = None
    writes_tests: bool = True  # whether it is taken only with tests of its own; not said to a paired one
    mends: bool = False  # it makes the checks of the whole pass; not said to a paired one either


@dataclass(frozen=True)
class Outcome:
    """How a try ended. `head` is a commit in `Order.repo` whose parent is `Order.base`, there only when
    something was changed; `checks` are what the hands ran, and the conductor runs its own all the same."""

    status: TryStatus  # passed, failed, lost or stopped
    head: str | None = None
    used: RunUsed | None = None
    checks: tuple[RunCheck, ...] = ()
    words: str = ""  # the agent's last words, never read as a fact
    why: Said | None = None
    answer: str = ""  # of a `look_up`: what it answered, whole; its claims are looked at one by one


@dataclass(frozen=True)
class Room:
    free: int
    why: Said | None = None  # why none is free


#: Called from the hands' own thread: a new status on the way, then once the outcome. After `lost` one more
#: outcome may follow, when the computer is heard from again.
Heard = Callable[[str, TryStatus | Outcome], None]


class Hands(Protocol):
    def room(self, space_id: str) -> Room: ...

    def start(self, order: Order, heard: Heard) -> None:
        """Returns at once. Raises ApiError when it cannot start; then nothing was started. Of an order that
        `left` says still works, the same order again is how it is heard again."""

    def stop(self, order_id: str) -> None:
        """Ends one; one that has ended or is not known is left as it is."""

    def left(self, space_id: str) -> dict[str, TryStatus | Outcome]:
        """What stands of the orders given before a restart, by id. One not named here is lost."""


class Bench(Protocol):
    """Athena's own instrument: commands on a commit, in a fresh contained process without network."""

    def able(self, *, fresh: bool = False) -> Said | None:
        """Why no agent can be contained here; None when it can. `fresh` asks the sandbox again whatever is
        known of it: before a swarm is signed."""

    def check(
        self, space_id: str, repo: Path, commit: str, commands: tuple[str, ...], stop: threading.Event
    ) -> tuple[RunCheck, ...]:
        """Runs the roadmap's setup in a new copy of `commit`, then each command. Never raises for a command
        that fails; the copy is gone afterwards. A command not reached because of `stop` is left out."""


@dataclass
class Verdict:
    """What the conductor's own look at a try's commit came to (`judge.look`)."""

    ok: bool
    checks: list[RunCheck] = field(default_factory=list)
    outside: list[str] = field(default_factory=list)  # files changed outside the piece's area
    why: Said | None = None
