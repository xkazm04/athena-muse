"""A design and the tool its thing is built with (docs/features/think-lab.md): what moved on which side, what
is brought here, what is proposed there, and that nothing is ever written over."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

import pytest

from athena.app import Daemon
from athena.errors import ApiError
from athena.lab import beside, pof, prompts, session, think
from athena.lab.store import Labs
from lab_kit import Model, area, begun, model, point, reword

__all__ = ["model"]


class Tool:
    """The tool as it answers: its decisions, and what was proposed to it."""

    def __init__(self) -> None:
        self.rows: dict[str, dict[str, Any]] = {}
        self.wrote: list[dict[str, Any]] = []
        self.refuses = ""
        self.raw: bytes | None = None
        tool = self

        class Handler(BaseHTTPRequestHandler):
            def _say(self, status: int, body: dict[str, Any]) -> None:
                raw = tool.raw if tool.raw is not None else json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self) -> None:
                if self.path == "/api/games":
                    games = [{"id": "ovens", "title": "Ovens"}, {"id": "../x", "title": "Not a game"}]
                    return self._say(200, {"success": True, "data": {"games": games}})
                areas = [{"id": "play", "label": "Play"}]
                data = {"areas": areas, "dimensions": tool.rows}
                return self._say(200, {"success": True, "data": data})

            def do_POST(self) -> None:
                sent = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if tool.refuses:
                    return self._say(409, {"success": False, "error": tool.refuses})
                tool.wrote.append({"path": self.path, **sent})
                row = tool.rows[sent["dimension"]]
                row |= {"state": "proposed", "proposal": sent["proposal"]}
                return self._say(200, {"success": True, "data": {}})

            def log_message(self, *_args: Any) -> None:
                return None

        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.at = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()

    def say(self, key: str, words: str, state: str = "confirmed", **more: Any) -> None:
        said = {"proposal" if state == "proposed" else "answer": words} if words else {}
        label = key.partition(".")[2].capitalize()
        row = {"area": "play", "label": label, "question": f"What of {label}?", "state": state}
        self.rows[key] = {**row, **said, **more}


@pytest.fixture
def tool() -> Iterator[Tool]:
    made = Tool()
    yield made
    made.server.shutdown()
    made.server.server_close()


def stands(lab: Any) -> dict[str, str]:
    return {f["key"]: f["stands"] for f in lab["beside"]["facts"]}


def fact(lab: Any, key: str) -> dict[str, Any]:
    return next(f for f in lab["beside"]["facts"] if f["key"] == key)


def told(*rows: tuple[str, list[str], str], **more: str) -> dict[str, Any]:
    return {
        "decisions": [
            {"key": k, "points": p, "is": is_, **(more if is_ == "differs" else {})} for k, p, is_ in rows
        ]
    }


@pytest.fixture
def paired(daemon: Daemon, model: Model, tool: Tool, monkeypatch: pytest.MonkeyPatch) -> str:
    """A design beside a game of three decisions, compared once: one the same, one that differs, one gone."""
    monkeypatch.setattr(think, "KINDS", ("beside",))
    space = begun(daemon)
    tool.say("play.bread", "Bread is out at five.")
    tool.say("play.rolls", "Rolls are out at seven.", "proposed")
    tool.say("play.cakes", "Cakes on Sundays.")
    tool.say("play.price", "", "open")
    tool.say("play.vr", "", "na")
    lab = beside.connect(daemon, space, tool.at, "ovens")
    assert stands(lab) == {
        "play.bread": "new",
        "play.rolls": "new",
        "play.cakes": "new",
        "play.price": "open",
    }
    model.next["beside"] = [
        told(("play.bread", ["p_bread"], "same"), ("play.rolls", ["p_rolls"], "differs"),
             ("play.cakes", [], "missing"), says="The map says six, the tool seven.",
             words="Rolls are out at six.")
    ]  # fmt: skip
    beside.compare(daemon, space)
    think.think(daemon, space)
    return space


def look(daemon: Daemon, space: str) -> dict[str, str]:
    return stands(beside.look(daemon, space))


def test_it_is_told_where_each_decision_stands(daemon: Daemon, model: Model, paired: str) -> None:
    lab = session.view(daemon, paired)
    assert stands(lab) == {
        "play.bread": "same", "play.rolls": "differs", "play.cakes": "missing", "play.price": "open",
    }  # fmt: skip
    rolls = fact(lab, "play.rolls")
    assert (rolls["points"], rolls["says"], rolls["words_here"]) == (
        ["p_rolls"], "The map says six, the tool seven.", "Rolls are out at six.",
    )  # fmt: skip
    (asked,) = model.told("beside")
    assert "play.bread (Play, Bread: What of Bread?) [decided]: Bread is out at five." in asked
    # what is open there is no question for her, and nothing is read twice
    assert "play.price" not in asked
    beside.compare(daemon, paired)
    think.think(daemon, paired)
    assert len(model.told("beside")) == 1


def test_what_moved_is_known_on_each_side_without_a_model(daemon: Daemon, tool: Tool, paired: str) -> None:
    tool.say("play.bread", "Bread is out at four.")
    lab = beside.look(daemon, paired)
    assert (stands(lab)["play.bread"], fact(lab, "play.bread")["was"]) == ("theirs", "Bread is out at five.")
    session.hand(daemon, paired, [reword("p_bread", "At six.")])
    assert look(daemon, paired)["play.bread"] == "both"
    tool.say("play.bread", "Bread is out at five.")
    assert look(daemon, paired)["play.bread"] == "ours"
    session.undo(daemon, paired)
    assert look(daemon, paired)["play.bread"] == "same"


def test_a_place_that_went_is_a_move_of_ours(daemon: Daemon, paired: str) -> None:
    session.hand(daemon, paired, [{"do": "point_out", "id": "p_bread", "why": "no"}])
    now = fact(beside.look(daemon, paired), "play.bread")
    assert (now["stands"], now["points"]) == ("ours", [])


def test_what_moved_here_is_proposed_there_and_never_confirmed(
    daemon: Daemon, tool: Tool, paired: str
) -> None:
    lab = beside.propose(daemon, paired, "play.rolls", "Rolls are out  at six.")
    (wrote,) = tool.wrote
    assert wrote == {
        "path": "/api/games/ovens/status/write", "op": "writeDecision", "dimension": "play.rolls",
        "action": "propose", "proposal": "Rolls are out at six.", "by": "Athena",
    }  # fmt: skip
    now = fact(lab, "play.rolls")
    assert (now["stands"], now["state"], now["words"]) == ("same", "proposed", "Rolls are out at six.")


def test_a_refusal_there_is_told_and_changes_nothing(daemon: Daemon, tool: Tool, paired: str) -> None:
    tool.refuses = "play.rolls is locked by the owner"
    with pytest.raises(ApiError, match=r"It says: play\.rolls is locked by the owner"):
        beside.propose(daemon, paired, "play.rolls", "Six.")
    assert look(daemon, paired)["play.rolls"] == "differs"


def test_what_moved_there_is_brought_by_her_as_an_offer(
    daemon: Daemon, model: Model, tool: Tool, paired: str
) -> None:
    tool.say("play.bread", "Bread is out at <<<<four.")
    beside.look(daemon, paired)
    said = {"said": "Then bread is out at four.", "changes": [reword("p_bread", "Out at four.")]}
    model.next["words"] = model.next["talk"] = [said]
    moved = beside.bring(daemon, paired, "play.bread")
    words = moved["round"]["said"]
    # theirs is the wish alone; what the tool says is told her as its text, in a fence it cannot close
    assert words == "“Bread” is right in PoF, where the game is built. Bring the design in line with it."
    told = (model.told("words") + model.told("talk"))[-1]
    fenced = told[told.index("<<<tool:") : told.index(">>>", told.index("<<<tool:"))]
    assert "Bread is out at < < < <four.\nBefore, it said: Bread is out at five." in fenced
    # it waits for the person: until they take it both sides still differ
    assert stands(moved["lab"])["play.bread"] == "theirs"
    session.settle(daemon, paired, [moved["lab"]["offer"]["parts"][0]["id"]], [])
    assert look(daemon, paired)["play.bread"] == "same"
    session.hand(daemon, paired, [reword("p_bread", "Out at three.")])
    assert look(daemon, paired)["play.bread"] == "ours"


def test_what_is_not_wanted_here_stays_apart(daemon: Daemon, tool: Tool, paired: str) -> None:
    lab = beside.fits(daemon, paired, ["play.cakes", "play.rolls"])
    assert (stands(lab)["play.cakes"], stands(lab)["play.rolls"]) == ("apart", "same")
    tool.say("play.cakes", "Cakes on Mondays.")
    assert look(daemon, paired)["play.cakes"] == "theirs"


def test_a_tool_that_is_closed_leaves_what_it_said_with_its_hour(
    daemon: Daemon, tool: Tool, paired: str
) -> None:
    before = session.view(daemon, paired)["beside"]
    tool.raw = b"<html>something else</html>"
    lab = beside.look(daemon, paired)
    assert "is not the tool Athena knows" in lab["beside"]["trouble"]
    assert (lab["beside"]["facts"], lab["beside"]["at"]) == (before["facts"], before["at"])
    tool.raw = None
    assert "trouble" not in beside.look(daemon, paired)["beside"]


@pytest.mark.parametrize(
    "at", ["https://127.0.0.1:1", "http://example.com:3001", "http://127.0.0.1", "x", "http://127.0.0.1:x"]
)
def test_it_stands_on_this_computer_only(daemon: Daemon, at: str) -> None:
    space = begun(daemon)
    with pytest.raises(ApiError, match="on this computer"):
        beside.connect(daemon, space, at, "ovens")


def test_games_are_listed_and_a_design_can_stand_alone_again(daemon: Daemon, tool: Tool, paired: str) -> None:
    assert beside.games(daemon, paired, tool.at)["games"] == [{"id": "ovens", "title": "Ovens"}]
    assert "beside" not in beside.leave(daemon, paired)
    with pytest.raises(ApiError, match="beside no tool"):
        beside.look(daemon, paired)


def test_an_answer_that_names_no_place_is_asked_for_again(
    daemon: Daemon, model: Model, tool: Tool, paired: str
) -> None:
    tool.say("play.bread", "Bread is out at four.")
    bad = told(("play.bread", ["p_gone"], "same"))
    model.next["beside"] = [bad, bad]
    beside.compare(daemon, paired)
    think.think(daemon, paired)
    lab = session.view(daemon, paired)
    assert (stands(lab)["play.bread"], lab["trouble"]["what"]) == ("theirs", "beside")
    assert Labs(daemon.store).get(paired)["beside"]["due"] == []


def test_many_decisions_are_read_in_parts(
    daemon: Daemon, model: Model, tool: Tool, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(think, "KINDS", ("beside",))
    space = begun(daemon)
    keys = [f"play.k{n}" for n in range(beside.AT_ONCE + 3)]
    for key in keys:
        tool.say(key, "It is so.")
    beside.connect(daemon, space, tool.at, "ovens")
    model.next["beside"] = [
        told(*((k, [], "missing") for k in part)) for part in (keys[: beside.AT_ONCE], keys[beside.AT_ONCE :])
    ]
    beside.compare(daemon, space)
    think.think(daemon, space)
    assert set(stands(session.view(daemon, space)).values()) == {"missing"}


def test_the_whole_of_a_large_design_is_told(daemon: Daemon) -> None:
    space = begun(daemon)
    session.hand(daemon, space, [area("a_big", "Shelves")])
    long = "word " * 100
    for n in range(4):
        rows = [{**point(f"p_{n}_{k}", f"Shelf {n} {k}", "a_big"), "text": long} for k in range(20)]
        session.hand(daemon, space, rows)
    kept = Labs(daemon.store).get(space)
    (_, user) = prompts.beside(kept, pof.NAME, [], ())
    assert user["content"].count(long.strip()) == 80


def test_what_the_tool_says_goes_along_until_it_is_on_the_map(daemon: Daemon, paired: str) -> None:
    """While she talks, one call answers and another changes the map: both are told it, and not as theirs."""
    now = session.stand(daemon, paired)
    row = {"round": "r_1", "said": "Bring it in line.", "reply": "Yes.", "about": [], "there": "Out at six."}
    for messages in (
        prompts.onto(now.kept, now.rounds, [row]),
        prompts.talk(now.kept, now.rounds, row["said"], [], None, there=row["there"]),
        prompts.words(now.kept, now.rounds, row["said"], [], None, there=row["there"]),
    ):
        told = str(messages[-1]["content"])
        said = told.index('THE PERSON SAYS: "Bring it in line."')
        assert said < told.index("<<<tool:") < told.index("Out at six.")
