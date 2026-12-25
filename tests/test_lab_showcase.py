"""The showcase's design in Think lab (ADR NEXT-a): the one the window's tests draw, reached by answers, on
the scripted engine and labelled simulated, so it can be looked at with `scripts/look.mjs`."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType

import pytest

from athena.app import Daemon
from athena.engine import showcase
from athena.errors import ApiError
from athena.lab import session

ROOT = Path(__file__).resolve().parents[1]
DRAWN = ROOT / "apps/desktop/src/lumen/lab/testing/labs.json"


@pytest.fixture(scope="module")
def script() -> ModuleType:
    spec = importlib.util.spec_from_file_location("showcase_lab", ROOT / "scripts" / "showcase_fixture.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_the_showcase_holds_the_ordered_design_with_a_question_waiting(
    script: ModuleType, daemon: Daemon
) -> None:
    space = script.lighthouse(daemon)
    now = session.view(daemon, space)
    drawn = json.loads(DRAWN.read_text(encoding="utf-8"))["ordered"]
    assert now["name"].endswith("(simulated)") and showcase.MARK in daemon.spaces.get(space)["brief"]
    assert daemon.spaces.engine_of(space) == ("scripted", "")
    for part in ("areas", "points", "links"):
        assert len(now[part]) == len(drawn[part])  # type: ignore[literal-required]
    assert {p["name"] for p in now["points"]} == {p["name"] for p in drawn["points"]}
    assert now["order"] == drawn["order"]
    assert [a["ask"] for a in now["asks"]] == [a["ask"] for a in drawn["asks"]]
    assert now["last"]["ask"] == drawn["last"]["ask"] and now["rounds"] == 8
    assert not any("dropped" in r for r in session.rounds(daemon, space))
    assert script.lighthouse(daemon) == space and session.view(daemon, space) == now  # made once
    script._check(daemon)  # and never taken for a person's own project


def test_it_can_be_taken_back_to_its_sentence(script: ModuleType, daemon: Daemon) -> None:
    space = script.lighthouse(daemon)
    for _ in range(7):
        now = session.undo(daemon, space)["lab"]
    assert not now["areas"] and not now["points"] and now["asks"][0]["ask"] == "What does a keeper collect?"
    with pytest.raises(ApiError):
        session.undo(daemon, space)
