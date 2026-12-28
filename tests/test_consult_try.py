"""scripts/consult_try.py: it starts only on a yes to real calls, and writes who chose what (ADR NEXT-co)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

from athena.consult import packet

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import consult_try


@pytest.fixture(autouse=True)
def _place(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(packet, "_places", dict(packet._places))


def test_it_refuses_without_the_yes_and_on_a_folder_in_use(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    args = ["--data", str(tmp_path / "d"), "--out", str(tmp_path / "o.json")]
    assert consult_try.main(args) == 2 and "real call" in capsys.readouterr().out
    assert not (tmp_path / "d").exists()
    (tmp_path / "d").mkdir()
    (tmp_path / "d" / "athena.db").write_text("x")
    assert consult_try.main([*args, "--yes-real"]) == 2


def test_on_the_simulated_engine_it_writes_who_chose_what(tmp_path: Path) -> None:
    out = tmp_path / "o.json"
    args = [
        "--yes-real",
        "--engine",
        "scripted",
        "--n",
        "3",
        "--data",
        str(tmp_path / "d"),
        "--out",
        str(out),
    ]
    assert consult_try.main(args) == 0
    wrote = json.loads(out.read_text(encoding="utf-8"))
    assert wrote["summary"]["simulated"] is True and wrote["summary"]["questions"] == 3
    assert wrote["summary"]["makers"]["openai"]["said"] == 3
    assert wrote["summary"]["makers"]["anthropic"]["own"] == 3
    assert len(consult_try.golden()) > 20
