"""Spend limits before the call (ADR 0043): each model call is estimated from its prompt, its engine's
reply bound and the list's rate, checked against the project's monthly and per-turn limits, and held
while it runs. A call that would pass a limit, or whose rate is unknown while a limit is set, is refused
in plain words before anything is called; an engine on the person's plan or local never is."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import SpendView
from athena.drafts.author import call_model
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.meta import MAX_TOKENS, MuseEngine
from athena.routines.context import CeilingReached, RunContext
from athena.spend import METERED, OUTPUT_TOKENS, Guess, Spend, SpendRefused, guess, prompt_tokens, refusal
from athena.store import Store
from athena.turn import run_turn
from connectors_kit import conforms
from routines_kit import project as routine_project

#: A reply bound that makes the estimate about $0.43 at muse-spark-1.3's rate ($4.25 per 1M out).
BOUND = 100_000
#: A call that reports this much usage cost $0.395 (est.).
BIG = Usage(input_tokens=10_000, output_tokens=90_000)


class Metered:
    """A Muse API stand-in: paid per token, at a listed rate unless `model` says otherwise."""

    id = "muse"
    simulated = False
    cost_estimated = True

    def __init__(
        self,
        model: str = "muse-spark-1.3",
        usage: Usage | None = BIG,
        rounds: list[list[Any]] | None = None,
        fail: bool = False,
    ) -> None:
        self.model = model
        self.max_tokens = BOUND
        self.usage = usage
        self.rounds = rounds or [[TextDelta("Done.")]]
        self.fail = fail
        self.calls = 0

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.calls += 1
        if self.fail:
            raise EngineError("Meta did not answer in time")
        yield from self.rounds[min(self.calls, len(self.rounds)) - 1]
        if self.usage is not None:
            yield self.usage

    def probe(self) -> dict[str, Any]:
        return {"ok": True}


class OnPlan(Metered):
    """Claude Code on the person's plan: its model has no listed rate, and that never stops it."""

    id = "claude_code"

    def __init__(self) -> None:
        super().__init__(model="sonnet", usage=Usage(1000, 100, cost_usd=0.9))


def studio(daemon: Daemon, **caps: float) -> str:
    space: str = daemon.spaces.create({"name": "Studio"})["id"]
    if caps:
        daemon.spend.set_caps(space, caps)
    return space


def spent_before(daemon: Daemon, space: str, usd: float) -> None:
    daemon.ledger.record(
        surface="turn",
        space_id=space,
        engine="muse",
        model="muse-spark-1.3",
        latency_ms=5,
        ok=True,
        input_tokens=1,
        output_tokens=1,
        cost_usd=usd,
        cost_estimated=True,
    )


def errors(events: list[dict[str, Any]]) -> list[str]:
    return [e["reason"] for e in events if e["type"] == "error"]


# --- the pure rules --------------------------------------------------------------------------------


def test_the_estimate_reads_the_prompt_the_reply_bound_and_the_list() -> None:
    messages = [{"role": "user", "content": "x" * 397}]  # 400+ characters as sent
    assert prompt_tokens(messages, []) == -(-len(json.dumps(messages)) // 4)
    g = guess(Metered(), messages, [])
    assert (g.output_tokens, g.metered) == (BOUND, True)
    assert g.cost_usd == pytest.approx((g.input_tokens * 1.25 + BOUND * 4.25) / 1_000_000)
    assert guess(Metered(model="muse-mystery"), messages, []).cost_usd is None  # unlisted: never guessed
    plan = guess(OnPlan(), messages, [])
    assert (plan.metered, plan.cost_usd) == (False, None)
    no_bound = Metered()
    no_bound.max_tokens = 0
    assert guess(no_bound, messages, []).output_tokens == OUTPUT_TOKENS


def test_the_refusal_rule() -> None:
    priced = Guess("muse-spark-1.3", 10, 10, 0.40, True)
    assert refusal({}, priced, month_spent=99.0, turn_spent=99.0) is None  # no limit, no refusal
    assert refusal({"month_usd": 1.0}, priced, month_spent=0.60, turn_spent=0) is None  # exactly at
    over = refusal({"month_usd": 1.0}, priced, month_spent=0.61, turn_spent=0)
    assert (
        over is not None and "monthly limit of $1.00" in over and "$0.61 is spent this month (est.)" in over
    )
    turn = refusal({"turn_usd": 0.5}, priced, month_spent=0, turn_spent=0.2)
    assert turn is not None and "limit of $0.50 a turn" in turn and "this turn has spent $0.20" in turn
    unknown = Guess("muse-mystery", 10, 10, None, True)
    said = refusal({"turn_usd": 5.0}, unknown, month_spent=0, turn_spent=0)
    assert said is not None and "does not know what muse-mystery costs" in said
    plan = Guess("sonnet", 10, 10, None, False)
    assert refusal({"month_usd": 0.01, "turn_usd": 0.01}, plan, month_spent=50, turn_spent=50) is None


# --- the turn path ---------------------------------------------------------------------------------


def test_a_turn_that_would_pass_the_monthly_limit_calls_nothing_and_says_why(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=1.0)
    spent_before(daemon, space, 0.70)
    engine = Metered()
    events = list(run_turn(daemon, engine, "Plan the week", space))  # type: ignore[arg-type]
    [reason] = errors(events)
    assert "pass this project's monthly limit of $1.00" in reason and "$0.70 is spent this month" in reason
    assert engine.calls == 0
    assert daemon.ledger.page(10)["totals"]["calls"] == 1  # only the earlier row: nothing was called
    kept = daemon.conversation.list(space)[-1]
    assert kept.get("stopped") == reason  # the stopped turn keeps why (ADR 0024)
    assert daemon.spend.view(space)["held_usd"] == 0


def test_under_the_limit_the_turn_runs_and_its_cost_replaces_the_hold(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=0.8)
    engine = Metered()
    events = list(run_turn(daemon, engine, "Plan the week", space))  # type: ignore[arg-type]
    assert errors(events) == [] and engine.calls == 1
    view = daemon.spend.view(space)
    conforms(view, SpendView)
    assert view["held_usd"] == 0 and view["spent_usd"] == pytest.approx(0.395)  # the usage, not the estimate
    # the next turn's estimate no longer fits beside what was spent
    again = list(run_turn(daemon, engine, "And next week?", space))  # type: ignore[arg-type]
    assert "monthly limit" in errors(again)[0] and engine.calls == 1


def test_the_per_turn_limit_counts_the_turns_calls_together(daemon: Daemon) -> None:
    space = studio(daemon, turn_usd=0.5)
    recall = ToolCall("c1", "recall", {"query": "last week"})
    engine = Metered(rounds=[[recall], [TextDelta("Done.")]])
    events = list(run_turn(daemon, engine, "What did we say?", space))  # type: ignore[arg-type]
    [reason] = errors(events)
    assert engine.calls == 1  # the second round would have passed the turn's limit
    assert "limit of $0.50 a turn" in reason and "this turn has spent $0.40 (est.)" in reason
    fresh = list(run_turn(daemon, Metered(), "Hello", space))  # type: ignore[arg-type]
    assert errors(fresh) == []  # a new turn starts from nothing


def test_an_unknown_rate_is_refused_only_while_a_limit_is_set(daemon: Daemon) -> None:
    free = studio(daemon)
    assert errors(list(run_turn(daemon, Metered(model="muse-mystery"), "Hi", free))) == []  # type: ignore[arg-type]
    capped = studio(daemon, month_usd=50.0)
    engine = Metered(model="muse-mystery")
    [reason] = errors(list(run_turn(daemon, engine, "Hi", capped)))  # type: ignore[arg-type]
    assert "does not know what muse-mystery costs" in reason and engine.calls == 0


def test_an_engine_on_the_plan_is_never_refused_nor_counted(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=0.01, turn_usd=0.01)
    spent_before(daemon, space, 0.01)
    for _ in range(2):
        assert errors(list(run_turn(daemon, OnPlan(), "Hi", space))) == []  # type: ignore[arg-type]
    assert daemon.spend.view(space)["spent_usd"] == pytest.approx(0.01)  # its own figures are not money


def test_a_metered_call_with_no_usage_keeps_its_estimate_and_a_failed_one_releases_it(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=5.0)
    list(run_turn(daemon, Metered(fail=True), "Hi", space))  # type: ignore[arg-type]
    assert daemon.spend.view(space)["spent_usd"] == 0
    list(run_turn(daemon, Metered(usage=None), "Hi", space))  # type: ignore[arg-type]
    row = daemon.ledger.page(1)["rows"][0]
    # ADR 0062: the row carries the estimate, labelled est., with no tokens it never knew
    assert row["cost_usd"] == pytest.approx(0.425, abs=0.01) and row["cost_estimated"] is True
    assert "input_tokens" not in row
    assert daemon.spend.view(space)["spent_usd"] == pytest.approx(row["cost_usd"])


def test_a_running_call_holds_its_estimate_against_a_second(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=0.6)
    messages = [{"role": "user", "content": "hi"}]
    with daemon.spend.held(Metered(), space, messages, [], surface="turn") as first:  # type: ignore[arg-type]
        assert daemon.spend.view(space)["held_usd"] == pytest.approx(first.held_usd)
        with (
            pytest.raises(SpendRefused, match="monthly limit"),
            daemon.spend.held(Metered(), space, messages, [], surface="turn"),  # type: ignore[arg-type]
        ):
            pass
    assert daemon.spend.view(space)["held_usd"] == 0


# --- another surface: a routine's read and a draft's step ---------------------------------------------


def test_a_routine_stops_at_the_projects_limit_before_calling(daemon: Daemon) -> None:
    space = routine_project(daemon, None)
    daemon.spend.set_caps(space, {"month_usd": 0.1})
    routine = next(r for r in daemon.routines.ensure_defaults(space) if r["kind"] == "watch")
    engine = Metered()
    ctx = RunContext(daemon, space, routine, engine_of=lambda: engine)  # type: ignore[arg-type,return-value]
    with pytest.raises(CeilingReached, match=r"monthly limit of \$0\.10"):
        ctx.extract("system", "user", "items")
    assert engine.calls == 0 and ctx.spent_usd is None


def test_a_draft_step_refused_by_a_limit_is_an_engine_error_in_plain_words(daemon: Daemon) -> None:
    space = studio(daemon, turn_usd=0.1)
    engine = Metered()
    with pytest.raises(EngineError, match=r"limit of \$0\.10 a turn"):
        call_model(daemon, engine, space, [{"role": "user", "content": "write it"}])  # type: ignore[arg-type]
    assert engine.calls == 0 and daemon.ledger.page(5)["rows"] == []


def test_the_muse_api_is_told_the_bound_the_estimate_reserves() -> None:
    sent: list[dict[str, Any]] = []

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    engine = MuseEngine(
        "k", model="muse-spark-1.3", base_url="https://api.example", transport=httpx.MockTransport(answer)
    )
    list(engine.complete([{"role": "user", "content": "hi"}], []))
    assert sent[0]["max_tokens"] == MAX_TOKENS == guess(engine, [], []).output_tokens


# --- the limits on the wire and on disk ------------------------------------------------------------


def test_the_limits_are_set_read_and_cleared_on_the_wire(client: TestClient, daemon: Daemon) -> None:
    space = studio(daemon)
    set_ = client.post(f"/spaces/{space}/spend", json={"month_usd": 20, "turn_usd": 0.5})
    assert set_.status_code == 200
    view = client.get(f"/spaces/{space}/spend").json()
    conforms(view, SpendView)
    assert view["caps"] == {"month_usd": 20.0, "turn_usd": 0.5} and view["cost_estimated"] is True
    assert view["month"] == view["month"][:7] and view["spent_usd"] == 0
    cleared = client.post(f"/spaces/{space}/spend", json={"turn_usd": None}).json()
    assert cleared["caps"] == {"month_usd": 20.0}
    for body, said in (
        ({"month_usd": -1}, "more than $0"),
        ({"month_usd": 20_000}, "at most $10,000.00"),
        ({"month_usd": "ten"}, "a number of dollars"),
        ({"month_usd": True}, "a number of dollars"),
        ({"week_usd": 1}, "no limit called week_usd"),
        ({}, "send month_usd or turn_usd"),
    ):
        refused = client.post(f"/spaces/{space}/spend", json=body)
        assert refused.status_code == 400 and said in refused.json()["reason"], body
    assert client.post("/spaces/core/spend", json={"month_usd": 1}).status_code == 400
    assert client.get("/spaces/core/spend").status_code == 404
    assert client.get("/spaces/spc_nothere/spend").status_code == 404
    assert client.post("/spaces/spc_nothere/spend", json={"month_usd": 1}).status_code == 404


def test_a_project_from_before_limits_reads_as_having_none(tmp_path: Path) -> None:
    path = tmp_path / "athena.db"
    old = sqlite3.connect(path)
    old.execute(
        "CREATE TABLE spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL,"
        " apps TEXT NOT NULL, hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL)"
    )
    old.execute("INSERT INTO spaces VALUES ('spc_old', 'Old', '', '[]', 1, 'x', 'x')")
    old.commit()
    old.close()
    store = Store(path)
    try:
        spend = Spend(store)
        assert spend.caps("spc_old") == {}
        assert spend.set_caps("spc_old", {"month_usd": 3})["caps"] == {"month_usd": 3.0}
    finally:
        store.close()


def test_every_engine_billed_on_the_persons_own_key_is_metered() -> None:
    """Read from the manifests (ADR 0034): the Muse API, the Claude API and OpenAI's API (planned, ADR
    0083) are paid per token on the person's key; a plan, a local model and the stand-in are not."""
    assert {"muse", "claude_api", "openai_api"} == METERED
    claude = Metered(model="claude-sonnet-5-5")
    claude.id = "claude_api"  # type: ignore[assignment]
    g = guess(claude, [{"role": "user", "content": "hi"}], [])
    assert g.metered and g.cost_usd is not None


def test_a_claude_api_turn_is_held_to_the_projects_limit(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=0.01)
    claude = Metered(model="claude-sonnet-5-5")
    claude.id = "claude_api"  # type: ignore[assignment]
    reason = errors(list(run_turn(daemon, claude, "Hi", space)))  # type: ignore[arg-type]
    assert reason and claude.calls == 0
