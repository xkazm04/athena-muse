"""What the tests of filling a page share: an invented workshop with something others rely on, the talk about
it, and an engine that answers by a script. The day of every test is 2027-01-11."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import OwnSet, PageRecord
from athena.engine import TextDelta, ToolCall, Usage
from athena.fill import run as fill
from athena.fill import state
from athena.fill.rows import Filled
from athena.own import kinds
from own_kit import DAY, line, on
from pages_kit import Fake, call

TALK = """They said: "I run a workshop and the show is on 20 February. Thirty places at most."

Athena asked: Who takes part?
In their words: "Anna and Ben. Anna has paid. Ben eats no nuts."

Athena asked: What does a place cost?
Answer: 40 (they left it to Athena)"""


def workshop() -> OwnSet:
    return {
        "rev": 0,
        "language": "en",
        "kinds": [
            {
                "key": "person",
                "name": "person",
                "plural": "people",
                "title": "name",
                "fields": [
                    {"key": "name", "label": "name", "type": "words"},
                    {"key": "paid", "label": "paid", "type": "yes_no"},
                    {"key": "nuts", "label": "must not eat", "type": "words", "careful": True},
                    {"key": "note", "label": "note", "type": "words"},
                ],
            },
            {
                "key": "step",
                "name": "step",
                "plural": "steps",
                "title": "what",
                "fields": [
                    {"key": "what", "label": "what", "type": "words"},
                    {"key": "on", "label": "day", "type": "day"},
                    {"key": "cost", "label": "cost", "type": "money", "unit": "EUR"},
                    {"key": "who", "label": "who", "type": "link", "kind": "person"},
                    {
                        "key": "state",
                        "label": "how it stands",
                        "type": "choice",
                        "choices": ["to do", "done"],
                        "start": "to do",
                    },
                ],
            },
        ],
        "values": [
            {"key": "places", "label": "places", "type": "number"},
            {"key": "price", "label": "price of a place", "type": "money", "unit": "EUR"},
            {"key": "rent", "label": "rent of the hall", "type": "money", "unit": "EUR"},
        ],
        "figures": [
            {
                "key": "left",
                "label": "left over",
                "says": "What the places bring without the rent.",
                "rule": {"minus": [{"times": [{"value": "places"}, {"value": "price"}]}, {"value": "rent"}]},
            }
        ],
        "lists": [],
    }


#: What she answers to the talk: right, but for what the program has to put right.
ROWS: dict[str, Any] = {
    "values": {"places": {"is": 30, "from": "t1"}},
    "records": [
        {
            "kind": "person",
            "key": "anna",
            "fields": {"name": "Anna", "paid": True},
            "from": "t3",
        },
        {"kind": "person", "key": "ben", "fields": {"name": "Ben", "nuts": "nuts"}, "from": "t3"},
        {
            "kind": "step",
            "key": "show",
            "fields": {"what": "The show", "on": "2027-02-20"},
            "from": "t1",
        },
        {
            "kind": "step",
            "key": "chairs",
            "fields": {"what": "Borrow chairs", "on": "2027-02-18", "cost": 25},
            "draft": ["what", "on", "cost"],
        },
    ],
}
#: What the second reader answers to them.
VOUCHED: dict[str, Any] = {
    "claims": [],
    "relied": [
        {"record": "person:anna", "field": "paid", "words": "Anna has paid."},
        {"record": "person:ben", "field": "nuts", "words": "Ben eats no nuts."},
    ],
}


class Script(Fake):
    """Answers by what it is asked for: `rows` (she writes), `reads` (the second reader), `file` (a file).
    Each is one answer for every call, or a list of answers in their order."""

    def __init__(self, rows: Any = None, reads: Any = None, file: Any = None) -> None:
        super().__init__()
        self.says = {"rows": rows or ROWS, "reads": reads or VOUCHED, "file": file or {"records": []}}
        self.asked: list[tuple[str, str]] = []
        #: Called before an answer, with what it is for.
        self.before: Callable[[str], None] = lambda _part: None

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        heads = {"# What goes": "rows", "# Is that": "reads", "# What a file": "file"}
        part = next(v for k, v in heads.items() if messages[0]["content"].startswith(k))
        self.asked.append((part, messages[1]["content"]))
        self.before(part)
        answer = self.says[part]
        if isinstance(answer, list):
            answer = answer.pop(0) if len(answer) > 1 else answer[0]
        if isinstance(answer, Exception):
            raise answer
        yield TextDelta(answer if isinstance(answer, str) else json.dumps(answer, ensure_ascii=False))
        yield Usage(100, 20, 0.02)

    def parts(self) -> list[str]:
        return [p for p, _ in self.asked]


def ready(monkeypatch: pytest.MonkeyPatch, engine: Script) -> Script:
    """The page keeps a real list of what was done, the work is done at once, and this engine answers."""
    on(monkeypatch, DAY)
    monkeypatch.setattr("athena.pages.store.open_change", line_of)
    monkeypatch.setattr(fill, "engine_for", lambda _daemon, _space: engine)
    monkeypatch.setattr(fill, "RUNNER", at_once)
    return engine


def line_of(daemon: Daemon, space: str, *, by: Any, words: str, of: Any = ()) -> int:
    return line(daemon, space, by, words)


def at_once(work: Callable[[], None]) -> threading.Thread | None:
    work()
    return None


def made(daemon: Daemon, own: OwnSet | None = None) -> str:
    space = daemon.spaces.create({"name": "Workshop"})["id"]
    kinds.put_set(daemon, space, own or workshop(), by="athena", words="", change=line(daemon, space))
    return space


def rows(daemon: Daemon, space: str, engine: Script, talk: str = TALK, missing: Any = ()) -> Filled:
    return fill.rows(call(daemon, space, engine), talk, kinds.of(daemon, space), DAY, list(missing))


def filled(daemon: Daemon, space: str, engine: Script, talk: str = TALK) -> None:
    """Signed with the talk: what the build-up does, and what comes of it."""
    fill.put(daemon, space, rows(daemon, space, engine, talk), talk)
    fill.sign(daemon, space)


def all_of(daemon: Daemon, space: str) -> dict[str, PageRecord]:
    return {f"{r['kind']}:{r['key']}": r for r in kinds.records(daemon, space)}


def row(daemon: Daemon, space: str) -> state.Row:
    found = state.get(daemon.store, space)
    assert found is not None
    return found
