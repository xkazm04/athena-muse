"""`page_tell`: one sentence to the page from her conversation or another program. Where a project keeps
nothing of its own, a turn is told and offered what it was before."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest

from athena import mcp, taint, turn
from athena.app import Daemon
from athena.browser.actions import Dispatched
from athena.contracts import PageSaid
from athena.engine import TextDelta, ToolCall
from athena.errors import ApiError
from athena.links.asked import Asked
from athena.memory import Source
from athena.own import figures, kinds
from athena.pages import change
from athena.records import actions
from own_kit import made, put
from pages_kit import Fake


def offered(daemon: Daemon, space: str) -> list[str]:
    return [t["function"]["name"] for t in actions.offered(daemon, space)]


def said(what: Any, say: str, figures: Any = ()) -> PageSaid:
    changed: Any = {"change": 1} if what in ("told", "wished") else {}
    return {
        **changed,
        "what": what,
        "say": say,
        "rows": [],
        "figures": list(figures),
        "lists": [],
        "touched": [],
        "removed": [],
        "stands": [],
        "offers": [],
    }


def told(daemon: Daemon, space: str, args: dict[str, Any], *read: str) -> Dispatched:
    """The call through its door, in a running turn of hers that read these from outside."""
    with taint.turn() as held:
        held.serves("turn_1")
        for source in read:
            held.read(source)
        return turn.dispatch(
            daemon, space, ToolCall("c1", "page_tell", args), source=Source(turn_id="turn_1")
        )


@pytest.fixture
def heard(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """What the page was told."""
    out: list[str] = []

    def say(_: Daemon, __: str, words: str, ___: list[str]) -> PageSaid:
        out.append(words)
        return said("told", "It is in.")

    monkeypatch.setattr(change, "say", say)
    return out


def test_it_is_offered_where_a_project_keeps_its_own_and_nowhere_else(daemon: Daemon) -> None:
    plain = daemon.spaces.create({"name": "Garden"})["id"]
    assert offered(daemon, "") == offered(daemon, plain) == []
    daemon.records.set_kinds(plain, {"kinds": ["note"]})
    assert offered(daemon, plain) == ["record_list", "record_put"]
    before = mcp.chat_tools(daemon, plain, hers=True)
    own = made(daemon)
    assert offered(daemon, own) == ["record_list", "page_tell"]
    daemon.records.set_kinds(own, {"kinds": ["note"]})
    assert offered(daemon, own) == ["record_list", "record_put", "page_tell"]
    assert mcp.chat_tools(daemon, plain, hers=True) == before
    added = [t for t in mcp.chat_tools(daemon, own, hers=True) if t not in before]
    assert [t["function"]["name"] for t in added] == ["page_tell"]


def test_a_sentence_goes_the_way_of_the_box(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space, calls = made(daemon), []

    def say(_: Daemon, at: str, words: str, about: list[str]) -> PageSaid:
        calls.append((at, words, about))
        put(daemon, space, "kiln:a", {"name": "Bowls", "pieces": 4}, by="athena")
        now = figures.figures(kinds.of(daemon, space), kinds.records(daemon, space), "2027-01-11")
        return said("told", "Bowls are in: {pieces} pieces, {nobody} else.", now)

    monkeypatch.setattr(change, "say", say)
    done = told(daemon, space, {"words": "  Four bowls are in the kiln "})
    assert calls == [(space, "Four bowls are in the kiln", [])]
    assert "can take it back" in done.result and "4 pieces, {nobody} else" in done.result
    assert done.events[0]["label"] == "Told the page: Four bowls are in the kiln"
    assert done.card is None and not done.refused


def test_what_changed_nothing_says_so(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = made(daemon)
    monkeypatch.setattr(change, "say", lambda *_: said("asked", "Two firings are open."))
    done = told(daemon, space, {"words": "How many are open?"})
    assert done.result.startswith("Nothing was changed.") and "Asked the page" in done.events[0]["label"]

    def busy(*_: Any) -> PageSaid:
        raise ApiError("bad_request", "she is still taking in the last sentence", status=409)

    monkeypatch.setattr(change, "say", busy)
    late = told(daemon, space, {"words": "And one more"})
    assert late.refused and "still taking in" in late.result
    for wrong in ({}, {"words": " "}, {"words": 4}, {"words": "x" * 100_001}):
        assert told(daemon, space, wrong).refused


@pytest.mark.parametrize("read", [taint.PAGE.format("example.org"), taint.APP_FILE])
def test_after_words_from_outside_it_waits_and_the_yes_tells_once(
    daemon: Daemon, heard: list[str], read: str
) -> None:
    space, words = made(daemon), "Nine cups are in. " * 20
    done = told(daemon, space, {"words": words}, read)
    assert heard == [] and "Nothing has changed yet" in done.result
    assert done.card is not None and done.card["action"] == "page_tell"
    assert done.card["args"]["words"] == words.strip() and done.card["args"]["read"] == read
    assert read in done.card["label"]
    daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
    signed = daemon.gate.resolve(done.card["id"], "approve")
    assert signed["state"] == "approved" and signed["outcome"] == "Told the page. It is in."
    daemon.gate.resolve(done.card["id"], "approve")
    assert heard == [words.strip()]


def test_a_no_tells_nothing(daemon: Daemon, heard: list[str]) -> None:
    done = told(daemon, made(daemon), {"words": "Nine cups"}, taint.BROWSER)
    assert done.card is not None
    daemon.gate.resolve(done.card["id"], "decline")
    assert heard == []


def looks_and_tells(daemon: Daemon, space: str, args: dict[str, Any]) -> Dispatched:
    """She looks at the records, tells the page something, looks again and tells it something else."""
    with taint.turn() as held:
        held.serves("turn_1")
        asks = Source(turn_id="turn_1")
        for _ in range(2):
            turn.dispatch(daemon, space, ToolCall("c1", "record_list", args), source=asks)
            done = turn.dispatch(daemon, space, ToolCall("c2", "page_tell", {"words": "Nine"}), source=asks)
    return done


def test_a_look_at_what_only_the_person_and_their_page_put_in_makes_nothing_wait(
    daemon: Daemon, heard: list[str]
) -> None:
    space = made(daemon)
    put(daemon, space, "glaze:rosa", {"name": "Rosa"})
    put(daemon, space, "glaze:blue", {"name": "Blue"}, origin="model", by="athena")
    assert looks_and_tells(daemon, space, {}).card is None and heard == ["Nine", "Nine"]


@pytest.mark.parametrize("args", [{}, {"key": "rosa"}])
def test_one_row_from_outside_makes_it_wait(daemon: Daemon, heard: list[str], args: dict[str, Any]) -> None:
    space = made(daemon)
    put(daemon, space, "glaze:rosa", {"name": "Rosa"})
    put(daemon, space, "glaze:blue", {"name": "Blue"}, origin="file:fil_1", by="file")
    done = looks_and_tells(daemon, space, args)
    assert heard == [] and done.card is not None and done.card["args"]["read"] == taint.RECORDS


def test_one_field_from_outside_or_a_record_of_another_program_makes_it_wait(
    daemon: Daemon, heard: list[str]
) -> None:
    space = made(daemon)
    put(daemon, space, "glaze:rosa", {"name": "Rosa"})
    put(daemon, space, "glaze:rosa", {"lead": "none, says the mail"}, origin="file:fil_1", by="file")
    assert looks_and_tells(daemon, space, {}).card is not None
    other = made(daemon)
    daemon.records.put(
        other,
        "note",
        {"title": "Call", "text": "Call"},
        "athena",
        {"kind": "site", "ref": "https://example.org"},
    )
    assert looks_and_tells(daemon, other, {}).card is not None and heard == []


class Tells(Fake):
    """Tells the page once and then answers."""

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        first = not self.sent
        list(super().complete(messages, tools))
        yield ToolCall("c1", "page_tell", {"words": "Nine cups"}) if first else TextDelta("Done.")


def test_another_program_waits_and_the_person_does_not(daemon: Daemon, heard: list[str]) -> None:
    space = made(daemon)
    app = Asked(daemon.links, daemon.receipts, "lnk_test", "Notes", space)
    with app.acting():
        list(turn.run_turn(daemon, Tells(), "Put nine cups in", space, by_app=app))
    [card] = daemon.gate.list(space_id=space)
    assert heard == [] and card["action"] == "page_tell" and "what Notes asked" in card["args"]["read"]
    for source in (Source(by="agent"), Source()):  # an outside agent, an outside host
        call = ToolCall("c1", "page_tell", {"words": "Nine cups"})
        assert turn.dispatch(daemon, space, call, source=source).card is not None
    assert heard == []
    list(turn.run_turn(daemon, Tells(), "Nine cups are in", space))
    assert heard == ["Nine cups"]


def test_a_project_without_a_page_refuses_it(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(change, "say", lambda *_: pytest.fail("nobody was asked"))
    plain = daemon.spaces.create({"name": "Garden"})["id"]
    done = turn.dispatch(daemon, plain, ToolCall("c1", "page_tell", {"words": "Water"}))
    assert done.refused
