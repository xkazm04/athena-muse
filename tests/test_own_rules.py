"""The rules of a project's own page are written twice, for the daemon and for the page: they say the same."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from athena.own import rules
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
