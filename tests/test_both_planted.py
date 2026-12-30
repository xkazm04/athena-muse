"""Would the worlds of `both_kit` notice? Each fault is written into the real code, and the worlds must
break a rule over it."""

from __future__ import annotations

import inspect
import textwrap
from typing import Any

import pytest

from athena.both import sync, versions
from athena.both.versions import Versions
from both_kit import IN_STEP, LATER, NOT_LOST, QUIET, SAME, SAME_VERSIONS, STAYS, World
from orders_kit import Broken

#: What is wrong: (whose, which function, the words there, the words instead, the rules it may break).
FAULTS: dict[str, tuple[type, str, str, str, set[str]]] = {
    "the earlier one stands when both were changed": (
        Versions,
        "take",
        "if later(item, row):",
        "if not later(item, row):",
        {LATER},
    ),
    "each prefers its own": (
        Versions,
        "take",
        "if later(item, row):",
        "if False:",
        {LATER},
    ),
    "what gives way here is not kept": (
        Versions,
        "take",
        "if mine is not None and mine != item.body:",
        "if False:",
        {NOT_LOST},
    ),
    "what gives way there is not kept": (
        Versions,
        "take",
        "if item.body is not None and mine != item.body:",
        "if False:",
        {NOT_LOST},
    ),
    "a change made here meanwhile is written over": (
        Versions,
        "take",
        "self.scan(space_id)",
        "pass",
        {NOT_LOST, LATER, SAME, SAME_VERSIONS},
    ),
    "what both have seen is not put together": (
        Versions,
        "take",
        "both = {d: max(seen.get(d, 0), item.seen.get(d, 0)) for d in seen.keys() | item.seen.keys()}",
        "both = dict(seen)",
        {LATER, NOT_LOST, SAME, SAME_VERSIONS, IN_STEP},
    ),
    "a removal is not told": (
        Versions,
        "page",
        "out.append(item.wire())",
        "out.append(item.wire()) if not item.gone else None",
        {SAME, SAME_VERSIONS, NOT_LOST, LATER},
    ),
    "one computer's sweep is a removal": (
        Versions,
        "scan",
        "if key in alone:",
        "if False:",
        {STAYS, NOT_LOST},
    ),
    "what a backup made it forget is not told apart": (
        Versions,
        "_mine",
        'was = row["stamp"] if row is not None else 0',
        "was = stamp - 1",
        {NOT_LOST},
    ),
    "what came is a change of this computer's": (
        Versions,
        "_write",
        'sha = sha_of(now) if now is not None else ""',
        'sha = "?"',
        {QUIET, SAME_VERSIONS, IN_STEP, LATER, NOT_LOST},
    ),
    "a change is not later than what it follows": (
        Versions,
        "scan",
        "max(self._now(), self._latest(db, space_id) + 1)",
        "self._now()",
        {SAME, SAME_VERSIONS, IN_STEP, LATER, NOT_LOST},
    ),
}


def plant(monkeypatch: pytest.MonkeyPatch, whose: type, name: str, words: str, instead: str) -> None:
    source = textwrap.dedent(inspect.getsource(getattr(whose, name)))
    assert source.count(words) == 1, f"{name} no longer says: {words}"
    module: Any = versions if whose is Versions else sync
    made: dict[str, Any] = {}
    flags = module.annotations.compiler_flag
    exec(compile(source.replace(words, instead), name, "exec", flags), vars(module), made)
    monkeypatch.setattr(whose, name, made[name])


@pytest.mark.parametrize("fault", FAULTS)
def test_a_fault_is_noticed(fault: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sync, "AGAIN_S", 0.0)
    whose, name, words, instead, rules = FAULTS[fault]
    plant(monkeypatch, whose, name, words, instead)
    for seed in range(40):
        try:
            World(seed).story()
        except Broken as broken:
            assert broken.rule in rules, f"seed {seed}: {broken}"
            return
    pytest.fail("no world noticed")
