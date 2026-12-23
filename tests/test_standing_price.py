"""She notices when something changes: the figure the person asked about is kept, a changed one is told as
was and now, and a session or tracking part of an address makes no new find."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest

from athena.app import Daemon
from athena.engine import TextDelta, ToolCall, Usage
from athena.routines import address, figures
from athena.routines.host import Host
from athena.standing import schedules, since
from standing_kit import Lister, LoopbackShell, Pages, schedule, static_project

FLAT = "Flat Holesovice"


@pytest.fixture
def pages() -> Iterator[Pages]:
    with Pages() as served:
        yield served


class Priced(Lister):
    """A `Lister` whose figure is the listing's text, and whose text says so."""

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        for chunk in super().complete(messages, tools):
            if isinstance(chunk, TextDelta):
                items = json.loads(chunk.text)["items"]
                for item in items:
                    item["figure"], item["text"] = item["text"], f"Asking {item['text']}"
                chunk = TextDelta(json.dumps({"items": items}))
            yield chunk


def made(daemon: Daemon, pages: Pages) -> tuple[str, str]:
    space = static_project(daemon, pages.origin)
    daemon.store.run("UPDATE spaces SET created = '2026-01-01T00:00:00Z' WHERE id = ?", (space,))
    plan = schedules.plan(daemon, space, schedule(pages.origin))
    return space, schedules.create(daemon, space, plan)["id"]


def note(daemon: Daemon, space: str) -> dict[str, Any]:
    [kept] = [r for r in daemon.records.every(space) if r["kind"] == "note"]
    return dict(kept)


def changed(daemon: Daemon, space: str) -> list[dict[str, Any]]:
    found = since.since(daemon, space)["changes"]
    return [dict(c) for c in found if c.get("code", {}).get("code") == "standing.since.changed"]


def test_a_new_price_is_a_revision_told_as_was_and_now(daemon: Daemon, pages: Pages) -> None:
    space, routine = made(daemon, pages)
    host = Host(daemon, Priced)
    with LoopbackShell(daemon.relay):
        pages.listings = [("/flat/1", FLAT, "9,400,000 CZK")]
        host.run_now(routine)
        assert note(daemon, space)["body"]["figure"] == "9,400,000 CZK"
        pages.listings = [("/flat/1", FLAT, "CZK 9.4M")]  # the same value, spelled anew
        host.run_now(routine)
        assert note(daemon, space)["rev"] == 1 and changed(daemon, space) == []
        pages.listings = [("/flat/1", FLAT, "8,700,000 CZK")]
        run = host.run_now(routine)
    assert run["kept"] == 0  # no new find
    kept = note(daemon, space)
    assert (kept["rev"], kept["body"]["figure"], kept["body"]["figure_was"]) == (
        2,
        "8,700,000 CZK",
        "9,400,000 CZK",
    )
    assert kept["body"]["text"] == "Asking 8,700,000 CZK"
    [line] = changed(daemon, space)
    assert line["title"] == FLAT
    assert line["code"]["values"] == {"was": "9,400,000 CZK", "now": "8,700,000 CZK"}


def test_a_note_the_person_edited_keeps_their_words(daemon: Daemon, pages: Pages) -> None:
    space, routine = made(daemon, pages)
    host = Host(daemon, Priced)
    with LoopbackShell(daemon.relay):
        pages.listings = [("/flat/1", FLAT, "9,400,000 CZK")]
        host.run_now(routine)
        kept = note(daemon, space)
        mine = {**kept["body"], "text": "The one by the tram", "key": kept["key"]}
        daemon.records.put(space, "note", mine, "person", at=kept["key"])
        pages.listings = [("/flat/1", FLAT, "8,700,000 CZK")]
        host.run_now(routine)
        body = note(daemon, space)["body"]
        assert (body["text"], body["figure"]) == ("The one by the tram", "8,700,000 CZK")
        # removed by the person: a new price does not bring it back
        daemon.store.run("DELETE FROM records WHERE space_id = ?", (space,))
        pages.listings = [("/flat/1", FLAT, "8,000,000 CZK")]
        assert host.run_now(routine)["kept"] == 0
    assert daemon.records.every(space) == []


def test_a_figure_first_read_is_quiet_and_a_missing_one_is_no_change(daemon: Daemon, pages: Pages) -> None:
    space, routine = made(daemon, pages)
    pages.listings = [("/flat/1", FLAT, "9,400,000 CZK")]
    with LoopbackShell(daemon.relay):
        Host(daemon, Lister).run_now(routine)  # kept before figures: none on the note
        assert "figure" not in note(daemon, space)["body"]
        Host(daemon, Priced).run_now(routine)
        body = note(daemon, space)["body"]
        assert body["figure"] == "9,400,000 CZK" and "figure_was" not in body
        assert body["text"] == "9,400,000 CZK"  # reworded text is never news
        Host(daemon, Lister).run_now(routine)  # no figure this time
    assert note(daemon, space)["rev"] == 2 and changed(daemon, space) == []


def test_a_session_in_the_address_is_not_a_new_item(daemon: Daemon, pages: Pages) -> None:
    _, routine = made(daemon, pages)
    host = Host(daemon, Lister)
    with LoopbackShell(daemon.relay):
        kept = []
        for i in range(3):
            pages.listings = [(f"/flat/9?sid=abc{i}&utm_source=x{i}", "Same flat", "x")]
            kept.append(host.run_now(routine)["kept"])
        pages.listings = [("/flat/9?unit=2", "Other flat", "x")]
        kept.append(host.run_now(routine)["kept"])
    assert kept == [1, 0, 0, 1]


def test_an_item_kept_under_its_longer_address_is_not_found_again(daemon: Daemon, pages: Pages) -> None:
    space, routine = made(daemon, pages)
    old = f"{pages.origin}/flat/9?sid=old"
    body = {"title": "Same flat", "text": "x", "tags": ["found"], "url": old, "key": old}
    daemon.records.put(space, "note", body, "routine", {"kind": "site", "ref": pages.origin})
    pages.listings = [("/flat/9?sid=new", "Same flat", "x")]
    with LoopbackShell(daemon.relay):
        assert Host(daemon, Lister).run_now(routine)["kept"] == 0


@pytest.mark.parametrize(
    "old,new",
    [
        ("9.4M EGP", "9,400,000 EGP"),
        ("9 400 000 Kč", "CZK 9,400,000"),
        ("9.400.000,00 €", "EUR 9400000"),
        ("\u0669\u066c\u0664\u0660\u0660\u066c\u0660\u0660\u0660", "9,400,000"),
        ("$1,200", "1200 USD"),
        ("12.3.2027", "12.3.2027"),
        ("25 000 Kč / month", "25,000 Kč/month".replace(",", " ")),
    ],
)
def test_one_value_spelled_two_ways_is_the_same(old: str, new: str) -> None:
    assert figures.same(old, new)


@pytest.mark.parametrize(
    "old,new",
    [
        ("9,400,000 CZK", "8,700,000 CZK"),
        ("100 EUR", "100 USD"),
        ("3 May 2027", "3 June 2027"),
        ("2027-03-12", "2027-03-21"),
        ("12.3.2027", "1.23.2027"),
        ("9.4M", "9.4"),
        ("62 m2", "63 m2"),
    ],
)
def test_two_values_are_not(old: str, new: str) -> None:
    assert not figures.same(old, new)


def test_an_unknown_parameter_keeps_addresses_apart() -> None:
    assert address.place("https://www.a.example/f/1?sid=1&fbclid=2") == address.place("http://a.example/f/1/")
    assert address.place("https://a.example/f?id=1") != address.place("https://a.example/f?id=2")
