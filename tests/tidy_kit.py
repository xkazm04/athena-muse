"""What she tidies by herself (ADR 0180): an engine that answers for each part what a test says it finds in
it, and exchanges written as a turn writes them."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import MemoryRow
from athena.memory import Source
from athena.tidy import run
from athena.tidy.quiet import REST_S
from partner_kit import Script

#: What a test answers for one part: it is given `said` and `known` as she sees them.
Finds = Callable[[list[dict[str, Any]], list[dict[str, Any]]], dict[str, Any]]


class Reader(Script):
    """An engine that reads a part with `finds`; none finds nothing."""

    simulated = False

    def __init__(self, finds: Finds | None = None, given: dict[str, str] | None = None) -> None:
        super().__init__()
        self.finds = finds
        self.given = given  # the words for a fact (ADR 0187), by a part of it
        self.wanted: list[dict[str, Any]] = []
        self.asked: list[dict[str, Any]] = []

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Any:
        asked = json.loads(messages[-1]["content"])
        if "facts" in asked:
            self.wanted.append(asked)
            found = {
                i: words
                for i, fact in asked["facts"].items()
                for part, words in (self.given or {}).items()
                if part in fact
            }
            self.rounds = [json.dumps({"words": found}) if self.given is not None else "none"]
            return super().complete(messages, tools)
        self.asked.append(asked)
        found = self.finds(asked["said"], asked["known"]) if self.finds else {}
        self.rounds = [json.dumps(found)]
        return super().complete(messages, tools)

    @property
    def words(self) -> list[list[str]]:
        """The person's words of each part, in order."""
        return [[s["words"] for s in a["said"]] for a in self.asked]


def id_of(rows: list[dict[str, Any]], part: str) -> str:
    """The id she sees for the exchange or fact with these words; "none" when it is not there."""
    return next((r["id"] for r in rows if part in (r.get("words") or r.get("fact") or "")), "none")


def keeps(*wanted: tuple[str, str], always: bool = False) -> Finds:
    """Keeps each (words of the exchange, fact) where the exchange stands in the part."""

    def finds(said: list[dict[str, Any]], known: list[dict[str, Any]]) -> dict[str, Any]:
        rows = [{"from": id_of(said, of), "fact": fact, "always": always} for of, fact in wanted]
        return {"keep": [r for r in rows if r["from"] != "none"]}

    return finds


def ends(old: str, of: str, now: str | None) -> Finds:
    def finds(said: list[dict[str, Any]], known: list[dict[str, Any]]) -> dict[str, Any]:
        return {"end": [{"id": id_of(known, old), "from": id_of(said, of), "now": now}]}

    return finds


def told(
    daemon: Daemon,
    space: str,
    words: str,
    reply: str = "Fine.",
    *,
    about: str | None = None,
    read: str | None = None,
) -> MemoryRow:
    """One exchange, as `turn` leaves it: the person's turn and the episode."""
    asked = daemon.conversation.append(space, "person", words)
    source = Source(turn_id=asked["id"], read=read)
    return daemon.memory.append_episode(
        space, f"Person: {words}\nAthena: {reply}", source=source, about=about
    )


class Rest:
    """The clock of the computer being awake, moved by hand."""

    def __init__(self) -> None:
        self.at = 10_000.0

    def __call__(self) -> float:
        return self.at

    def quiet(self) -> None:
        self.at += REST_S


@pytest.fixture
def rest(monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> Rest:
    hands = Rest()
    monkeypatch.setattr("athena.clock.awake_s", hands)
    daemon.quiet.stir()
    hands.quiet()
    return hands


def night(daemon: Daemon, reader: Any, **kw: Any) -> run.Went:
    """One quiet moment, whatever was tidied today already."""
    daemon.settings.set(run.STATE, "")
    return run.go(daemon, lambda _space: reader, **kw)


def facts(daemon: Daemon, space: str) -> list[str]:
    """The words of what stands there, the last first."""
    found = "SELECT text FROM memory WHERE space_id = ? AND kind = 'fact' ORDER BY created DESC, rowid DESC"
    return [r["text"] for r in daemon.store.query(found, (space,))]
