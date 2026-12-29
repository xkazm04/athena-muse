"""Everybody else who reads records leaves a project's own rows out, or reads them through the figures and
lists of its own rules: a value told for the whole project and what was taken out count as no record."""

from __future__ import annotations

import json
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import mcp_views, rulebook
from athena.app import Daemon
from athena.buildup import reading
from athena.develop import history, outcome, playbook
from athena.errors import ApiError
from athena.own import kinds, words
from athena.partner import looks
from athena.records import actions
from athena.replay import savings
from athena.standing import since
from own_kit import DAY, line, made, on, pottery, put


@pytest.fixture(autouse=True)
def _day(monkeypatch: pytest.MonkeyPatch) -> None:
    on(monkeypatch, DAY)


@pytest.fixture
def space(daemon: Daemon) -> str:
    """Two firings, 13 of 10 places taken, and one that was taken out again."""
    space = made(daemon)
    put(daemon, space, "glaze:blue", {"name": "Deep blue", "lead": "yes"})
    put(daemon, space, "value:limit", {"value": 10})
    put(daemon, space, "kiln:a", {"name": "Bowls", "pieces": 4, "glaze": "blue"})
    put(daemon, space, "kiln:b", {"name": "Cups", "pieces": 9}, origin="model", by="athena")
    put(daemon, space, "kiln:c", {"name": "Broken plan"})
    kinds.taken(daemon, space, ["kiln:c"], by="person", change=line(daemon, space))
    return space


def _with_notes(daemon: Daemon, space: str) -> None:
    daemon.records.set_kinds(space, {"kinds": ["note"]})
    daemon.records.put(space, "note", {"title": "Mill", "text": "Closed on Monday"}, "person")


def test_her_conversation_reads_them_by_their_names(daemon: Daemon, space: str) -> None:
    _with_notes(daemon, space)
    said = actions.act(daemon, space, "record_list", {}).result
    assert "firing Bowls (a), 2027-01-11: pieces: 4; glaze: Deep blue; how it went: not fired yet" in said
    assert "pieces: 9 (nobody told her this)" in said
    assert "places in the kiln: 10" in said
    assert "3 too many" in said and "Closed on Monday" in said
    assert "Broken plan" not in said and '"of"' not in said
    one = actions.act(daemon, space, "record_list", {"key": "b"}).result
    assert "Cups" in one and "Bowls" not in one and "too many" not in one
    assert "Bowls" not in actions.act(daemon, space, "record_list", {"kind": "note"}).result


def test_no_list_of_records_holds_a_row_of_its_own(daemon: Daemon, space: str) -> None:
    _with_notes(daemon, space)
    assert {r["kind"] for r in daemon.records.every(space)} == {"note"}
    assert [r["kind"] for r in daemon.records.latest(space)] == ["note"]


def test_a_count_of_records_leaves_out_values_and_what_was_taken_out(daemon: Daemon, space: str) -> None:
    assert daemon.spaces.get(space)["counts"]["records"] == 3
    h = history.gather(daemon, space)
    assert (h.record_count, h.outside) == (3, 0)
    assert next(s for s in daemon.spaces.list() if s["id"] == space)["counts"]["records"] == 3


def test_what_a_reused_layout_saves_counts_none_of_them(daemon: Daemon, space: str) -> None:
    _with_notes(daemon, space)
    assert savings._changes(daemon, space, ["note"])[1] == [
        (daemon.records.every(space)[0]["created"], {"note": 1})
    ]


def test_a_growth_is_told_what_there_is(daemon: Daemon, space: str) -> None:
    said = reading.about_project(daemon, space)
    assert "What it keeps that is its own, with how many: glazes (1), firings (2)" in said
    assert "What it works out from that: pieces in all, room left, Not fired yet" in said
    other = daemon.spaces.create({"name": "Another"})["id"]
    assert "its own" not in reading.about_project(daemon, other)


def test_another_program_is_shown_its_figures_until_the_person_chose_less(daemon: Daemon, space: str) -> None:
    assert [t["function"]["name"] for t in mcp_views.offered(daemon, space)] == ["show_report"]
    shown = mcp_views.call(daemon, space, "show_report")
    blocks = {b["title"]: b for b in shown["structuredContent"]["blocks"]}
    assert blocks["pieces in all"]["figures"] == [{"label": "", "value": 13}]
    assert "3 too many" in blocks["room left"]["rows"]
    assert blocks["Not fired yet"]["rows"] == ["2 to fire", "Bowls", "Cups"]
    assert "- 13" in shown["content"][0]["text"] and "lead" not in shown["content"][0]["text"]
    _with_notes(daemon, space)
    both = mcp_views.host_report(daemon, space)
    assert {"own-pieces"} < {b["id"] for b in both["view"]["blocks"]}
    assert "room left" in both["text"]
    mcp_views.set_share(daemon, space, {"blocks": []})
    less = mcp_views.host_report(daemon, space)
    assert "room left" not in less["text"] and less["view"]["blocks"] == []


def test_the_partner_looks_at_them(daemon: Daemon, space: str) -> None:
    summary = daemon.spaces.get(space)
    assert "firing Bowls" in looks._records(daemon, summary).result
    assert "3 too many" in looks._report(daemon, summary).result
    other = daemon.spaces.get(daemon.spaces.create({"name": "Another"})["id"])
    assert "keeps no records" in looks._records(daemon, other).result


def test_a_delivery_says_what_the_page_answers(daemon: Daemon, space: str) -> None:
    def first() -> tuple[str, str, str]:
        fact = outcome.facts(history.gather(daemon, space))[0][0]
        return fact["label"], fact["value"], fact["basis"]

    assert first() == ("pieces in all", "13", "Worked out now by a rule of its own, from 2 records.")
    daemon.store.run(
        "INSERT INTO pages(space_id, n, day, by, asked, code, html, promise, found, read, used)"
        " VALUES (?,1,?,'athena','','sha','',?,'[]','[]',1)",
        (space, DAY, json.dumps({"answer": "to_fire"})),
    )
    assert first()[:2] == ("Not fired yet", "2")


def test_a_playbook_keeps_the_names_and_nothing_they_hold(daemon: Daemon, space: str) -> None:
    labels = [p["label"] for p in playbook._tiles(history.gather(daemon, space))]
    assert labels == ["How many glazes", "How many firings"]


def test_a_figure_leads_to_its_records(client: TestClient, daemon: Daemon, space: str) -> None:
    ask = f"/spaces/{space}/report/evidence"
    found = client.post(ask, json={"figure": "pieces"}).json()
    assert [(i["record"]["key"], i["figure"]) for i in found["items"]] == [("kiln:a", 4), ("kiln:b", 9)]
    assert found["total"] == 2
    assert client.post(ask, json={"figure": "nobody"}).status_code == 404


def test_what_changed_and_the_kit_say_nothing_of_them(daemon: Daemon, space: str) -> None:
    assert since._finds(daemon, space, "2000-01-01T00:00:00Z") == []
    with pytest.raises(ApiError):
        mcp_views.share_of(daemon, space)  # its own figures are no parts of the kit's report


def test_a_figure_for_each_record_is_called_by_its_name(daemon: Daemon, space: str) -> None:
    own = kinds.of(daemon, space)
    rule = {"sum": "kiln", "of": ["pieces"], "each": "glaze"}
    own["figures"].append(
        {"key": "by_glaze", "label": "by glaze", "says": "Pieces of each glaze.", "rule": rule}
    )
    kinds.put_set(daemon, space, own, by="person", words="", change=line(daemon, space))
    held = words.held(daemon, space)
    assert held is not None
    assert "- Deep blue: 4" in words.lines(held)
    assert rulebook.rules(daemon, space)["rules"]


def test_what_comes_out_of_a_division_is_said_shorter_and_counted_exactly(daemon: Daemon) -> None:
    own = pottery()
    own["values"].append({"key": "fair", "label": "the fair", "type": "day"})
    weeks: Any = {"divide": [{"days_to": {"value": "fair"}}, 7]}
    own["figures"] += [
        {
            "key": "weeks",
            "label": "weeks left",
            "unit": "weeks",
            "says": "The weeks until the fair.",
            "states": {"known": "{n} weeks to go"},
            "rule": weeks,
        },
        {
            "key": "firings",
            "label": "firings to go",
            "unit": "firings",
            "says": "Three pieces go into each.",
            "states": {"known": "{n} firings to go"},
            "rule": {"divide": ["pieces", 3]},
        },
    ]
    space = made(daemon, own)
    put(daemon, space, "value:fair", {"value": "2027-04-16"})  # 95 days
    put(daemon, space, "kiln:a", {"name": "Bowls", "pieces": 41})
    held = words.held(daemon, space)
    assert held is not None
    by = {f["id"]: f for f in held.figures}
    assert by["weeks"]["value"] == pytest.approx(95 / 7) and by["firings"]["value"] == pytest.approx(41 / 3)
    assert by["weeks"]["said"] == {"n": 13, "about": ""}
    assert by["firings"]["said"] == {"n": 14, "about": "about "}
    assert "said" not in by["pieces"]
    told = "\n".join(words.lines(held))
    assert "- 13 weeks\n" in told and "13 weeks to go" in told
    assert "- about 14 firings\n" in told and "About 14 firings to go" in told
    [block] = [b for b in words.blocks(held) if b["id"] == "own-firings"]
    assert block["figures"] == [{"label": "", "about": "about ", "value": 14, "unit": "firings"}]
    say = "{firings} firings, so about {firings}, in {weeks} weeks. {in_words:firings}."
    assert (
        words.filled(say, held.figures, held.records, held.own)
        == "About 14 firings, so about 14, in 13 weeks. About 14 firings to go."
    )
    owed: Any = {"id": "owed", "key": "owed", "missing": 0, "assumed": 0, "records": [], "value": 25}
    coin: Any = {**own, "figures": [{"key": "owed", "label": "", "says": "", "rule": {}, "unit": "JOD"}]}
    for signed, once in (
        ("بقي لها {n} دينار", "بقي لها 25 دينار"),
        ("{n} dinars left", "25 dinars left"),
        ("{n} for her", "25 JOD for her"),
    ):
        assert words.filled("{in_words:owed}", [{**owed, "in_words": signed}], (), coin) == once
    answers = words.Held(held.own, held.records, held.figures, held.lists, "firings", held.named)
    assert words.answer(answers) == ("firings to go", 14, "firings", 1, "about ")
