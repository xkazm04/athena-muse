"""What the service gives a page beside its records (ADR 0177): when they were last here, words that must not
grow old, what is found, and who must not know."""

from __future__ import annotations

import json
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import OwnSet, PageLine, PagePromise, PageRecord
from athena.own import figures, kinds
from athena.pages import find, laying, live, plain, stand, visits
from own_kit import DAY, line, made, on, pottery, put


def test_a_visit_ends_when_they_stay_away(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    on(monkeypatch, DAY, 8)
    space = made(daemon)
    put(daemon, space, "kiln:big", {"name": "Big firing", "pieces": 12})
    put(daemon, space, "kiln:old", {"name": "Old firing"})
    visits.begin(daemon, space)
    assert visits.since(daemon, space, pottery()) is None  # the first time nothing is new
    on(monkeypatch, DAY, 9)
    put(daemon, space, "kiln:big", {"pieces": 14})
    visits.seen(daemon, space)
    on(monkeypatch, DAY, 11)
    visits.begin(daemon, space)  # shown anew: the same visit
    assert visits.since(daemon, space, pottery()) is None

    on(monkeypatch, "2027-01-13")
    kinds.taken(daemon, space, ["kiln:old"], by="athena", change=line(daemon, space, "athena"))
    put(daemon, space, "kiln:new", {"name": "New one"})
    kinds.taken(daemon, space, ["kiln:new"], by="athena", change=line(daemon, space, "athena"))
    put(daemon, space, "kiln:big", {"pieces": 20})
    on(monkeypatch, "2027-01-14")
    visits.begin(daemon, space)
    since = visits.since(daemon, space, pottery())
    assert since is not None and since["day"] == DAY
    assert since["gone"] == [{"kind": "kiln", "key": "old", "title": "Old firing", "day": "2027-01-13"}]
    [big] = [r for r in kinds.records(daemon, space) if r["key"] == "big"]
    assert big["turn"] > since["turn"]
    assert [w["fields"]["pieces"] for w in big["was"] if w["turn"] <= since["turn"]] == [12, 14]


def test_what_they_told_and_pressed_is_no_news_to_them(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Told on Monday, shown on Tuesday under "Since you were here": the page told them their own words."""
    on(monkeypatch, DAY, 8)
    space = made(daemon)
    put(daemon, space, "kiln:big", {"name": "Big firing", "pieces": 12})
    visits.begin(daemon, space)
    on(monkeypatch, "2027-01-13", 8)
    visits.begin(daemon, space)
    plan = laying.Plan(told=[{"kind": "kiln", "key": "big", "fields": {"pieces": 20}}])
    laid = laying.lay(daemon, space, plan, plain.promise(pottery()), "Twenty pieces are in it")
    since = visits.since(daemon, space, pottery())
    assert since is not None and laid.line > since["turn"] and since["mine"] == [laid.line]
    on(monkeypatch, "2027-01-14", 8)
    visits.begin(daemon, space)
    since = visits.since(daemon, space, pottery())
    assert since is not None and since["turn"] == laid.line and since["mine"] == []


def _rows(daemon: Daemon) -> tuple[str, list[PageRecord]]:
    space = made(daemon)
    put(daemon, space, "value:limit", {"value": 30})
    put(daemon, space, "glaze:green", {"name": "\u00c9meraude", "lead": "none"})
    put(daemon, space, "kiln:big", {"name": "Big firing", "pieces": 12, "glaze": "green"})
    put(daemon, space, "kiln:small", {"name": "Small one", "pieces": 5})
    return space, kinds.records(daemon, space)


def test_words_stand_only_while_what_they_rest_on_does(daemon: Daemon) -> None:
    space, rows = _rows(daemon)
    rests = ["kiln:big.pieces", "value:limit", "figure:room", "kiln:small", "kiln:big.on"]
    worked = figures.figures(pottery(), rows, DAY)
    kept: PageLine = {
        **{"id": "card:kiln:big", "name": "The big one", "line": "Nearly half full"},  # type: ignore[typeddict-item]
        "rests_on": rests,
        "held": json.loads(json.dumps(live.held(rests, rows, worked))),
    }
    assert [kept["held"][r] for r in rests] == [12, 30, 13, rows[-1]["fields"], None]
    assert live.standing([kept], rows, worked) == [kept]
    # another field of the same record moves nothing; one it rests on does
    put(daemon, space, "kiln:big", {"name": "The largest"})
    now = kinds.records(daemon, space)
    assert live.standing([kept], now, figures.figures(pottery(), now, DAY)) == [kept]
    put(daemon, space, "kiln:big", {"on": "2027-01-20"})
    now = kinds.records(daemon, space)
    assert live.standing([kept], now, figures.figures(pottery(), now, DAY)) == []
    put(daemon, space, "kiln:big", empty=["on"])
    now = kinds.records(daemon, space)
    assert live.standing([kept], now, figures.figures(pottery(), now, DAY)) == [kept]


def test_a_record_is_found_by_any_word_it_holds(daemon: Daemon) -> None:
    _, rows = _rows(daemon)
    held = {"kiln"}
    [green, big] = find.among(pottery(), rows, "emer", held)
    assert (green["of"], green["title"], green["opens"]) == ("glaze:green", "\u00c9meraude", False)
    assert (big["of"], big["field"], big["text"], big["opens"]) == (
        "kiln:big",
        "glaze",
        "\u00c9meraude",
        True,
    )
    assert [f["of"] for f in find.among(pottery(), rows, "firing big", held)] == ["kiln:big"]
    assert find.among(pottery(), rows, "firing gas", held) == []
    assert find.among(pottery(), rows, "  ", held) == []
    text = " ".join(["word"] * 60 + ["needle"] + ["more"] * 60)
    assert "needle" in find._around(text, "needle") and len(find._around(text, "needle")) < 130


def test_who_must_not_know_stands_in_the_promise_and_gets_no_message() -> None:
    raw: dict[str, Any] = {**pottery(), "question": "Is there room?", "answer": "room"}
    raw |= {"reads": {}, "changes": {"value": ["limit", "sold"]}}
    raw["leaves"] = [{"label": "Ask her", "does": "propose", "to": "Aunt Jo, grandma"}]
    raw["kept_from"] = [{"who": "Grandma", "what": "the book", "until": None}]
    stood, extra = stand._read(raw, [])
    assert extra == [] and stood.promise["kept_from"] == [{"who": "Grandma", "what": "the book"}]
    assert _wrong(stood.own, stood.promise) == ['"Ask her" goes to Grandma, who must not know of it']
    raw["kept_from"] = [{"who": "Grandma", "what": "the book", "until": "in May"}]
    assert _wrong(*_two(raw)) == ['kept_from, Grandma: "until" is a day (2027-05-08)']
    raw["kept_from"] = [{"who": "Grandma"}]
    assert _wrong(*_two(raw)) == ["each of kept_from says who must not know, and of what"]
    raw["kept_from"] = [{"who": "Jo", "what": "the book"}]  # names are compared, not guessed at
    assert _wrong(*_two(raw)) == []


def _two(raw: dict[str, Any]) -> tuple[OwnSet, PagePromise]:
    stood, _ = stand._read(raw, [])
    return stood.own, stood.promise


def _wrong(own: OwnSet, promise: PagePromise) -> list[str]:
    return [f for f in stand.faults(own, promise, DAY) if "kept_from" in f or "must not" in f]
