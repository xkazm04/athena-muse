"""Uncertainty drawn into the answer (ADR 0046): a range, a distribution and what being wrong would cost,
each computed by code from the records' own figures, never drawn by the model; none of them is ever a
value made of nothing, and none mixes two units."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest

from athena import mcp_views
from athena.app import Daemon
from athena.contracts import BINS_MAX, SIDES_MAX, VOCAB, Block
from athena.report import compose, compute
from athena.report.chat import shown
from athena.report.validate import check, rules
from athena.report.vocab import composer_docs
from records_kit import utc_days
from report_kit import MUSIC, QUESTION, Fake, block, project, put, spec, stat, use_sql_records

pytestmark = pytest.mark.usefixtures(utc_days.__name__)

VIEWS = {"kind": "stat", "filter": {"metric": "views"}, "field": "value"}
CARDS = block("c", "cards", "For your signature", 4)
NOW = datetime(2026, 1, 11, 12, tzinfo=UTC)


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = use_sql_records(Daemon.open(None))
    yield d
    d.store.close()


def _one(raw: dict[str, Any], kinds: list[Any] = MUSIC) -> Block:
    checked = check(spec(raw), kinds)
    assert checked.reasons == [] and not checked.default, checked.reasons
    return checked.spec["blocks"][0]


def _reason(raw: dict[str, Any], kinds: list[Any] = MUSIC) -> str:
    checked = check(spec(CARDS, raw), kinds)
    assert [b["id"] for b in checked.spec["blocks"]] == ["c"] and len(checked.reasons) == 1
    return checked.reasons[0]


# --- the arithmetic ---------------------------------------------------------------------------------


def test_a_spread_is_the_lowest_median_and_highest_with_quartiles_from_four() -> None:
    assert compute.spread([20, 10, 12]) == {"low": 10, "median": 12, "high": 20, "n": 3}
    assert compute.spread([4, 1, 3, 2]) == {
        "low": 1,
        "median": 2.5,
        "high": 4,
        "n": 4,
        "q1": 1.75,
        "q3": 3.25,
    }
    assert compute.spread([7]) == {"low": 7, "median": 7, "high": 7, "n": 1}


def test_bins_are_equal_from_the_lowest_to_the_highest() -> None:
    assert compute.binned([0, 5, 10], 2) == [
        {"low": 0, "high": 5, "count": 1},
        {"low": 5, "high": 10, "count": 2},  # a boundary goes up, the highest to the last bin
    ]
    assert compute.binned([3, 3, 3], 5) == [{"low": 3, "high": 3, "count": 3}]
    four = compute.binned([1, 2, 3, 4, 5, 6, 7, 8], 4)
    assert [b["count"] for b in four] == [2, 2, 2, 2] and sum(b["count"] for b in four) == 8


# --- values from records ----------------------------------------------------------------------------


def test_a_range_and_a_distribution_read_the_records_figures(daemon: Daemon) -> None:
    sid = project(daemon)
    for value, day in ((80, 1), (95, 2), (120, 3), (101, 4), (90, 5)):
        stat(daemon, sid, "views", value, f"2026-10-0{day}T00:00:00Z")
    stat(daemon, sid, "likes", 3, "2026-10-01T00:00:00Z")  # another metric is not read
    spread = _one(block("r", "range", "Views per day", binding=VIEWS, config={"unit": "views"}))
    assert compute.value(daemon.records, sid, spread, []) == {
        "range": {"low": 80, "median": 95, "high": 120, "n": 5, "q1": 90, "q3": 101}
    }
    bars = _one(block("d", "distribution", "Views", binding=VIEWS, config={"bins": 4}))
    out = compute.value(daemon.records, sid, bars, [])
    assert [(b["low"], b["high"], b["count"]) for b in out["bins"]] == [
        (80, 90, 1),
        (90, 100, 2),
        (100, 110, 1),
        (110, 120, 1),
    ]
    default = _one(block("d", "distribution", "Views", binding=VIEWS))
    assert len(compute.value(daemon.records, sid, default, [])["bins"]) == 5


def test_no_readings_give_no_value_and_two_units_are_never_spread_together(daemon: Daemon) -> None:
    sid = project(daemon)
    spread = _one(block("r", "range", "Watch time", binding={**VIEWS, "filter": {"metric": "watch"}}))
    assert compute.value(daemon.records, sid, spread, []) == {}
    put(daemon, sid, "stat", "watch@1", {"metric": "watch", "value": 3, "unit": "hours", "measured_at": "a"})
    put(
        daemon, sid, "stat", "watch@2", {"metric": "watch", "value": 9, "unit": "minutes", "measured_at": "b"}
    )
    mixed = compute.value(daemon.records, sid, spread, [])  # the first one's unit, the other counted
    assert (mixed["range"]["n"], mixed["unit"]) == (1, "hours")
    assert mixed["apart"] == [{"count": 1, "unit": "minutes"}]
    bars = _one(block("d", "distribution", "Watch", binding={**VIEWS, "filter": {"metric": "watch"}}))
    assert compute.value(daemon.records, sid, bars, [])["apart"] == [{"count": 1, "unit": "minutes"}]
    put(daemon, sid, "stat", "watch@2", {"metric": "watch", "value": 5, "unit": "hours", "measured_at": "b"})
    assert compute.value(daemon.records, sid, spread, [])["unit"] == "hours"


def test_what_being_wrong_costs_is_added_up_where_the_records_carry_it(daemon: Daemon) -> None:
    sid = project(daemon, kinds=["agreement", "commitment"])
    fee = {"creator_key": "c", "state": "proposed", "thread_key": "t"}
    put(daemon, sid, "agreement", "a1", {**fee, "fee": {"amount": 100, "currency": "USD"}})
    put(daemon, sid, "agreement", "a2", {**fee, "fee": {"amount": 50.5, "currency": "USD"}})
    put(daemon, sid, "agreement", "a3", {**fee, "state": "declined"})  # no fee kept
    late = {"promised_by": "me", "promised_to": "Moss", "what": "a mix", "made_at": "2025-12-01"}
    put(daemon, sid, "commitment", "k1", {**late, "status": "open", "due": "2026-01-01"})
    put(daemon, sid, "commitment", "k2", {**late, "status": "kept", "due": "2026-01-01"})
    sides = [
        {
            "label": "If an offer is signed unseen",
            "binding": {"kind": "agreement", "filter": {"state": "proposed"}, "field": "fee"},
        },
        {
            "label": "If a declined one comes back",
            "binding": {"kind": "agreement", "filter": {"state": "declined"}, "field": "fee"},
        },
        {
            "label": "If a late promise slips again",
            "binding": {"kind": "commitment", "filter": {"overdue": True}, "field": "days_overdue"},
        },
    ]
    weighed = _one(
        block("e", "error_cost", "What a mistake costs", config={"sides": sides}), ["agreement", "commitment"]
    )
    assert compute.value(daemon.records, sid, weighed, [], NOW) == {
        "sides": [
            {"label": "If an offer is signed unseen", "count": 2, "cost": 150.5, "unit": "USD"},
            {"label": "If a declined one comes back", "count": 1},  # nothing at stake recorded, never 0
            {"label": "If a late promise slips again", "count": 1, "cost": 10, "unit": "days"},
        ]
    }


# --- the door ---------------------------------------------------------------------------------------


def test_the_door_holds_the_uncertainty_parts_to_their_contracts() -> None:
    assert _one(block("r", "range", "Views", binding={**VIEWS, "agg": "sum"}))["binding"] == VIEWS  # no agg
    assert "which field" in _reason(block("r", "range", "Fees", binding={"kind": "agreement"}))
    assert "one metric" in _reason(block("r", "range", "Views", binding={"kind": "stat", "field": "value"}))
    titles = {"kind": "track", "field": "title"}
    assert "not a figure" in _reason(block("d", "distribution", "Titles", binding=titles))
    for bad in (1, BINS_MAX + 1, True, "five"):
        reason = _reason(block("d", "distribution", "Views", binding=VIEWS, config={"bins": bad}))
        assert f"a distribution draws 2 to {BINS_MAX}" in reason, bad
    assert "takes no bins" in _reason(block("r", "range", "Views", binding=VIEWS, config={"bins": 3}))
    assert "has a number in it" in _reason(
        block("r", "range", "Views", binding=VIEWS, config={"unit": "x10"})
    )
    side = {"label": "If it slips", "binding": {"kind": "agreement", "field": "fee"}}
    assert f"1 to {SIDES_MAX} ways" in _reason(block("e", "error_cost", "Cost", config={"sides": []}))
    many = {"sides": [side] * (SIDES_MAX + 1)}
    assert f"1 to {SIDES_MAX} ways" in _reason(block("e", "error_cost", "Cost", config=many))
    figure = {"sides": [{**side, "label": "If 3 slip"}]}
    assert "has a number in it" in _reason(block("e", "error_cost", "Cost", config=figure))
    unread = {"sides": [{**side, "binding": {"kind": "agreement"}}]}
    assert "which field" in _reason(block("e", "error_cost", "Cost", config=unread))
    nowhere = {"sides": [{**side, "binding": {"kind": "invoice", "field": "fee"}}]}
    assert "does not keep" in _reason(block("e", "error_cost", "Cost", config=nowhere))
    # The model's own figures never pass: a value in the config is refused, not read.
    assert "takes no value" in _reason(block("r", "range", "Views", binding=VIEWS, config={"value": 99}))


def test_a_range_may_open_a_view_and_the_kit_is_a_new_vocabulary() -> None:
    assert VOCAB >= 2  # 3 since the figures in panels
    opened = check(spec(block("r", "range", "Views", binding=VIEWS), CARDS, question=QUESTION), MUSIC).spec
    assert rules(opened) == []
    bars = check(spec(block("d", "distribution", "Views", binding=VIEWS), question=QUESTION), MUSIC).spec
    assert "does not open with its answer" in rules(bars)[0]
    docs = composer_docs(MUSIC)
    for kind in ("range", "distribution", "error_cost"):
        assert f"- `{kind}`:" in docs


def test_a_composition_with_a_range_first_is_stored_with_its_figures(daemon: Daemon) -> None:
    sid = project(daemon)
    for value, day in ((10, 1), (30, 2)):
        stat(daemon, sid, "views", value, f"2026-10-0{day}T00:00:00Z")
    answer = spec(
        block("r", "range", "Views per day", binding=VIEWS), CARDS, question="How steady are views?"
    )
    out = compose.compose(daemon, Fake([json.dumps(answer)]), sid)
    assert out["spec"]["vocab"] == VOCAB
    assert out["values"]["r"]["range"] == {"low": 10, "median": 20, "high": 30, "n": 2}


# --- elsewhere and in a reply -----------------------------------------------------------------------


def test_another_assistant_reads_the_uncertainty_as_figures_and_words(daemon: Daemon) -> None:
    sid = project(daemon, kinds=["stat", "agreement"])
    for value, day in ((80, 1), (95, 2), (120, 3)):
        stat(daemon, sid, "views", value, f"2026-10-0{day}T00:00:00Z")
    side = {"label": "If an offer is signed unseen", "binding": {"kind": "agreement", "field": "fee"}}
    raw = spec(
        block("r", "range", "Views per day", binding=VIEWS, config={"unit": "views"}),
        block("d", "distribution", "Views", binding=VIEWS, config={"bins": 2}),
        block("e", "error_cost", "What a mistake costs", config={"sides": [side]}),
        question="How steady are views?",
    )
    compose.compose(daemon, Fake([json.dumps(raw)]), sid)
    host = mcp_views.host_report(daemon, sid)
    parts = {b["id"]: b for b in host["view"]["blocks"]}
    assert parts["r"]["figures"][:4] == [
        {"label": "Lowest", "value": 80, "unit": "views"},
        {"label": "Median", "value": 95, "unit": "views"},
        {"label": "Highest", "value": 120, "unit": "views"},
        {"label": "Readings", "value": 3},
    ]
    assert parts["d"]["figures"] == [{"label": "80 to 100", "value": 2}, {"label": "100 to 120", "value": 1}]
    assert parts["e"]["figures"] == [{"label": "If an offer is signed unseen", "value": None}]
    assert "- If an offer is signed unseen: nothing at stake in the records" in host["text"]
    assert "- Median: 95 views" in host["text"]


def test_her_window_does_not_show_them_yet_and_says_why(daemon: Daemon) -> None:
    sid = project(daemon)
    out = shown(daemon, sid, [{"kind": "range", "title": "Views", "binding": VIEWS}])
    assert out["blocks"] == [] and out["reasons"] == [
        "A range part: her window cannot draw a range yet; the project's report holds it."
    ]


def test_an_error_cost_parts_sides_are_bindings_like_a_pipelines_stages() -> None:
    from athena.report import patterns, versions

    fees = {"label": "If an offer is signed unseen", "binding": {"kind": "agreement", "field": "fee"}}
    mine = {
        "label": "If one creator walks",
        "binding": {"kind": "agreement", "filter": {"creator_key": "moss"}, "field": "fee"},
    }
    weighed = check(
        spec(block("e", "error_cost", "Cost", config={"sides": [fees]}), question=QUESTION), MUSIC
    ).spec
    assert versions.bound_kinds(weighed) == ["agreement"]
    named = check(spec(block("e", "error_cost", "Cost", config={"sides": [fees, mine]})), MUSIC).spec
    assert patterns.empty(named)[1] == ["e"]  # a side that names a record's own words keeps it out
