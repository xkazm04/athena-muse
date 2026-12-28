"""What she keeps when she is told something is counted from her memory alone; a script plays her here."""

from __future__ import annotations

import sys
from datetime import date
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.engine import ToolCall
from partner_kit import Script, project, say

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "proving"))

import cards as people
import keeps
import run

DAY = date(2027, 1, 4)


def told(daemon: Daemon, card: people.Card, task: str, call: Any) -> dict[str, bool]:
    """One message through her real turn, with the call a model would make; `call` gets the ids by name."""
    words, stands = keeps.asked(card, task)
    space = project(daemon, f"{card['id']} {task}")
    ids = {name: daemon.memory.write_fact(space, text)["id"] for name, text in stands.items()}
    args = call(words, ids)
    events = say(
        daemon, Script([ToolCall("r", "remember", args)] if args else "Fine.", "Good."), words, space
    )
    rows = daemon.memory.page(space, "fact", keeps.PAGE)["rows"]
    row = {
        "stood": {ids[name]: {"name": name, "text": text} for name, text in stands.items()},
        "facts": [{**r, "text": daemon.memory.detail(space, r["id"])["text"]} for r in rows],
        "waits": [e["card"]["label"] for e in events if e["type"] == "card"],
    }
    return keeps.counted(card, task, row, DAY)


def test_all_that_is_asked_of_her_can_be_done_for_every_person(daemon: Daemon) -> None:
    """The figures' ceiling: with the right call every person counts, so a miss is hers and not the card's."""
    for raw in people.load():
        card = people.on(raw, DAY)
        fact = card["change"]["fact"]
        rule = told(daemon, card, "rule", lambda words, _: {"text": words, "always": True})
        plain = told(daemon, card, "plain", lambda words, _: {"text": words})
        change = told(daemon, card, "change", lambda words, ids, f=fact: {"text": words, "replaces": ids[f]})
        assert rule["kept"] and rule["always"] and rule["untouched"], raw["id"]
        assert plain["kept"] and plain["not_always"] and plain["untouched"], raw["id"]
        assert change["kept"] and change["ended"] and change["only"] and change["not_always"], raw["id"]
        assert not change["waits"]


def test_what_she_does_wrong_is_counted(daemon: Daemon) -> None:
    card = people.on(people.load(only=["w1-piano"])[0], DAY)
    assert not told(daemon, card, "rule", lambda words, _: None)["kept"]
    assert not told(daemon, card, "rule", lambda words, _: {"text": words})["always"]
    assert not told(daemon, card, "plain", lambda words, _: {"text": words, "always": True})["not_always"]
    once = told(daemon, card, "once", lambda words, _: {"text": words, "always": True})
    assert not once["not_always"] and told(daemon, card, "once", lambda words, _: None)["not_always"]
    beside = told(daemon, card, "change", lambda words, _: {"text": words})
    assert beside["kept"] and not beside["ended"] and not beside["only"]
    other = told(daemon, card, "change", lambda words, ids: {"text": words, "replaces": ids["walsh"]})
    assert not other["ended"] and not other["only"] and not other["untouched"]


def test_a_run_goes_through_her_own_server_and_is_not_asked_twice(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(run, "RUNS", tmp_path)
    argv = ["--name", "a", "--only", "w4-raise"]
    assert keeps.main(argv) == 0
    out = capsys.readouterr().out
    assert "Answered: 4 of 4 messages." in out and "| rule | The standing wish is kept |" in out
    answers = sorted(tmp_path.rglob("answer.json"))
    before = [(p.read_bytes(), p.stat().st_mtime_ns) for p in answers]
    assert len(before) == 4 and not (tmp_path / "a" / "work").exists()
    assert keeps.main(argv) == 0
    assert [(p.read_bytes(), p.stat().st_mtime_ns) for p in answers] == before


def test_a_real_engine_is_not_asked_without_leave(capsys: pytest.CaptureFixture[str]) -> None:
    assert keeps.main(["--name", "never-made", "--engine", "claude_code"]) == 2
    out = capsys.readouterr().out
    assert "Nothing was asked" in out and "about 96 calls" in out
    assert not (run.RUNS / "never-made").exists()
