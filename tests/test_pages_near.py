"""What is due today and tomorrow is said on every page, by code (`pages/near.py`)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, cast

from athena import called
from athena.app import Daemon
from athena.contracts import OwnSet, PageNear
from athena.own import kinds
from athena.pages.near import near
from athena.report import compute
from own_kit import DAY, made, pottery, put

NEXT = "2027-01-12"


def _own() -> OwnSet:
    own = cast(Any, pottery())
    day = {"type": "day"}
    name = {"key": "name", "label": "what", "type": "words"}
    done = {"key": "done", "label": "done on", **day}
    own["kinds"] += [
        {"key": "task", "name": "task", "plural": "tasks", "title": "name"}
        | {"fields": [name, {"key": "due", "label": "by when", **day}, done]},
        {"key": "stop", "name": "stop", "plural": "stops", "title": "name"}
        | {"fields": [name, {"key": "day", "label": "day", **day}, done]},
        {"key": "visit", "name": "visit", "plural": "visits", "title": "name"}
        | {"fields": [name, {"key": "often", "label": "how often", "type": "rhythm"}]},
    ]
    own["lists"] += [
        {"key": "todo", "label": "To do", "kind": "task", "order": [{"by": "due"}]}
        | {"where": [{"field": "done", "filled": False}]},
        {"key": "did", "label": "Done", "kind": "task", "order": [{"by": "done"}]}
        | {"where": [{"field": "done", "filled": True}]},
        {"key": "way", "label": "The way", "kind": "stop", "order": [{"by": "day"}]},
    ]
    return cast(OwnSet, own)


def _said(n: PageNear | None) -> list[tuple[str, str]]:
    return [(r["title"], r["day"]) for r in n["rows"]] if n else []


def _on_home(daemon: Daemon) -> list[tuple[str, str, str]]:
    """What Home tells of the project at that moment, in the evening."""
    now = datetime(2027, 1, 11, 18, tzinfo=compute.ZONE)
    lines = [*called.lines(daemon, now), *called.tomorrow(daemon, now)]
    return [(t.ref, t.how, t.day) for line in lines for t in line.things]


def test_what_is_due_comes_first_and_then_what_was_missed(daemon: Daemon) -> None:
    own = _own()
    space = made(daemon, own)
    put(daemon, space, "kiln:big", {"name": "Big firing", "on": NEXT})  # its passed day asks: still open
    put(daemon, space, "kiln:gone", {"name": "Fired already", "on": NEXT, "state": "fired"})
    put(daemon, space, "task:form", {"name": "Send the form", "due": "2027-01-08"})
    put(daemon, space, "task:sent", {"name": "Sent already", "due": DAY, "done": DAY})
    put(daemon, space, "stop:doctor", {"name": "The doctor", "day": DAY})
    put(daemon, space, "stop:past", {"name": "Long ago", "day": "2027-01-02"})  # was there, or not: unknown
    put(daemon, space, "stop:later", {"name": "In a while", "day": "2027-01-14"})
    rows = kinds.records(daemon, space)
    got = near(own, rows, DAY)
    assert _said(got) == [("The doctor", DAY), ("Big firing", NEXT), ("Send the form", "2027-01-08")]
    assert got is not None and [r["how"] for r in got["rows"]] == ["today", "tomorrow", "late"]
    assert [(r["of"], r["how"], r["day"]) for r in got["rows"]] == _on_home(daemon)  # one rule for both
    # what lay before her first page is not late, and a day without anything says nothing
    assert _said(near(own, rows, DAY, "2027-01-10T09:00")) == [("The doctor", DAY), ("Big firing", NEXT)]
    assert near(own, rows, "2027-03-01", "2027-02-28") is None


def test_a_day_she_drafted_is_told_as_hers_and_never_as_missed(daemon: Daemon) -> None:
    own = _own()
    space = made(daemon, own)
    draft: Any = {"kind": "task", "key": "ask", "fields": {"name": "Ask around", "due": DAY}}
    kinds.put_own(daemon, space, [draft], by="athena", origin="model", change=1)
    rows = kinds.records(daemon, space)
    got = near(own, rows, DAY)
    assert got and got["rows"] == [
        {"of": "task:ask", "title": "Ask around", "day": DAY, "how": "today", "drafted": True}
    ]
    assert near(own, rows, NEXT) is None
    # beside something of the person's own it steps aside, as on Home
    put(daemon, space, "task:form", {"name": "Send the form", "due": DAY})
    assert _said(near(own, kinds.records(daemon, space), DAY)) == [("Send the form", DAY)]


def test_what_another_one_does_is_not_due_and_a_passed_day_asks(daemon: Daemon) -> None:
    own = _own()
    cast(Any, own)["kinds"][-3]["fields"].append(
        {"key": "who", "label": "who", "type": "choice", "choices": ["Lea", "Tom"]}
    )
    space = made(daemon, own)
    put(daemon, space, "task:hers", {"name": "Book the van", "due": DAY, "who": "Lea"})
    put(daemon, space, "task:his", {"name": "Call the bank", "due": DAY, "who": "Tom"})
    put(daemon, space, "kiln:big", {"name": "Big firing", "on": "2027-01-09"})
    got = near(own, kinds.records(daemon, space), DAY, "", {"lea"})
    assert got and [(r["of"], r["how"]) for r in got["rows"]] == [
        ("task:hers", "today"),
        ("kiln:big", "asks"),
    ]
    assert got["rows"][1]["title"].endswith("?")


def test_what_comes_every_week_is_never_missed_for_the_next_time_takes_its_place(daemon: Daemon) -> None:
    """Nobody ticks off somebody else's daily walk: it was "was due" on the second day."""
    own = _own()
    cast(Any, own)["kinds"][-1]["fields"][-1]["last"] = "seen"
    cast(Any, own)["kinds"][-1]["fields"].append({"key": "seen", "label": "last", "type": "day"})
    space = made(daemon, own)
    old = {"seen": "2027-01-04"}
    put(daemon, space, "visit:walk", {"name": "Walk", "often": "every day", **old})
    put(daemon, space, "visit:cook", {"name": "Cook", "often": "tue fri", **old})
    put(daemon, space, "visit:shop", {"name": "Shop", "often": "sat", **old})
    put(daemon, space, "visit:filter", {"name": "Change the filter", "often": "every 5 days", **old})
    got = near(own, kinds.records(daemon, space), DAY)
    # and nobody has to hear the day before of what they do every few days
    assert _said(got) == [("Walk", DAY), ("Change the filter", "2027-01-09")]


def test_what_comes_again_is_near_on_its_day_and_many_are_counted(daemon: Daemon) -> None:
    own = _own()
    space = made(daemon, own)
    cast(Any, own)["kinds"][-1]["fields"][-1]["last"] = "seen"
    cast(Any, own)["kinds"][-1]["fields"].append({"key": "seen", "label": "last", "type": "day"})
    own["kinds"][-1]["fields"].append({"key": "of", "label": "whose", "type": "link", "kind": "glaze"})
    kinds.put_set(daemon, space, own, by="athena", words="")
    put(daemon, space, "glaze:ruth", {"name": "Ruth"})
    put(daemon, space, "visit:walk", {"name": "Walk the dog", "often": "mon", "of": "ruth"})
    for n in range(4):
        put(daemon, space, f"task:t{n}", {"name": f"Task {n}", "due": NEXT})
    got = near(own, kinds.records(daemon, space), DAY)
    assert got is not None and got["more"] == 2 and len(got["rest"]) == 2
    walk = {"of": "visit:walk", "title": "Walk the dog", "day": DAY, "how": "today", "who": "Ruth"}
    assert got["rows"][0] == walk
    own["kinds"][-1]["fields"].append(
        {"key": "steps_in", "label": "steps in", "type": "link", "kind": "glaze"}
    )
    kinds.put_set(daemon, space, own, by="athena", words="")
    put(daemon, space, "glaze:tom", {"name": "Tom"})
    put(
        daemon, space, "visit:walk", {"name": "Walk the dog", "often": "mon", "of": "ruth", "steps_in": "tom"}
    )
    assert (
        "who" not in near(own, kinds.records(daemon, space), DAY)["rows"][0]
    )  # whose it is, only the page knows
