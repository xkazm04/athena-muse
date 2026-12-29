"""The 105 kept projects of simulated people (`tests/pages/cases`): which of their days call, and which stay
silent and why (ADR 0188). A change of the rule shows here as a day more or a day less."""

from __future__ import annotations

import json
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pytest

from athena.own.calls import calls

CASES = sorted((Path(__file__).parent / "pages" / "cases").glob("*.json"))
#: What the invented person of a theme is called on their page, where it is not "me".
NAMES = {"flat": "tereza", "gym": "lea", "table": "yasmin"}
#: Days that were still to come, are nobody else's and are not done, and call nobody. One is no day to act on.
#: A second offer is missed: that it is left out of the total stood there when its day was set, and five tasks
#: of these sets that are done (`flat.s3-sit`, `flat.s3w1`, `gym.s3-sit`, `knee.s3-sit`) look just the same.
SILENT = {
    "bikes.s2w2 bike.rest_until": "how long a bike rests",
    "gym.mo cost.expected_from": "MISSED: `spare` reads as `done` does",
    "gym.mo cost.expected_by": "MISSED: `spare` reads as `done` does",
    "gym.s5 cost.expected": "MISSED: `spare` reads as `done` does",
}
#: A day beside another one: the last day of something, what a rhythm was moved to, a drafted day beside it.
BESIDE = {"last_day", "to", "moved_to", "next_day", "day_draft", "for_op"}


def _case(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]], str, set[str]]:
    kept = json.loads(path.read_text(encoding="utf-8"))
    own = kept["stand"]
    own["kinds"] = [k for k in own["kinds"] if "key" in k]
    theme = path.stem.partition(".")[0]
    return own, kept["records"], kept["today"], {"me", "you", NAMES.get(theme, "me")}


def _drafts(records: list[dict[str, Any]]) -> dict[str, set[str]]:
    """What she only drafted there: a kept record is hers whole, or it is the person's."""
    return {f"{r['kind']}:{r['key']}": set(r) for r in records if r.get("assumed")}


def _after(day: str, days: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=days)).isoformat()


def test_every_day_to_come_calls_on_its_day_or_is_named_here() -> None:
    called, silent = 0, Counter[str]()
    for path in CASES:
        own, records, today, me = _case(path)
        on: dict[str, set[str]] = {}
        for k in own["kinds"]:
            for f in (f for f in k["fields"] if f["type"] == "day" and f["key"] not in BESIDE):
                for r in (r for r in records if r["kind"] == k["key"]):
                    day = r.get(f["key"])
                    if not isinstance(day, str) or day <= today:
                        continue
                    if day not in on:
                        on[day] = {c.of for c in calls(own, records, day, me) if c.how == "today"}
                    if f"{r['kind']}:{r['key']}" in on[day]:
                        called += 1
                    elif not _settled(r, me):
                        silent[f"{path.stem} {k['key']}.{f['key']}"] += 1
    assert set(silent) == set(SILENT)
    assert called == 835


def test_nothing_she_only_drafted_is_ever_behind_its_day() -> None:
    behind = Counter[bool]()
    for path in CASES:
        own, records, today, me = _case(path)
        drafts = _drafts(records)
        for days in (0, 1, 7, 21):
            day = _after(today, days)
            late = {c.of for c in calls(own, records, day, me) if c.how in ("late", "asks")}
            for of in late:
                behind[of in drafts] += 1
            left = {c.of for c in calls(own, records, day, me, "", drafts) if c.how in ("late", "asks")}
            assert left == late - drafts.keys()
    assert behind == {True: 262, False: 141}


def _settled(r: dict[str, Any], me: set[str]) -> bool:
    """Done, or somebody else's by name."""
    done = any(r.get(f) is True for f in ("done", "sent", "paid", "taken"))
    who = str(r.get("who") or r.get("ask") or "").casefold()
    return done or (who != "" and not me & set(who.split()) and who != "both")


@pytest.mark.parametrize("days", [0, 1, 7, 21])
def test_no_project_has_more_than_three_things_to_say_on_a_day(days: int) -> None:
    for path in CASES:
        own, records, today, me = _case(path)
        found = calls(own, records, _after(today, days), me)
        assert len({c.of for c in found}) == len(found)
        behind = {"asks": "behind", "late": "behind", "near": "today"}
        assert len({behind.get(c.how, c.how) for c in found}) <= 3
