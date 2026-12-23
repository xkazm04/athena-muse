"""A checklist line's estimated cost, and the checklist's total (COMPOSITION.md 4): a line the model wrote
keeps its cost, currency and the layer under it; the checklist sums the lines in one currency, leaves a
line in another one out of the sum and counts it; a cost not in the person's words is assumed."""

from __future__ import annotations

from typing import Any

import pytest

from athena.app import Daemon
from athena.needs import detail, lifecycle, part_prompts
from athena.needs import parts as need_parts
from athena.report import chat


def _need(daemon: Daemon, words: str = "Plan our wedding for 80 guests") -> str:
    need = lifecycle.start(daemon, words)["id"]
    daemon.conversation.append(need, "person", words)
    return need


def _drawn(daemon: Daemon, need: str, items: list[Any], **part: Any) -> dict[str, Any]:
    tied = need_parts.keep(
        daemon, need, {"kind": "checklist", "title": "Wedding", "items": items, **part}, []
    )
    assert isinstance(tied, dict), tied
    shown = chat.shown(daemon, need, [tied])
    value = shown["values"]["part-1"]["checklist"]
    assert isinstance(value, dict)
    return value


def test_a_line_keeps_the_cost_currency_and_layer_she_wrote_and_drops_what_is_not_one() -> None:
    assert detail.line_fields({"text": "Cake", "cost": 450, "currency": "eur", "detail": "choose"}) == {
        "cost": 450.0,
        "currency": "EUR",
        "detail": "choose",
    }
    assert (
        detail.line_fields({"text": "Cake", "cost": "about 450", "currency": "euros", "detail": "pick"}) == {}
    )
    assert detail.line_fields({"text": "Cake", "cost": -5, "currency": "CZK"}) == {"currency": "CZK"}
    assert detail.line_fields({"text": "Cake", "cost": True}) == {}
    assert detail.line_fields("Cake") == {}


def test_the_checklist_sums_its_costs_in_one_currency_last_and_says_they_were_assumed(daemon: Daemon) -> None:
    need = _need(daemon)
    value = _drawn(
        daemon,
        need,
        [
            {"text": "Book the venue", "cost": 4800, "currency": "EUR"},
            {"text": "Order the cake", "cost": 450, "currency": "EUR", "detail": "choose"},
            {"text": "Plan to the day", "detail": "plan"},
            {"text": "Write to the guests", "detail": "letter"},
        ],
    )
    venue, cake, plan, letter = value["items"]
    assert (venue["cost"], venue["currency"], venue["assumed"]) == (4800.0, "EUR", True)
    assert (cake["cost"], cake["detail"]) == (450.0, "choose")
    assert plan["detail"] == "plan" and "cost" not in plan and "assumed" not in plan
    assert letter["detail"] == "letter" and not letter["done"]
    assert (value["cost_total"], value["cost_currency"], value["cost_assumed"]) == (5250.0, "EUR", True)
    assert "cost_apart" not in value


def test_a_cost_in_the_persons_own_words_is_not_assumed(daemon: Daemon) -> None:
    need = _need(daemon, "Our venue costs 4800 EUR, we have 80 guests")
    value = _drawn(daemon, need, [{"text": "Pay the venue", "cost": 4800, "currency": "EUR"}], source="you")
    [venue] = value["items"]
    assert "assumed" not in venue
    assert value["cost_total"] == 4800.0 and "cost_assumed" not in value


def test_a_line_in_another_currency_is_left_out_of_the_sum_and_counted_never_converted(
    daemon: Daemon,
) -> None:
    need = _need(daemon)
    value = _drawn(
        daemon,
        need,
        [
            {"text": "Venue", "cost": 120000, "currency": "CZK"},
            {"text": "Band", "cost": 1500, "currency": "EUR"},
            {"text": "Cake", "cost": 11000, "currency": "CZK"},
            {"text": "Rings"},
        ],
    )
    assert (value["cost_total"], value["cost_currency"], value["cost_apart"]) == (131000.0, "CZK", 1)
    tie = _drawn(
        daemon,
        _need(daemon),
        [
            {"text": "Band", "cost": 1500, "currency": "EUR"},
            {"text": "Cake", "cost": 11000, "currency": "CZK"},
        ],
    )
    assert (tie["cost_total"], tie["cost_currency"], tie["cost_apart"]) == (1500.0, "EUR", 1)  # the first's


def test_a_checklist_with_no_cost_has_no_total(daemon: Daemon) -> None:
    value = _drawn(daemon, _need(daemon), [{"text": "Passport"}, {"text": "Charger"}])
    assert not {"cost_total", "cost_currency", "cost_assumed", "cost_apart"} & set(value)


def test_drawn_again_a_line_takes_her_new_estimate(daemon: Daemon) -> None:
    need = _need(daemon)
    _drawn(daemon, need, [{"text": "Cake", "cost": 450, "currency": "EUR"}])
    again = _drawn(daemon, need, [{"text": "Cake", "cost": 520, "currency": "EUR"}])
    assert again["items"][0]["cost"] == 520.0 and again["cost_total"] == 520.0


@pytest.mark.parametrize("variant", [None, "groups", "steps"])
def test_a_checklist_part_is_asked_for_its_costs_and_layers(variant: str | None) -> None:
    slot: dict[str, Any] = {"id": "s", "kind": "checklist", "title": "Wedding", "holds": "x"}
    if variant:
        slot["variant"] = variant
    asked = part_prompts.lines_for(slot)  # type: ignore[arg-type]
    for word in ('"cost"', '"currency"', '"detail"', "choose", "plan", "letter"):
        assert word in asked
    assert '"cost"' not in part_prompts.lines_for({**slot, "kind": "timeline"})  # type: ignore[arg-type]
