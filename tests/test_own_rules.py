"""The rules of a project's own page are written twice, for the daemon and for the page: they say the same."""

from __future__ import annotations

import itertools
import json
from pathlib import Path

import pytest

from athena.own import rules, uses
from athena.own.figures import lists
from own_sets_kit import NODE, made, told_by_javascript, told_by_python

CASES = sorted((Path(__file__).resolve().parent / "pages" / "cases").glob("*.json"))
#: How many made-up projects are asked of both.
MADE = 500


@pytest.mark.skipif(NODE is None, reason="node is not installed")
def test_the_kept_and_the_made_up_projects_are_told_the_same_letter_by_letter(tmp_path: Path) -> None:
    kept = [json.loads(p.read_text(encoding="utf-8")) for p in CASES]
    # each kept project on its own day, and three weeks later with nothing entered since
    later = [{**c, "today": rules.iso((rules.day0(c["today"]) or 0) + 21)} for c in kept]
    cases = [*kept, *later, *(made(seed) for seed in range(MADE))]
    names = [
        *(p.stem for p in CASES),
        *(f"{p.stem} later" for p in CASES),
        *(f"made {n}" for n in range(MADE)),
    ]
    page = told_by_javascript(cases, tmp_path)
    assert len(page) == len(cases)
    other = [n for n, case, said in zip(names, cases, page, strict=True) if told_by_python(case) != said]
    assert other == []


REPAIRS = {
    "kinds": [
        {
            "key": "repair",
            "title": "name",
            "fields": [
                {"key": "name", "type": "words"},
                *({"key": k, "type": "day"} for k in ("promised", "again", "ready")),
                {"key": "hours", "type": "number"},
            ],
        }
    ],
    "values": [{"key": "most", "label": "Most hours", "type": "number"}],
    "figures": [
        {"key": k, "rule": {"count": "repair", "where": where}}
        for k, where in {
            "late": [{"field": "ready", "after": {"field": "promised"}}],
            "early": [{"field": "ready", "before": {"field": "promised"}}],
            "late_again": [{"field": "ready", "after": {"field": ["again", "promised"]}}],
            "due": [{"field": ["again", "promised"], "within_days": 7}],
            "no_day": [{"field": ["again", "promised"], "filled": False}],
            "over": [{"field": "hours", "over": {"value": "most"}}],
            "under": [{"field": "hours", "under": {"value": "most"}}],
        }.items()
    ]
    + [{"key": "on_time", "rule": {"minus": [5, "over"]}}],
    "lists": [
        {"key": "next", "kind": "repair", "order": [{"by": ["again", "promised"]}]},
        {
            "key": "long",
            "kind": "repair",
            "where": [{"field": "hours", "over": {"value": "most"}}],
            "states": {"known": "{n} too long", "unknown": "Nobody has said what is too long"},
        },
    ],
}


def _repairs(**fields: dict[str, object]) -> list[dict[str, object]]:
    return [{"kind": "repair", "key": k, **f} for k, f in fields.items()]


def _kept(records: list[dict[str, object]]) -> list[dict[str, object]]:
    """As the store has them."""
    return [
        {
            **{"kind": r["kind"], "key": r["key"], "changed": "2027-01-10", "turn": 1},
            "fields": {k: v for k, v in r.items() if k not in ("kind", "key")},
            "source": {"origin": "person", "day": "2027-01-10"},
        }
        for r in records
    ]


def test_a_day_beside_another_the_first_filled_field_and_a_limit_of_the_project() -> None:
    rows = _repairs(
        late={"promised": "2027-01-10", "ready": "2027-01-12", "hours": 9},
        on_the_day={"promised": "2027-01-12", "ready": "2027-01-12", "hours": 8},
        moved={"promised": "2027-01-05", "again": "2027-01-14", "ready": "2027-01-13", "hours": 0},
        never_promised={"ready": "2027-01-12"},
        not_ready={"promised": "2027-01-02", "again": ""},
    )
    most = {"kind": "value", "key": "most", "value": 8}

    def said(records: list[dict[str, object]]) -> dict[str, object]:
        return {k: f.get("value") for k, f in rules.figures(REPAIRS, records, "2027-01-11").items()}

    # who has no promised day is not late, who is not ready is neither late nor early, on the day is in time
    assert said([*rows, most]) == {
        **{"late": 2, "early": 0, "late_again": 1, "due": 2, "no_day": 1},
        **{"over": 1, "under": 1, "on_time": 4},
    }
    # a limit nobody has told: how many are over it is not known, and that is not "none"
    for untold in (rows, [*rows, {**most, "value": ""}]):
        found = rules.figures(REPAIRS, untold, "2027-01-11")
        assert [found[k].get("value") for k in ("over", "under", "due")] == [None, None, 2]
        assert found["over"]["why"] == found["under"]["why"] == "Most hours is not told yet"
        assert found["on_time"].get("value") is None  # and so is what is worked out from it
        assert rules.shown(REPAIRS, untold, "2027-01-11", "long") == []
        assert rules.unsure(REPAIRS, untold, "2027-01-11") == {"long": "Most hours is not told yet"}
        [long] = [x for x in lists(REPAIRS, _kept(untold), "2027-01-11") if x["key"] == "long"]  # type: ignore[arg-type]
        assert long["in_words"] == "Nobody has said what is too long"
    assert rules.unsure(REPAIRS, [*rows, most], "2027-01-11") == {}
    order = [r["key"] for r in rules.shown(REPAIRS, rows, "2027-01-11", "next")]
    assert order == ["not_ready", "late", "on_the_day", "moved", "never_promised"]


@pytest.mark.skipif(NODE is None, reason="node is not installed")
def test_the_page_says_the_same_of_what_is_empty(tmp_path: Path) -> None:
    days: tuple[object, ...] = (None, "", "2027-01-05", "2027-01-11", "2027-01-20")
    rows = [
        {"kind": "repair", "key": f"r{i}", "name": f"R{i}", "promised": a, "again": b, "ready": c, "hours": i}
        for i, (a, b, c) in enumerate(itertools.product(days, days, days))
    ]
    cases = [
        {"stand": REPAIRS, "records": [*rows, *value], "today": "2027-01-11"}
        for value in (
            [],
            [{"kind": "value", "key": "most", "value": 0}],
            [{"kind": "value", "key": "most", "value": 40}],
        )
    ]
    assert told_by_javascript(cases, tmp_path) == [told_by_python(c) for c in cases]


def test_a_page_is_given_the_fields_and_values_the_new_forms_look_at() -> None:
    assert uses.fields(REPAIRS) == {"repair": ["promised", "again", "ready", "hours"]}  # type: ignore[arg-type]
    assert uses.values(REPAIRS) == ["most"]  # type: ignore[arg-type]
