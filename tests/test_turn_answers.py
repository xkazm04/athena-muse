"""A reply names the question it answers (ADR NEXT-i, lumen.md): two turns may run in one project at once, so
where a reply stands says nothing about what it answers. It is kept under the stream's own turn id, so a
window that lost the stream reads it back exactly, and a model's history puts it after its question."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.engine import TextDelta, Usage
from athena.turn import run_turn
from test_turn_left import Paid, _leave_after_first, _settled, _use


class _Engine:
    id = "muse"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self, fail: str | None = None) -> None:
        self.fail = fail
        self.sent: list[list[dict[str, Any]]] = []

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.sent.append(list(messages))
        yield TextDelta("Here it is.")
        if self.fail is not None:
            from athena.engine import EngineError

            raise EngineError(self.fail)
        yield Usage(1, 1)

    def probe(self) -> dict[str, Any]:
        return {"ok": True}


@pytest.mark.parametrize("fail", [None, "It stopped"])
def test_a_reply_and_a_stopped_turn_name_their_question_under_the_streams_turn_id(
    daemon: Daemon, fail: str | None
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    events = list(run_turn(daemon, _Engine(fail), "When?", space))  # type: ignore[arg-type]
    question, reply = daemon.conversation.list(space)
    assert "answers" not in question
    assert reply["answers"] == question["id"]
    assert reply["id"] == events[0]["turn_id"]
    assert reply.get("stopped") == fail


def test_two_turns_at_once_each_keep_their_own_question(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    first = run_turn(daemon, _Engine(), "one", space)  # type: ignore[arg-type]
    second = run_turn(daemon, _Engine(), "two", space)  # type: ignore[arg-type]
    a, b = next(first), next(second)
    next(first)  # past the first question's append
    next(second)
    list(second)
    list(first)
    kept = {t["id"]: t for t in daemon.conversation.list(space)}
    assert kept[kept[a["turn_id"]]["answers"]]["text"] == "one"
    assert kept[kept[b["turn_id"]]["answers"]]["text"] == "two"


def test_a_reply_the_window_died_before_is_kept_whole_with_its_question(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    _use(monkeypatch, Paid())
    first = _leave_after_first(client, {"text": "Plan the week", "space_id": space})
    _settled(daemon, space)
    reply = daemon.conversation.get(space, first["turn_id"])
    assert reply is not None and reply["text"] == "Here is the plan."
    question = daemon.conversation.get(space, reply["answers"])
    assert question is not None and question["text"] == "Plan the week"
