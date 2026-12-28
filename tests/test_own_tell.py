"""`page_tell`: one sentence to the page from her conversation or another program. Where a project keeps
nothing of its own, a turn is told and offered what it was before."""

from __future__ import annotations

from typing import Any

import pytest

from athena import mcp, turn
from athena.app import Daemon
from athena.contracts import PageSaid
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.own import figures, kinds
from athena.pages import change
from athena.records import actions
from own_kit import made, put


def offered(daemon: Daemon, space: str) -> list[str]:
    return [t["function"]["name"] for t in actions.offered(daemon, space)]


def said(what: Any, say: str, figures: Any = ()) -> PageSaid:
    return {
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
    space, heard = made(daemon), []

    def say(_: Daemon, at: str, words: str, about: list[str]) -> PageSaid:
        heard.append((at, words, about))
        put(daemon, space, "kiln:a", {"name": "Bowls", "pieces": 4}, by="athena")
        now = figures.figures(kinds.of(daemon, space), kinds.records(daemon, space), "2027-01-11")
        return said("told", "Bowls are in: {pieces} pieces, {nobody} else.", now)

    monkeypatch.setattr(change, "say", say)
    done = actions.act(daemon, space, "page_tell", {"words": "  Four bowls are in the kiln "})
    assert heard == [(space, "Four bowls are in the kiln", [])]
    assert "can take it back" in done.result and "4 pieces, {nobody} else" in done.result
    assert done.events[0]["label"] == "Told the page: Four bowls are in the kiln"
    assert done.card is None and not done.refused


def test_what_changed_nothing_says_so(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = made(daemon)
    monkeypatch.setattr(change, "say", lambda *_: said("asked", "Two firings are open."))
    done = actions.act(daemon, space, "page_tell", {"words": "How many are open?"})
    assert done.result.startswith("Nothing was changed.") and "Asked the page" in done.events[0]["label"]

    def busy(*_: Any) -> PageSaid:
        raise ApiError("bad_request", "she is still taking in the last sentence", status=409)

    monkeypatch.setattr(change, "say", busy)
    late = actions.act(daemon, space, "page_tell", {"words": "And one more"})
    assert late.refused and "still taking in" in late.result
    for wrong in ({}, {"words": " "}, {"words": 4}, {"words": "x" * 100_001}):
        assert actions.act(daemon, space, "page_tell", wrong).refused


def test_a_project_without_a_page_refuses_it(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(change, "say", lambda *_: pytest.fail("nobody was asked"))
    plain = daemon.spaces.create({"name": "Garden"})["id"]
    done = turn.dispatch(daemon, plain, ToolCall("c1", "page_tell", {"words": "Water"}))
    assert done.refused
