"""What somebody who does this for a living would ask first: one call of the reader behind the talk (surface
`trade`), told by `trade.md`."""

from __future__ import annotations

from functools import cache
from importlib import resources
from typing import Any, Literal, NotRequired, TypedDict

from athena.calls import Call, json_values

MOST = 5  # things one reading may name
FORGOTTEN = ("appointment", "money")  # what people leave out because it is plain to them
WORDS_MAX = 240  # of each line it writes


class Missing(TypedDict):
    """Something not known yet that would change an answer of the page."""

    what: str
    changes: str
    #: `ask`: one of at most `trade_asks` questions; `guess`: a draft marked with where it is usual; `say`:
    #: nobody can know it yet, so the page says that it is not counted (`PagePromise.open`).
    then: Literal["ask", "guess", "say"]
    ask: NotRequired[str]
    options: NotRequired[list[str]]
    guess: NotRequired[str]
    usual: NotRequired[str]


@cache
def told() -> str:
    """The instructions of the call."""
    return resources.files("athena").joinpath("buildup", "trade.md").read_text(encoding="utf-8")


def missing(call: Call, talk: str, day: str) -> list[Missing]:
    """At most five things, the one that changes most first; never a guess about health, rights or a number of
    the law. What the person forgot to say goes before them all, so that it takes the place of a question and
    never adds one. The engine that asks nobody misses nothing. EngineError when the call fails."""
    if call.engine.simulated:
        return []
    said = call.ask("reader", told(), f"Today is {day}.\n\n{talk.strip()}", "trade").text
    found = next((v for v in json_values(said, "missing") if isinstance(v, dict) and "missing" in v), {})
    raw = found.get("missing")
    known = [m for x in (raw if isinstance(raw, list) else []) if (m := _one(x)) is not None]
    first = found.get("forgot")
    if isinstance(first, dict) and first.get("about") in FORGOTTEN:
        forgot = _one({**first, "then": "ask"})
        if forgot is not None and forgot["then"] == "ask":
            known.insert(0, forgot)
    return known[:MOST]


def _one(raw: Any) -> Missing | None:
    """One of them as it can be used: a question without its words, or a guess without where it is usual,
    becomes something the page says it does not count."""
    if not isinstance(raw, dict):
        return None
    what, changes, ask, guess, usual = (
        " ".join(str(raw.get(k) or "").split())[:WORDS_MAX]
        for k in ("what", "changes", "ask", "guess", "usual")
    )
    if not what or not changes:
        return None
    out: Missing = {"what": what, "changes": changes, "then": "say"}
    if raw.get("then") == "ask" and ask:
        given = raw.get("options")
        likely = [str(o) for o in given] if isinstance(given, list) else []
        out = {**out, "then": "ask", "ask": ask, "options": likely}
    elif raw.get("then") == "guess" and guess and usual:
        out = {**out, "then": "guess", "guess": guess, "usual": usual}
    return out
