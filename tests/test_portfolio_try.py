"""scripts/portfolio_try.py: it starts only on a yes to real calls, makes few of them, and says what came, how
long it took and what it cost (ADR NEXT-sp)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest

from athena.engine import EngineError
from portfolio_kit import READ, Model, runs_on

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import portfolio_try


def _args(tmp_path: Path, *more: str) -> list[str]:
    return ["--data", str(tmp_path / "d"), "--out", str(tmp_path / "o.json"), *more]


def _wrote(tmp_path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = json.loads((tmp_path / "o.json").read_text(encoding="utf-8"))
    return rows


def test_it_refuses_without_the_yes_too_many_calls_and_a_folder_in_use(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert portfolio_try.main(_args(tmp_path)) == 2 and "real call" in capsys.readouterr().out
    for n in ("0", "11"):
        assert portfolio_try.main(_args(tmp_path, "--yes-real", "--n", n)) == 2
        assert "1 to 10" in capsys.readouterr().out
    assert not (tmp_path / "d").exists()
    (tmp_path / "d").mkdir()
    (tmp_path / "d" / "athena.db").write_text("x")
    assert portfolio_try.main(_args(tmp_path, "--yes-real")) == 2
    assert (tmp_path / "d" / "athena.db").read_text() == "x" and not (tmp_path / "o.json").exists()


def test_on_the_simulated_engine_it_goes_through_and_costs_nothing(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert portfolio_try.main(_args(tmp_path, "--yes-real", "--engine", "scripted")) == 0
    page, *stands = _wrote(tmp_path)
    assert page["what"] == "page" and page["page"].startswith("(Simulated)")
    assert [s["of"] for s in stands] == ["Flat in Vinohrady", "The studio's site"]
    assert all(s["stand"].startswith("(Simulated)") and s["calls"] == 0 for s in stands)
    assert "0 calls" in capsys.readouterr().out


def test_with_a_model_it_says_what_came_and_what_did_not(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    engine = Model("The bank answered.\n\nTwo flats are left.", READ, EngineError("no answer"), "Quiet.")
    runs_on(monkeypatch, engine)
    assert portfolio_try.main(_args(tmp_path, "--yes-real", "--n", "4")) == 0
    page, flat, site, before = _wrote(tmp_path)
    assert (page["words"], page["lead_words"], page["calls"]) == (7, 3, 1)
    assert (flat["category"], flat["stand"], flat["letters"]) == ("Home", READ["stand"], len(READ["stand"]))
    assert site["failed"] == "no answer" and before["page"] == "Quiet." and before["of"] < page["of"]
    assert len(engine.sent) == 4 and "Vinohrady (simulated)" in engine.user(0)
    out = capsys.readouterr().out
    assert "The bank answered." in out and "Failed: no answer" in out and "4 calls" in out


@pytest.mark.parametrize(
    ("n", "only", "what"),
    [
        (6, "", ["page", "stand", "stand", "page", "stand", "stand"]),
        (3, "pages", ["page"] * 3),
        (2, "stands", ["stand"] * 2),
    ],
)
def test_it_goes_by_turns_or_keeps_to_one(n: int, only: str, what: list[str]) -> None:
    projects = dict.fromkeys(portfolio_try.PROJECTS, "spc_1")
    plan = portfolio_try.asked(n, only, "2026-12-01", projects)
    assert [w for w, _ in plan] == what and len(set(plan)) == n
