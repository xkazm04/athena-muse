"""What makes one record one (ADR NEXT-q): a reading is known by its metric, subject and time, a request
or a promise with no key of its own by who, when and what. What was kept under the older keys goes on
being revised where it is, never doubled, here and on the other side of a shared project."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.errors import ApiError
from athena.records import store as records_store
from athena.records.actions import TOOLS, execute, put_as
from athena.records.kinds import key_of
from people_kit import Side, exchange, join, share
from records_kit import project, stat

AT = "2026-12-01T09:00:00Z"
A, B, C = "Flat A", "Flat B", "Flat C"


def rent(value: float, subject: str | None = None, **more: Any) -> dict[str, Any]:
    out = stat(value, AT, "rent") | more
    return out if subject is None else out | {"subject": subject}


def asked(what: str, **more: Any) -> dict[str, Any]:
    return {"asked_by": "Lumen", "what": what, "received_at": AT, "status": "open", **more}


def promised(what: str) -> dict[str, Any]:
    return {
        "promised_by": "Me",
        "promised_to": "Lumen",
        "what": what,
        "made_at": AT,
        "status": "open",
        "source": "a call",
    }


def old_key(kind: str, body: dict[str, Any], qualifier: str = "") -> str:
    """The key rule before this one, for what was kept under it."""
    who = {"request": ("asked_by", "received_at"), "commitment": ("promised_by", "made_at")}
    if kind == "stat":
        key = f"{body['metric']}@{body['measured_at']}"
    elif kind in who and not body.get("key"):
        key = f"{body[who[kind][0]]}@{body[who[kind][1]]}"
    else:
        return key_of(kind, body, qualifier)  # type: ignore[arg-type]
    return f"{qualifier}:{key}" if qualifier else key


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = Daemon.open(None)
    yield d
    d.store.close()


def held(d: Daemon, space: str, kind: str = "stat") -> list[dict[str, Any]]:
    return sorted(d.records.every(space, kind), key=lambda r: str(r["body"]))  # type: ignore[arg-type,return-value]


def kept_before(d: Daemon, space: str, kind: str, body: dict[str, Any], **kw: Any) -> str:
    """One record written under the older key rule."""
    with pytest.MonkeyPatch.context() as m:
        _as_before(m)
        return str(d.records.put(space, kind, body, "person", **kw)["key"])  # type: ignore[arg-type]


def _as_before(m: pytest.MonkeyPatch) -> None:
    m.setattr(records_store, "key_of", old_key)
    m.setattr(records_store, "older_key", lambda *_: None, raising=False)


def test_three_rents_for_three_flats_on_one_day_are_three(daemon: Daemon) -> None:
    space = project(daemon)
    for n, flat in enumerate((A, B, C)):
        daemon.records.put(space, "stat", rent(1000 + n, flat), "person")
    assert [r["body"]["value"] for r in held(daemon, space)] == [1000.0, 1001.0, 1002.0]
    # the same flat at the same time is the same reading, however its name is spaced or cased
    again = daemon.records.put(space, "stat", rent(1100, "flat  a"), "person")
    assert again["rev"] == 2 and len(held(daemon, space)) == 3


def test_a_reading_with_no_subject_is_keyed_as_it_was(daemon: Daemon) -> None:
    space = project(daemon)
    assert daemon.records.put(space, "stat", rent(1), "person")["key"] == f"rent@{AT}"


def test_a_long_subject_still_makes_a_key(daemon: Daemon) -> None:
    space = project(daemon)
    long = "x" * 2000
    first = daemon.records.put(space, "stat", rent(1, long + "a"), "person")
    second = daemon.records.put(space, "stat", rent(2, long + "b"), "person")
    assert first["key"] != second["key"] and len(first["key"]) <= 512
    assert daemon.records.latest(space, "stat", first["key"])[0]["id"] == first["id"]


@pytest.mark.parametrize(("kind", "make"), [("request", asked), ("commitment", promised)])
def test_two_by_one_person_at_one_time_with_different_words_are_two(
    daemon: Daemon, kind: Any, make: Any
) -> None:
    space = project(daemon)
    daemon.records.put(space, kind, make("The stems"), "person")
    daemon.records.put(space, kind, make("The artwork"), "person")
    assert len(held(daemon, space, kind)) == 2
    kept = daemon.records.put(space, kind, make("The stems") | {"note": "soon"}, "person")
    assert kept["rev"] == 2 and len(held(daemon, space, kind)) == 2


@pytest.mark.parametrize(
    ("kind", "before", "after", "other"),
    [
        ("stat", rent(1, A), rent(2, A), rent(3, B)),
        ("request", asked("The stems"), asked("The stems", status="done"), asked("The artwork")),
        ("commitment", promised("A credit"), promised("A credit") | {"note": "n"}, promised("A link")),
    ],
)
def test_what_was_kept_under_the_older_key_is_revised_there(
    daemon: Daemon, kind: str, before: Any, after: Any, other: Any
) -> None:
    space = project(daemon)
    key = kept_before(daemon, space, kind, before)
    revised = daemon.records.put(space, kind, after, "person")  # type: ignore[arg-type]
    assert (revised["key"], revised["rev"]) == (key, 2)
    beside = daemon.records.put(space, kind, other, "person")  # type: ignore[arg-type]
    assert beside["key"] != key and beside["rev"] == 1


def test_nothing_is_carried_from_one_subject_to_another(daemon: Daemon) -> None:
    space = project(daemon)
    kept_before(daemon, space, "stat", rent(1, A, lat=50.1, lon=14.4, unit="CZK"))
    done = put_as(daemon, space, "stat", rent(2, B), finds=frozenset({"stat"}))
    assert done.item is not None and done.item["body"] == rent(2.0, B)
    same = put_as(daemon, space, "stat", rent(3, A), finds=frozenset({"stat"}))
    assert same.item is not None and same.item["body"]["lat"] == 50.1 and same.item["body"]["unit"] == "CZK"


def test_two_sources_conflict_over_one_subject_only(daemon: Daemon) -> None:
    space = project(daemon)
    one: Any = {"kind": "site", "ref": "https://one.test"}
    two: Any = {"kind": "site", "ref": "https://two.test"}
    daemon.records.put(space, "stat", rent(1, A), "routine", one)
    daemon.records.put(space, "stat", rent(2, B), "routine", two)
    with pytest.raises(ApiError, match="two sources"):
        daemon.records.put(space, "stat", rent(3, A), "routine", two)


def test_a_revision_that_names_the_key_revises_that_record(daemon: Daemon) -> None:
    space = project(daemon)
    daemon.records.put(space, "request", asked("The stems") | {"key": "stems"}, "person")
    reworded = daemon.records.put(space, "request", asked("All the stems") | {"key": "stems"}, "person")
    assert (reworded["key"], reworded["rev"]) == ("stems", 2)


def test_a_card_signs_onto_the_record_it_was_filed_for(daemon: Daemon) -> None:
    space = project(daemon)
    key = kept_before(daemon, space, "stat", rent(1, A))
    # a card filed before this rule: it carries no key, and showed the subject changing
    body = rent(2.0, B)
    old = daemon.gate.file(
        space,
        "record_put",
        {"kind": "stat", "body": body, "named": {"value": 1.0, "subject": A}, "kept": True},
        "Keep: rent",
    )
    execute(daemon, old)
    assert [(r["key"], r["body"]) for r in held(daemon, space)] == [(key, body)]


def test_a_new_card_is_signed_where_it_was_filed(daemon: Daemon) -> None:
    space = project(daemon)
    kept_before(daemon, space, "stat", rent(1, A))
    done = put_as(daemon, space, "stat", rent(5, B))
    assert done.card is not None
    execute(daemon, done.card)
    assert [r["body"]["value"] for r in held(daemon, space)] == [1.0, 5.0]


def test_the_models_words_name_the_subject(daemon: Daemon) -> None:
    said = str(TOOLS["record_put"])
    assert "subject" in said and "give it" in said


# --- a shared project ---------------------------------------------------------------------------------


@pytest.fixture
def pair(people: Any) -> tuple[Side, Side, str]:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    return olga, ada, s


def both(olga: Side, ada: Side, share: str) -> None:
    exchange(olga, ada, share)
    exchange(ada, olga, share)


def test_two_readings_arrive_as_two(pair: tuple[Side, Side, str]) -> None:
    olga, ada, share = pair
    olga.put(share, "stat", rent(1, A))
    olga.put(share, "stat", rent(2, B))
    both(olga, ada, share)
    assert sorted(r["body"]["subject"] for r in ada.records(share, "stat")) == [A, B]
    assert olga.holds(share) == ada.holds(share)


def test_what_both_kept_before_is_not_doubled(pair: tuple[Side, Side, str]) -> None:
    olga, ada, share = pair
    with pytest.MonkeyPatch.context() as m:
        _as_before(m)
        olga.put(share, "stat", rent(1, A))
        both(olga, ada, share)
    olga.put(share, "stat", rent(2, A))
    both(olga, ada, share)
    olga.put(share, "stat", rent(3, B))
    both(olga, ada, share)
    for side in (olga, ada):
        assert sorted(r["body"]["value"] for r in side.records(share, "stat")) == [2.0, 3.0]
    assert olga.holds(share) == ada.holds(share)


def test_a_record_that_changes_its_subject_stays_one_on_the_other_side(
    pair: tuple[Side, Side, str],
) -> None:
    olga, ada, share = pair
    with pytest.MonkeyPatch.context() as m:
        _as_before(m)  # an older version: one record, whatever its subject
        olga.put(share, "stat", rent(1, A))
        exchange(olga, ada, share)
        olga.put(share, "stat", rent(2, B))
    exchange(olga, ada, share)
    assert [r["body"] for r in ada.records(share, "stat")] == [rent(2.0, B)]
