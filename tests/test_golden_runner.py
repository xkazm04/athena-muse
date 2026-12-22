"""The golden-path runner's cases and rules (scripts/golden), checked without a browser.

The runner walks each of the 50 golden paths through the real app; this keeps its case list equal to the
daemon's catalogue, its scripted persona's policy pressing every way out of a question card, a model
persona's replies read strictly (anything unreadable falls back to the scripted policy), and the report
counting what failed per path.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest

from athena.buildup import golden

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "golden"))

import cases  # noqa: E402
import persona  # noqa: E402
import report  # noqa: E402


def test_the_case_list_is_the_fifty_golden_paths() -> None:
    got = cases.load()
    assert [c.id for c in got] == [p["id"] for p in golden.paths()]
    assert [c.n for c in got] == list(range(1, 51))
    for c, p in zip(got, golden.paths(), strict=True):
        assert (c.budget, c.intake, c.archetype, c.develop) == (
            p["budget"],
            p["intake"],
            p["archetype"],
            p["develop"]["path"],
        )
        assert c.tiles == tuple(t["id"] for t in p["blueprint"]["tiles"])


def test_a_selection_reads_ranges_numbers_and_ids_in_the_catalogues_order() -> None:
    all_ = cases.load()
    assert [c.n for c in cases.parse("3,1-2,release-date", all_)] == [1, 2, 3]
    assert len(cases.parse("1-50", all_)) == 50
    with pytest.raises(ValueError):
        cases.parse("51", all_)
    with pytest.raises(ValueError):
        cases.parse("no-such-path", all_)


def test_the_scripted_persona_presses_every_way_out_of_a_card() -> None:
    seen = {cases.way(n, i) for n in range(1, 51) for i in range(1, 10)}
    assert seen == set(cases.WAYS)
    assert [cases.way(1, i) for i in range(1, 7)] == ["pick", "own", "assume", "decide", "pick", "pick"]
    assert [cases.way(5, i) for i in range(5, 8)] == ["rest", "rest", "rest"]
    assert sum(cases.changes_before_sign(n) for n in range(1, 51)) == 16


def test_in_its_own_words_it_names_an_option_athena_did_not_suggest() -> None:
    q = {
        "rec": "a",
        "options": [
            {"v": "a", "label": "A"},
            {"v": "b", "label": "B", "locked": "rule"},
            {"v": "c", "label": "C"},
        ],
    }
    assert cases.own_words(q) == "C"
    assert cases.own_words({"rec": "a", "options": [{"v": "a", "label": "A"}]}) == "A"


def _q(kind: str = "choice") -> dict[str, Any]:
    return {
        "kind": kind,
        "options": [
            {"value": "x", "label": "X"},
            {"value": "y", "label": "Y", "locked": "rule"},
            {"value": "z", "label": "Z"},
        ],
    }


def test_a_model_personas_answer_is_read_strictly() -> None:
    assert persona.parse_step({"way": "pick", "pick": [1]}, _q()) == persona.Step("pick", ["x"])
    assert persona.parse_step({"way": "pick", "pick": [1, 3]}, _q("multi")) == persona.Step(
        "pick", ["x", "z"]
    )
    assert persona.parse_step({"way": "pick", "pick": [1, 3]}, _q()) is None  # one for a choice
    assert persona.parse_step({"way": "pick", "pick": [2]}, _q()) is None  # a locked option
    assert persona.parse_step({"way": "pick", "pick": [9]}, _q()) is None
    assert persona.parse_step({"way": "own", "words": "  only weekdays "}, _q()) == persona.Step(
        "own", words="only weekdays"
    )
    assert persona.parse_step({"way": "own", "words": ""}, _q()) is None
    assert persona.parse_step({"way": "decide"}, _q()) == persona.Step("decide")
    assert persona.parse_step({"way": "guess"}, _q()) is None


def test_a_model_personas_review_scores_one_to_five_and_names_only_real_questions() -> None:
    r = persona.parse_review({"understood": 4, "change": ["goal", "nope"], "note": "close"}, ["goal", "pace"])
    assert r == persona.Review(understood=4, change=["goal"], note="close")
    assert persona.parse_review({"understood": 6}, ["goal"]) is None
    assert persona.parse_review({"understood": "4"}, ["goal"]) is None


def _record(n: int, **over: Any) -> dict[str, Any]:
    rec: dict[str, Any] = {
        "n": n,
        "id": f"path-{n}",
        "title": f"Path {n}",
        "end": "done",
        "blocker": None,
        "budget": 5,
        "asked": 4,
        "ways": {"pick": 2, "own": 1, "decide": 1},
        "decide_for_me": 1,
        "athena_alone": 0,
        "changed_before_sign": 0,
        "changed_after_build": None,
        "signatures": {"held": 2, "declined": 0, "edited": 0},
        "understood": None,
        "t_first_sketch_s": 0.4,
        "t_overview_s": 1.2,
        "intake": {"want": "interview", "got": "interview", "ok": True},
        "archetype": {"want": "flow", "got": "flow", "ok": True},
        "panels": {"want": ["a", "b"], "got": ["a", "b"], "missing": [], "ok": True},
        "develop": {"want": "grow", "suggested": "grow", "ok": True},
        "turn": {"ok": True},
        "console_errors": [],
        "beyond_loopback": [],
        "screens": {
            "use@1280x720": {
                "small": [],
                "cut": [],
                "outside": [],
                "panels": [{}, {}],
                "stage_scrolls": False,
            }
        },
    }
    rec.update(over)
    return rec


def test_the_report_says_what_failed_per_path_and_sums_the_measures(tmp_path: Path) -> None:
    bad = _record(
        2,
        asked=7,
        panels={"want": ["a", "b"], "got": [], "missing": ["a", "b"], "ok": False},
        screens={
            "use@1280x720": {
                "small": [],
                "cut": [{"at": "lm-pt", "how": "ellipsis", "text": "Forec"}],
                "outside": [],
                "panels": [],
                "stage_scrolls": True,
            }
        },
    )
    for r in (_record(1), bad):
        d = tmp_path / f"{r['n']:02d}-{r['id']}"
        d.mkdir()
        (d / "run.json").write_text(json.dumps(r), encoding="utf-8")
    (tmp_path / "meta.json").write_text(
        json.dumps({"engine": "scripted", "persona": "scripted"}), encoding="utf-8"
    )
    out = report.write(tmp_path)
    assert out["asked"] == 11 and out["budget"] == 10 and out["over_budget"] == 1 and out["panels_ok"] == 1
    paths = json.loads((tmp_path / "report.json").read_text(encoding="utf-8"))["paths"]
    assert paths[0]["failures"] == []
    assert paths[1]["failures"] == [
        "asked 7 over a budget of 5",
        "Use lacks 2 of 2 blueprint panels",
        "1 texts cut",
        "Use scrolls at 1280 x 720",
    ]
    md = (tmp_path / "report.md").read_text(encoding="utf-8")
    assert "Simulated" in md and "| 2 |" in md
