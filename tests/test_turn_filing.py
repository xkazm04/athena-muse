"""After a filing she goes on: each thing asked for gets its card, a read beside a filing is answered,
and the same action is not filed twice in one turn (ADR NEXT-w)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.browser.actions import Dispatched
from athena.contracts import TOOL_ROUNDS_MAX
from athena.engine import TextDelta, ToolCall, Usage, scripted
from browser_kit import ORIGIN, FakeShell


class Script:
    """One list of chunks per model call; past the list, the last thing it is given (or nothing)."""

    id = "muse"
    model = "muse-spark-1.3"
    simulated = False
    cost_estimated = True

    def __init__(self, *rounds: list[Any], then: list[Any] | None = None) -> None:
        self.rounds = list(rounds)
        self.then = then or []
        self.seen: list[list[dict[str, Any]]] = []

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.seen.append(json.loads(json.dumps(messages)))
        yield from self.rounds.pop(0) if self.rounds else self.then
        yield Usage(100, 10)


@pytest.fixture
def space(daemon: Daemon) -> str:
    made: str = daemon.spaces.create({"name": "Tea"})["id"]
    daemon.records.set_kinds(made, {"kinds": ["note", "event", "request"]})
    return made


def note(n: int) -> ToolCall:
    body = {"title": f"note {n}", "text": "x"}
    return ToolCall(f"c{n}", "record_put", {"kind": "note", "key": f"n{n}", "body": body})


def brief(n: int, text: str = "Grow better tea") -> ToolCall:
    return ToolCall(f"b{n}", "propose_brief", {"brief": text})


def run(daemon: Daemon, engine: Script, space: str, text: str = "do it") -> list[dict[str, Any]]:
    return list(turn.run_turn(daemon, engine, text, space))  # type: ignore[arg-type]


def tool(name: str) -> dict[str, Any]:
    return {"type": "function", "function": {"name": name, "parameters": {"type": "object"}}}


def cards(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [e["card"] for e in events if e["type"] == "card"]


def results(messages: list[dict[str, Any]]) -> list[str]:
    return [str(m["content"]) for m in messages if m["role"] == "tool"]


def test_three_filings_one_per_round_make_three_cards(daemon: Daemon, space: str) -> None:
    engine = Script([note(1)], [note(2)], [note(3)], [TextDelta("All three wait for you.")])
    events = run(daemon, engine, space)
    assert len(cards(events)) == 3
    assert len(daemon.gate.list("waiting")) == 3
    assert events[-1] == {**events[-1], "type": "done", "waiting": True}
    assert daemon.conversation.list(space)[-1]["text"] == "All three wait for you."
    assert daemon.ledger.page(20)["totals"]["calls"] == 4


def test_a_filing_result_says_it_waits_is_not_done_and_is_not_to_be_filed_again(
    daemon: Daemon, space: str
) -> None:
    engine = Script([note(1)], [TextDelta("It waits.")])
    run(daemon, engine, space)
    told = results(engine.seen[1])[0]
    assert "for the person to sign" in told
    assert "not done" in told and "Do not file it again" in told


def test_a_read_beside_a_filing_is_answered(daemon: Daemon, space: str) -> None:
    daemon.memory.write_fact(space, "The kiln is called Vesta")
    recall = ToolCall("r1", "recall", {"query": "kiln"})
    engine = Script([brief(1), recall], [TextDelta("It is Vesta; the brief waits.")])
    events = run(daemon, engine, space)
    assert any("Vesta" in r for r in results(engine.seen[1]))
    assert daemon.conversation.list(space)[-1]["text"] == "It is Vesta; the brief waits."
    assert len(cards(events)) == 1


def test_words_before_and_after_a_filing_are_not_glued(daemon: Daemon, space: str) -> None:
    engine = Script([TextDelta("I will file it."), brief(1)], [TextDelta("It waits for you.")])
    events = run(daemon, engine, space)
    spoken = "".join(e["delta"] for e in events if e["type"] == "text")
    assert spoken == "I will file it.\n\nIt waits for you."
    assert daemon.conversation.list(space)[-1]["text"] == spoken


@pytest.mark.parametrize("together", [True, False])
def test_the_same_action_twice_in_one_turn_is_one_card(daemon: Daemon, space: str, together: bool) -> None:
    rounds = [[brief(1), brief(2)]] if together else [[brief(1)], [brief(2)]]
    engine = Script(*rounds, [TextDelta("It waits.")])
    events = run(daemon, engine, space)
    assert len(cards(events)) == 1 and len(daemon.gate.list("waiting")) == 1
    assert len([e for e in events if e["type"] == "tool"]) == 1
    again = results(engine.seen[-1])[-1]
    assert cards(events)[0]["id"] in again and "already" in again.lower()


def test_another_argument_is_another_card(daemon: Daemon, space: str) -> None:
    engine = Script([brief(1)], [brief(2, "Grow worse tea")], [TextDelta("Both wait.")])
    assert len(cards(run(daemon, engine, space))) == 2


def test_the_step_limit_still_ends_a_turn_that_keeps_filing(daemon: Daemon, space: str) -> None:
    engine = Script(*[[note(n)] for n in range(TOOL_ROUNDS_MAX + 3)])
    events = run(daemon, engine, space)
    assert len(engine.seen) == TOOL_ROUNDS_MAX + 1
    assert len(cards(events)) == TOOL_ROUNDS_MAX
    assert events[-1]["type"] == "done"


def test_a_spending_limit_still_refuses_the_call_after_a_filing(daemon: Daemon, space: str) -> None:
    class Dear(Script):
        id = "muse"

        def complete(self, messages: Any, tools: Any) -> Iterator[TextDelta | ToolCall | Usage]:
            self.seen.append(list(messages))
            yield note(1)
            yield Usage(input_tokens=400_000, output_tokens=0)

    daemon.spend.set_caps(space, {"turn_usd": 0.5})
    engine = Dear()
    events = run(daemon, engine, space)
    assert len(engine.seen) == 1
    assert events[-1]["type"] == "error" and "limit" in events[-1]["reason"]
    assert len(daemon.gate.list("waiting")) == 1  # the card filed before it stands


def test_with_no_words_after_filing_she_says_how_many_wait(daemon: Daemon, space: str) -> None:
    engine = Script([note(1)], [note(2)])
    run(daemon, engine, space)
    assert daemon.conversation.list(space)[-1]["text"] == "I filed 2 cards for you to sign."


def test_a_page_action_waiting_on_its_card_is_not_repeated(daemon: Daemon, space: str) -> None:
    open_it = ToolCall("p1", "page_open", {"url": f"{ORIGIN}/channel"})
    engine = Script([open_it], [open_it], [TextDelta("It waits for your signature.")])
    with FakeShell(daemon.relay) as shell:
        events = run(daemon, engine, space)
        assert not any(c["hand"] == "open" for c in shell.calls)
    assert [c["action"] for c in cards(events)] == ["page_open"]
    assert "Do not file it again" in results(engine.seen[1])[0]


def test_a_form_is_not_filed_while_filling_it_in_still_waits(
    daemon: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    def files(daemon: Daemon, space_id: str, name: str, args: dict[str, Any]) -> Dispatched:
        card = daemon.gate.file(space_id, name, args, name)  # type: ignore[arg-type]
        return Dispatched(f"Filed for the person to sign: {name}", [{"type": "card", "card": card}], card)

    monkeypatch.setattr(turn.browser, "act", files)
    monkeypatch.setattr(
        turn.browser, "offered", lambda daemon, space_id: [tool("page_fill"), tool("page_submit")]
    )
    fill = ToolCall("p1", "page_fill", {"element": "e1", "value": "Dana"})
    send = ToolCall("p2", "page_submit", {"element": "e2"})
    engine = Script([fill], [send], [note(1)], [TextDelta("Sign the first, then I send it.")])
    events = run(daemon, engine, space)
    assert [c["action"] for c in cards(events)] == ["page_fill", "record_put"]
    assert results(engine.seen[2])[-1] == turn.PAGE_WAITS


def test_the_simulated_engine_adds_nothing_after_a_card(daemon: Daemon, space: str) -> None:
    assert turn.CARD_WAITS.startswith(scripted.CARD_FILED)
    run(daemon, scripted.ScriptedEngine(), space, "brief: grow better tea")  # type: ignore[arg-type]
    assert len(daemon.gate.list("waiting")) == 1
    assert "Done" not in daemon.conversation.list(space)[-1]["text"]
