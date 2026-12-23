"""Figures over two units (ADR NEXT-r): a sum is the main unit's total with the others apart, a line, a
range and bins draw the main unit's readings and count the others, nothing is converted, and a sum says
how many of its records had no figure. What is told to the model says the same."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import Block
from athena.mcp_views import part_lines
from athena.report.compute import value
from records_kit import project

NOW = datetime(2027, 1, 10, tzinfo=UTC)
COST = {"kind": "stat", "filter": {"metric": "cost"}, "field": "value"}


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = Daemon.open(None)
    yield d
    d.store.close()


def keep(d: Daemon, space: str, *figures: tuple[float, str | None], metric: str = "cost") -> None:
    have = len(d.records.every(space, "stat"))
    for n, (figure, unit) in enumerate(figures, have + 1):
        body: dict[str, Any] = {
            "metric": metric,
            "value": figure,
            "measured_at": f"2027-01-01T{n:02d}:00:00Z",
        }
        d.records.put(space, "stat", body | ({"unit": unit} if unit else {}), "person")


def part(kind: str, **rest: Any) -> Block:
    return {"id": "b", "kind": kind, "title": "Cost", "span": 6, "config": {}, **rest}  # type: ignore[typeddict-item]


def of(d: Daemon, space: str, block: Block) -> Any:
    return value(d.records, space, block, [], NOW)


def test_a_sum_over_two_currencies_is_the_main_one_with_the_other_apart(daemon: Daemon) -> None:
    space = project(daemon)
    keep(daemon, space, (100, "USD"), (500, "EUR"), (200, "EUR"))
    got = of(daemon, space, part("stat", binding={**COST, "agg": "sum"}))
    assert got == {"value": 700.0, "unit": "EUR", "apart": [{"value": 100.0, "count": 1, "unit": "USD"}]}


def test_the_first_unit_is_the_main_one_when_as_many_are_in_another(daemon: Daemon) -> None:
    space = project(daemon)
    keep(daemon, space, (100, "USD"), (500, "EUR"), (9, None))
    got = of(daemon, space, part("stat", binding={**COST, "agg": "sum"}))
    assert (got["value"], got["unit"]) == (100.0, "USD")
    assert got["apart"] == [{"value": 500.0, "count": 1, "unit": "EUR"}, {"value": 9.0, "count": 1}]


def test_a_sum_says_how_many_records_had_no_figure(daemon: Daemon) -> None:
    space = project(daemon)
    for who, fee in (("a", {"amount": 50, "currency": "EUR"}), ("b", None), ("c", None)):
        body: dict[str, Any] = {"creator_key": who, "state": "agreed", "thread_key": "t"}
        daemon.records.put(space, "agreement", body | ({"fee": fee} if fee else {}), "person")
    fees = part("stat", binding={"kind": "agreement", "field": "fee", "agg": "sum"})
    assert of(daemon, space, fees) == {"value": 50.0, "unit": "EUR", "without": 2}
    none = part("stat", binding={**fees["binding"], "filter": {"creator_key": "b"}})
    assert of(daemon, space, none) == {"without": 1}


def test_a_last_reading_is_as_it_was(daemon: Daemon) -> None:
    space = project(daemon)
    keep(daemon, space, (500, "EUR"), (100, "USD"))
    assert of(daemon, space, part("stat", binding={**COST, "agg": "last"})) == {"value": 100.0, "unit": "USD"}


@pytest.mark.parametrize(
    ("block", "field"),
    [
        (part("trend", binding={**COST, "agg": "series"}), "series"),
        (part("range", binding=COST), "range"),
        (part("distribution", binding=COST), "bins"),
    ],
)
def test_a_drawing_is_of_the_main_unit_and_counts_the_others(
    daemon: Daemon, block: Block, field: str
) -> None:
    space = project(daemon)
    keep(daemon, space, (100, "USD"), (500, "EUR"), (200, "EUR"))
    got = of(daemon, space, block)
    assert got["unit"] == "EUR" and got["apart"] == [{"count": 1, "unit": "USD"}]
    if field == "series":
        assert [p["v"] for p in got[field]] == [500.0, 200.0]
    elif field == "range":
        assert (got[field]["low"], got[field]["high"], got[field]["n"]) == (200.0, 500.0, 2)
    else:
        assert sum(b["count"] for b in got[field]) == 2


def test_a_trends_rows_count_what_they_do_not_draw(daemon: Daemon) -> None:
    space = project(daemon)
    keep(daemon, space, (100, "USD"), (500, "EUR"), (200, "EUR"))
    rows = [{"label": "Cost", "binding": {**COST, "agg": "series"}}]
    got = of(daemon, space, part("trend", config={"rows": rows}))
    assert [p["v"] for p in got["rows"][0]["series"]] == [500.0, 200.0]
    assert got["apart"] == [{"count": 1, "unit": "USD"}]


def test_a_way_of_being_wrong_counts_its_main_unit_and_the_part_says_the_rest(daemon: Daemon) -> None:
    space = project(daemon)
    keep(daemon, space, (100, "USD"), (500, "EUR"), (200, "EUR"))
    sides = [{"label": "Too late", "binding": COST}]
    got = of(daemon, space, part("error_cost", config={"sides": sides}))
    assert got["sides"] == [{"label": "Too late", "count": 3, "cost": 700.0, "unit": "EUR"}]
    assert got["apart"] == [{"value": 100.0, "count": 1, "unit": "USD"}]


@pytest.mark.parametrize(
    ("block", "told"),
    [
        (part("stat", binding={**COST, "agg": "sum"}), "700 EUR"),
        (part("range", binding=COST), "200 EUR"),
        (part("error_cost", config={"sides": [{"label": "Late", "binding": COST}]}), "700 EUR"),
    ],
)
def test_the_model_is_told_the_same(daemon: Daemon, block: Block, told: str) -> None:
    space = project(daemon)
    keep(daemon, space, (100, "USD"), (500, "EUR"), (200, "EUR"))
    words = "\n".join(part_lines(block, of(daemon, space, block)))
    assert told in words and "USD" in words and "not added" in words


def test_the_model_is_told_what_had_no_figure(daemon: Daemon) -> None:
    space = project(daemon)
    fees = part("stat", binding={"kind": "agreement", "field": "fee", "agg": "sum"})
    daemon.records.put(
        space, "agreement", {"creator_key": "a", "state": "agreed", "thread_key": "t"}, "person"
    )
    words = "\n".join(part_lines(fees, of(daemon, space, fees)))
    assert "1 record with no figure" in words
