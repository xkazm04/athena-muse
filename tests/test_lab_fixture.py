"""The labs the window is tested on are what the daemon's rules make of the invented design."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "lab_fixture.py"


@pytest.fixture(scope="module")
def script() -> ModuleType:
    spec = importlib.util.spec_from_file_location("lab_fixture", SCRIPT)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules["lab_fixture"] = module
    spec.loader.exec_module(module)
    return module


def test_the_committed_labs_are_what_the_rules_make(script: ModuleType) -> None:
    assert script.main(["--check"]) == 0


def test_they_cover_the_sizes_a_lab_grows_through(script: ModuleType) -> None:
    labs = script.build()
    assert [len(x["points"]) for x in labs.values()] == [0, 14, 30, 32, 93]
    whole = labs["whole"]
    assert whole["clashes"] and whole["ideas"] and whole["asks"][0]["kind"] == "clash"
    assert any(p["state"] == "draft" for p in whole["points"])
    known = {p["id"] for p in whole["points"]}
    for ask in whole["asks"]:
        assert set(ask["touches"]) <= known and ask["touches"]
