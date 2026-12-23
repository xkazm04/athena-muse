"""A table, a checklist and a timeline drawn from `item` records, and brought with their lines in a need
(needs/parts.py): what a real model wrote as markdown, kept so the person can sort, tick and keep it."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import mcp_views, turn
from athena.app import Daemon
from athena.contracts import Block
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.memory import Source
from athena.needs import lifecycle, parts
from athena.needs import turn as need_turn
from athena.records.kinds import key_of, validate
from athena.report import chat, compute
from athena.report.validate import check
from test_needs import Engine

BUDGET = (
    "| Item | € |\n|---|---|\n| Venue, food and drink | 8,800 |\n| **Photography** | 2000 |\n| Rings | 900 |"
)


def _show(daemon: Daemon, space: str, *blocks: dict[str, Any]) -> Any:
    with need_turn.drawing() as drawn:
        drawn.serves("turn_x")
        return turn.dispatch(
            daemon,
            space,
            ToolCall("c1", "show_blocks", {"blocks": list(blocks)}),
            source=Source(turn_id="turn_x"),
        )


def _shown(done: Any) -> dict[str, Any]:
    return next(e for e in done.events if e["type"] == "blocks")["shown"]  # type: ignore[no-any-return]


def test_an_item_is_one_line_of_a_list_keyed_by_its_list_and_words() -> None:
    body = validate(
        "item", {"list": " Papers ", "text": "Payslips", "order": 2, "cells": {"€": 12, "x": None}}
    )
    assert body == {"list": "Papers", "text": "Payslips", "order": 2.0, "cells": {"€": 12.0}}
    assert key_of("item", body) == "Papers/Payslips"
    assert key_of("item", {**body, "key": "pay"}) == "pay"
    for bad in (
        {"list": "Papers"},
        {"list": "P", "text": "t", "done": "yes"},
        {"list": "P", "text": "t", "cells": 3},
    ):
        with pytest.raises(ApiError):
            validate("item", bad)


def test_a_table_a_checklist_and_a_timeline_are_kept_from_their_lines_in_a_need(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    done = _show(
        daemon,
        need,
        {"kind": "table", "title": "Budget", "markdown": "Here:\n\n" + BUDGET},
        {
            "kind": "checklist",
            "title": "Papers to bring",
            "items": ["Passports", {"text": "Birth certificates", "when": "by March"}],
        },
        {
            "kind": "timeline",
            "title": "Plan",
            "steps": [{"when": "2027-06-01", "text": "Invitations"}, {"when": "2027-01-10", "text": "Venue"}],
        },
    )
    assert not done.refused, done.result
    shown = _shown(done)
    assert [b["kind"] for b in shown["blocks"]] == ["table", "checklist", "timeline"] and shown[
        "dropped"
    ] == 0
    table, checks, steps = (shown["values"][b["id"]] for b in shown["blocks"])
    assert table["table"]["heads"] == ["Item", "€"] and table["table"]["columns"] == ["text", "€"]
    assert [r["cells"] for r in table["table"]["rows"]] == [
        ["Venue, food and drink", 8800.0],
        ["Photography", 2000.0],
        ["Rings", 900.0],
    ]
    assert table["assumed"] == 3 and all(r["assumed"] for r in table["table"]["rows"])
    assert [(i["text"], i["done"], i.get("when")) for i in checks["checklist"]["items"]] == [
        ("Passports", False, None),
        ("Birth certificates", False, "by March"),
    ]
    assert steps["timeline"]["dated"] and [s["text"] for s in steps["timeline"]["steps"]] == [
        "Venue",
        "Invitations",
    ]
    assert shown["blocks"][0]["binding"] == {"kind": "item", "filter": {"list": "Budget"}}
    assert "item" in daemon.records.kinds(need)
    # what she is told is what the person sees: the lines, not the markdown she sent
    assert "Venue, food and drink · 8800" in done.result and "[ ] Passports (by March)" not in done.result


def test_drawn_again_the_list_holds_the_new_lines_and_a_tick_stays(
    daemon: Daemon, client: TestClient
) -> None:
    need = lifecycle.start(daemon, "Get our mortgage papers together")["id"]
    first = _shown(
        _show(
            daemon, need, {"kind": "checklist", "title": "Papers", "items": ["Payslips", "Bank statements"]}
        )
    )
    payslips = first["values"][first["blocks"][0]["id"]]["checklist"]["items"][0]
    ticked = client.post(f"/records/{payslips['record_id']}/tick", json={"done": True})
    assert (
        ticked.status_code == 200
        and ticked.json()["body"]["done"] is True
        and ticked.json()["by"] == "person"
    )
    again = _shown(
        _show(daemon, need, {"kind": "checklist", "title": "Papers", "items": ["Payslips", "Tax return"]})
    )
    value = again["values"][again["blocks"][0]["id"]]["checklist"]
    assert [(i["text"], i["done"]) for i in value["items"]] == [("Payslips", True), ("Tax return", False)]
    assert (value["done"], value["total"]) == (1, 2)
    back = client.post(f"/records/{payslips['record_id']}/tick", json={"done": False})
    assert back.status_code == 200 and back.json()["body"]["done"] is False  # a tick is taken back
    assert back.json()["origin"] == {"kind": "model", "ref": "assumed"}  # the words stay hers
    assert client.post(f"/records/{payslips['record_id']}/tick", json={"done": "yes"}).status_code == 400


def test_only_an_item_is_ticked(daemon: Daemon, client: TestClient) -> None:
    space = daemon.spaces.create({"name": "Notes"})["id"]
    note = client.post(f"/spaces/{space}/records", json={"kind": "note", "body": {"title": "A", "text": "B"}})
    assert client.post(f"/records/{note.json()['id']}/tick", json={"done": True}).status_code == 400


def test_lines_are_kept_only_in_a_need(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Tea"})["id"]
    daemon.records.set_kinds(space, {"kinds": ["item"]})
    done = turn.dispatch(
        daemon,
        space,
        ToolCall(
            "c1", "show_blocks", {"blocks": [{"kind": "checklist", "title": "To do", "items": ["Tea"]}]}
        ),
    )
    assert done.refused and "only in a need" in done.result
    assert daemon.records.every(space, "item") == []


def test_one_assumed_figure_is_said_in_words_and_a_counted_one_is_drawn(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Sell my flat")["id"]
    with need_turn.drawing() as drawn:
        drawn.serves("turn_x")
        for value in (9_500_000, 14_250_000):
            body = {
                "metric": "price",
                "value": value,
                "measured_at": f"2026-12-22T10:0{value % 7}:00Z",
                "unit": "CZK",
            }
            turn.dispatch(
                daemon,
                need,
                ToolCall("c", "record_put", {"kind": "stat", "body": body}),
                source=Source(turn_id="turn_x"),
            )
    last = {
        "kind": "stat",
        "title": "Highest price",
        "binding": {"kind": "stat", "filter": {"metric": "price"}, "agg": "last", "field": "value"},
    }
    count = {"kind": "stat", "title": "Prices read", "binding": {"kind": "stat", "agg": "count"}}
    shown = chat.shown(daemon, need, [last, count])
    assert [b["title"] for b in shown["blocks"]] == ["Prices read"]
    assert shown["dropped"] == 1 and "assumed reading" in shown["reasons"][0]


def test_a_table_reads_any_kinds_fields_and_sorts_by_a_column(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Flat"})["id"]
    daemon.records.set_kinds(space, {"kinds": ["note"]})
    for title, text in (("Flat B", "62 m2"), ("Flat A", "48 m2"), ("Flat C", "71 m2")):
        daemon.records.put(space, "note", {"title": title, "text": text}, "person")
    raw = {
        "kind": "table",
        "title": "Finds",
        "binding": {"kind": "note"},
        "config": {"columns": ["title", "text"], "sort": {"by": "title"}},
    }
    checked = check({"v": 1, "blocks": [{**raw, "id": "t", "span": 12}]}, ["note"])
    assert not checked.reasons, checked.reasons
    block: Block = checked.spec["blocks"][0]
    value = compute.value(daemon.records, space, block, [])
    assert [r["cells"][0] for r in value["table"]["rows"]] == ["Flat A", "Flat B", "Flat C"]
    assert value["table"]["heads"] == ["title", "text"]
    wrong = check(
        {"v": 1, "blocks": [{**raw, "id": "t", "span": 12, "config": {"columns": ["price"]}}]}, ["note"]
    )
    assert wrong.reasons and "no price" in wrong.reasons[0]
    sorted_wrong = {**raw, "config": {"columns": ["title"], "sort": {"by": "text"}}}
    assert check({"v": 1, "blocks": [{**sorted_wrong, "id": "t", "span": 12}]}, ["note"]).reasons
    lines = mcp_views.part_lines(block, value)
    assert lines[:3] == ["Finds:", "- title · text", "- Flat A · 48 m2"]


def test_a_timeline_without_dates_goes_as_listed_and_events_by_their_start(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Plan a trip")["id"]
    shown = _shown(
        _show(
            daemon,
            need,
            {
                "kind": "timeline",
                "title": "Trip",
                "steps": [{"when": "Now", "text": "Book flights"}, {"when": "2027-04-01", "text": "Fly"}],
            },
        )
    )
    steps = shown["values"][shown["blocks"][0]["id"]]["timeline"]
    assert not steps["dated"] and [s["text"] for s in steps["steps"]] == ["Book flights", "Fly"]
    assert steps["steps"][1]["at"] == "2027-04-01T00:00:00Z" and "at" not in steps["steps"][0]


def test_a_markdown_table_is_read_as_its_heads_and_rows() -> None:
    assert parts.from_markdown(BUDGET) == (
        ["Item", "€"],
        [["Venue, food and drink", "8,800"], ["**Photography**", "2000"], ["Rings", "900"]],
    )
    assert parts.from_markdown("no table here") is None


def test_a_need_is_told_its_structures_go_in_parts_with_their_lines(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    tool = chat.offered(daemon, need)[0]["function"]
    assert (
        "`rows`" in tool["description"]
        and "rows" in tool["parameters"]["properties"]["blocks"]["items"]["properties"]
    )
    assert {"table", "checklist", "timeline"} <= set(chat.CHAT_KINDS)
    assert "never in your words as markdown" in need_turn.FRAME
    project = daemon.spaces.create({"name": "Tea"})["id"]
    daemon.records.set_kinds(project, {"kinds": ["note"]})
    assert (
        "rows"
        not in chat.offered(daemon, project)[0]["function"]["parameters"]["properties"]["blocks"]["items"][
            "properties"
        ]
    )


def test_a_project_says_how_many_records_it_keeps_beside_its_facts(
    daemon: Daemon, client: TestClient
) -> None:
    """A kept need remembers no facts (LIFECYCLE.md §2), so home read "0 facts" for a project holding a whole
    budget and a checklist; its summary now counts its records too."""
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    _show(daemon, need, {"kind": "checklist", "title": "Papers", "items": ["Passports", "Certificates"]})
    client.post(f"/needs/{need}/keep", json={"life": "static"})
    listed = {s["id"]: s for s in client.get("/spaces").json()["spaces"]}
    assert listed[need]["counts"] == {"episodes": 0, "facts": 0, "records": 2}
    assert client.get(f"/spaces/{need}").json()["counts"]["records"] == 2


# --- a part's variant and a checklist line's group (ADR NEXT-a, lumen.md) ---------------------------------


def test_a_variant_not_in_variants_is_refused_in_words() -> None:
    def part(kind: str, variant: object) -> dict[str, Any]:
        binding = {"kind": "item", "filter": {"list": "Papers"}}
        return {
            "id": "p",
            "kind": kind,
            "title": "Papers",
            "span": 12,
            "binding": binding,
            "variant": variant,
        }

    kept = check({"v": 1, "blocks": [part("timeline", "route")]}, ["item"])
    assert not kept.reasons and kept.spec["blocks"][0]["variant"] == "route"
    plain = check({"v": 1, "blocks": [part("table", "plain")]}, ["item"])
    assert plain.spec["blocks"][0]["variant"] == "plain"  # kept as given
    assert "variant" not in check({"v": 1, "blocks": [part("table", None)]}, ["item"]).spec["blocks"][0]
    for kind, variant, says, code in (
        ("table", "route", "a table part is drawn as plain, ledger, cards, not as “route”", "unknown"),
        ("checklist", 3, "a checklist part is drawn as plain, steps, groups, not as “3”", "unknown"),
        ("stat", "plain", "a stat part is drawn one way and takes no variant", "none"),
    ):
        stat = {"binding": {"kind": "stat", "filter": {"metric": "x"}}} if kind == "stat" else {}
        refused = check({"v": 1, "blocks": [{**part(kind, variant), **stat}]}, ["item", "stat"])
        assert refused.default and refused.reasons == [f"“Papers”: {says}."], refused.reasons
        assert refused.codes[0]["values"]["why"]["code"] == f"report.variant.{code}"  # type: ignore[index]


def test_a_checklist_lines_group_and_its_variant_are_kept(daemon: Daemon) -> None:

    assert (
        validate("item", {"list": "P", "text": "t", "group": " Before the bank "})["group"]
        == "Before the bank"
    )
    assert "group" not in validate("item", {"list": "P", "text": "t", "group": "  "})
    with pytest.raises(ApiError):
        validate("item", {"list": "P", "text": "t", "group": "x" * 41})
    need = lifecycle.start(daemon, "Get our mortgage papers together")["id"]
    lines = [{"text": "Payslips", "group": "Income"}, {"text": "Passports", "group": "Who you are"}, "Tea"]
    part = {"kind": "checklist", "title": "Papers", "variant": "groups", "items": lines}
    engine = Engine([ToolCall("c1", "show_blocks", {"blocks": [part]})], "Here they are.")
    list(turn.run_turn(daemon, engine, "What papers?", need))  # type: ignore[arg-type]
    kept = {i["body"]["text"]: i["body"].get("group") for i in daemon.records.every(need, "item")}
    assert kept == {"Payslips": "Income", "Passports": "Who you are", "Tea": None}
    reply = daemon.conversation.list(need)[-1]
    [shown] = [p["shown"] for p in reply.get("parts", []) if p["kind"] == "blocks"]
    [block] = shown["blocks"]
    assert block["variant"] == "groups"  # in the BlocksPart as given
    items = shown["values"][block["id"]]["checklist"]["items"]
    assert [(i["text"], i.get("group")) for i in items] == [
        ("Payslips", "Income"),
        ("Passports", "Who you are"),
        ("Tea", None),
    ]
    # a timeline's step brings no group: only a checklist line does
    done = _show(
        daemon, need, {"kind": "timeline", "title": "Plan", "steps": [{"text": "Bank", "group": "X"}]}
    )
    assert not done.refused and all(
        "group" not in i["body"] for i in daemon.records.every(need, "item") if i["body"]["list"] == "Plan"
    )


def test_a_table_a_checklist_or_a_timeline_without_a_title_in_words_is_named_by_its_kind() -> None:
    """Found by the contract builder (23 Dec 2026): a part of these kinds whose title was empty or held a
    digit ("Day 1", "Budget 2027") raised instead of being named, since their codes were missing."""
    for kind, named in (
        ("table", "A table part"),
        ("checklist", "A checklist part"),
        ("timeline", "A timeline part"),
    ):
        for title in ("", "Day 1", "Budget 2027"):
            refused = check(
                {"v": 1, "blocks": [{"id": "p", "kind": kind, "title": title, "span": 12}]}, ["item"]
            )
            assert refused.default and refused.reasons[0].startswith(f"{named}: "), refused.reasons


def test_show_blocks_names_a_variant_and_a_parts_signature_reads_it(daemon: Daemon) -> None:
    """Noted by the contract builder (23 Dec 2026): the tool did not list `variant`, and two parts drawn
    differently read as the same part to the report's versions."""
    from athena.report import versions

    need = lifecycle.start(daemon, "Plan our trip")["id"]
    [tool] = chat.offered(daemon, need)
    item = tool["function"]["parameters"]["properties"]["blocks"]["items"]["properties"]
    assert set(item["variant"]["enum"]) == {
        "plain",
        "ledger",
        "cards",
        "steps",
        "groups",
        "route",
        "schedule",
        "milestones",
    }
    plain: Block = {"id": "p", "kind": "table", "title": "Costs", "span": 12, "config": {}}  # type: ignore[typeddict-item]
    assert versions.signature(plain) == '["table", null, {}]'  # a part without one is unchanged
    assert versions.signature({**plain, "variant": "ledger"}) != versions.signature(plain)
    assert versions.signature({**plain, "variant": "ledger"}) != versions.signature(
        {**plain, "variant": "cards"}
    )
