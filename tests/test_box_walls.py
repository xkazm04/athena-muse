"""The walls of the sandbox, asked of Codex's own program where it is on this computer. No model is called.
Each wall is seen to be the rule's: with the rule taken out the probe finds it open.

No test here may reach the internet, so the probe is given an address nobody has (RFC 5737). That it finds an
open internet was seen by hand with the real address, network on, 28 December 2026."""

from __future__ import annotations

import json
import sys
import tempfile
from collections.abc import Mapping
from pathlib import Path

import pytest

from athena.runs import box
from athena.runs.agents import Codex, run_env

FOUND = Codex().find() if sys.platform == "win32" else None
pytestmark = pytest.mark.skipif(FOUND is None or box.native(FOUND) is None, reason="no Codex on this Windows")


@pytest.fixture(autouse=True)
def nowhere(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(box, "OUTSIDE", ("192.0.2.1", 443))


class Without(box.Box):
    """A box whose profile lacks something."""

    def __init__(self, data: Path, lacks: str) -> None:
        super().__init__(data)
        self.lacks = lacks

    def asked(self, place: box.Place, copy: Path, base: Mapping[str, str]) -> box.Asked:
        asked = super().asked(place, copy, base)
        if self.lacks == "private":
            del asked.rules[str(Path.home() / ".codex")]
        elif self.lacks == "repo":
            del asked.rules[str(place.repo)]
        elif self.lacks == "network":
            asked.network = True
        elif self.lacks == "git":
            asked.rules[str(place.git)] = "write"
        elif self.lacks == "temp":
            asked.env |= {"TEMP": tempfile.gettempdir(), "TMP": tempfile.gettempdir()}
            asked.rules = {k: v for k, v in asked.rules.items() if k != str(Path(tempfile.gettempdir()))}
        elif self.lacks == "copy":
            asked.rules[str(copy)] = "deny"
        return asked


def walls(data: Path, lacks: str = "") -> list[box.Wall] | None:
    assert FOUND is not None
    codex = box.native(FOUND)
    slot = box.claim(data, data)
    assert codex is not None and slot is not None
    return Without(data.resolve(), lacks).probe(codex, slot, run_env())


def test_every_wall_holds(tmp_path: Path) -> None:
    assert walls(tmp_path) == []
    made = box.Box(tmp_path)
    assert made.able(FOUND, run_env(), fresh=True) is None
    assert made._good is not None
    assert [one.name for one in (tmp_path / box.FOLDER).iterdir()] == [
        "01",
        box.STORE,
    ]  # the first is `walls`'


@pytest.mark.parametrize(
    ("lacks", "found"),
    [
        ("private", {"private"}),
        ("repo", {"private"}),
        ("network", {"computer"}),
        ("git", {"git"}),
        ("temp", {"temp", "private"}),  # the person's temp folder is one of those it must not read
        ("copy", {"copy"}),
    ],
)
def test_a_probe_finds_the_wall_whose_rule_is_gone(tmp_path: Path, lacks: str, found: set[str]) -> None:
    came = walls(tmp_path, lacks)
    if lacks == "copy" and came is None:  # it cannot even start in a closed folder
        return
    assert came is not None and set(came) == found


def test_what_the_probe_answers_holds_no_word_it_read(tmp_path: Path) -> None:
    held = (Path(__file__).parent / "fixtures" / "runs_box_probe.txt").read_text(encoding="utf-8")
    answers = json.loads(held.removeprefix("probe "))
    assert {word for wall in answers.values() for word in wall} == {"open", "closed"}
