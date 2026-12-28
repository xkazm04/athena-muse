"""The strongest model of each maker and what a seat needs of an engine (ADR NEXT-co): how hard it is asked
to think, that no other model answers unsaid, that Fable is never chosen for the person. No program is run."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.seal import MemorySeal
from athena.engine import DEFAULT_MODELS, EngineError, Usage, cli, sign_in, strongest
from athena.engine.claude_code import ClaudeCodeEngine, argv, read_stream
from athena.engine.cli import CliCall, CliResult
from athena.engine.codex import argv as codex_argv
from athena.engine.models import listing
from athena.engine.prices import PRICES, estimate
from athena.keys import KeyStore

CATALOG = (Path(__file__).parent / "fixtures" / "engine_codex_models.json").read_text(encoding="utf-8")
KEYS = KeyStore(None, seal=MemorySeal())


@pytest.fixture(autouse=True)
def _fresh() -> Iterator[None]:
    strongest.forget()
    sign_in.forget()
    yield
    strongest.RUNNER = sign_in.RUNNER = None
    strongest.forget()
    sign_in.forget()


def result(model: str) -> list[str]:
    said = {"model": model, "content": [{"type": "text", "text": "hi"}]}
    end = {"type": "result", "usage": {"input_tokens": 3, "output_tokens": 1}, "total_cost_usd": 0.01}
    return [json.dumps({"type": "assistant", "message": said}), json.dumps(end)]


def test_each_maker_has_the_program_before_the_key_and_only_priced_models_on_a_key() -> None:
    for ways in strongest.STRONGEST.values():
        assert [e in ("claude_code", "codex", "muse_code") for e, _ in ways] == [True, False]
        assert all(m in PRICES for m in ways[1][1])  # an unpriced one is refused under any limit
    named = [m for ways in strongest.STRONGEST.values() for _, models in ways for m in models]
    assert not any(strongest.is_fable(m) for m in (*named, *DEFAULT_MODELS.values()))


def test_the_effort_is_sent_where_one_is_named_and_a_turn_sends_what_it_did() -> None:
    plain = argv("claude", "sonnet", Path("s.md"))
    assert "--effort" not in plain
    assert argv("claude", "opus", Path("s.md"), "max")[-2:] == ["--effort", "max"]
    assert not any("model_reasoning_effort" in a for a in codex_argv("codex", "m"))
    assert "model_reasoning_effort='max'" in codex_argv("codex", "m", effort="max")


def test_the_ledger_says_the_effort(daemon: Daemon) -> None:
    for effort in ("max", ""):
        engine = ClaudeCodeEngine(
            "claude",
            model="opus",
            effort=effort,
            runner=lambda _: CliResult(result("claude-opus-5-6"), "", 0),
        )
        with daemon.spend.held(engine, "", [], [], surface="probe") as hold:
            list(hold.watch(engine.complete([{"role": "user", "content": "x"}], [])))
    plain, hard = daemon.ledger.page(2)["rows"]
    assert hard["effort"] == "max" and "effort" not in plain


def test_the_highest_effort_is_no_experiment_and_starts_no_other_agent() -> None:
    strongest.RUNNER = lambda _: CliResult([CATALOG], "", 0)
    offers = strongest.codex_offers("codex")
    assert offers["gpt-6.2-sol"] == "max"  # the entry's `ultra` hands tasks to other agents
    assert "gpt-reserve" not in offers  # hidden: Codex does not offer it
    levels = [{"effort": "high", "description": ""}, {"effort": "max", "description": "Experimental."}]
    assert strongest.highest(levels) == "high" and strongest.highest(None) == ""


def test_codex_is_asked_once_a_day_and_the_first_it_offers_is_taken() -> None:
    calls: list[CliCall] = []

    def program(call: CliCall) -> CliResult:
        calls.append(call)
        return CliResult([CATALOG], "", 0)

    strongest.RUNNER = program
    wanted = ("gpt-9-not-offered", "gpt-6.2-sol")
    assert strongest.first_of(wanted, strongest.codex_offers("codex")) == "gpt-6.2-sol"
    strongest.codex_offers("codex")
    assert [c.argv[1:] for c in calls] == [["debug", "models"]]
    strongest.forget()  # "Check again"
    strongest.codex_offers("codex")
    assert len(calls) == 2
    assert strongest.first_of(wanted, []) is None


def test_a_look_that_failed_is_not_kept() -> None:
    strongest.RUNNER = lambda _: CliResult(["no json"], "", 1)
    with pytest.raises(EngineError):
        strongest.codex_offers("codex")
    strongest.RUNNER = lambda _: CliResult([CATALOG], "", 0)
    assert strongest.codex_offers("codex")


@pytest.mark.parametrize(
    ("plan", "fits"),
    [("max", True), ("max_20x", True), ("Claude Max", True), ("ultra", True)]
    + [(p, False) for p in ("pro", "team", "enterprise", "maximum", "", None)],
)
def test_fable_is_offered_only_on_a_plan_known_to_include_it(plan: str | None, fits: bool) -> None:
    assert strongest.fable_fits(plan) is fits
    offered = {m["id"]: m for m in listing("claude_code", KEYS, plan=plan)["models"]}
    assert ("fable" in offered) is fits
    assert offered["sonnet"].get("default") is True  # offered, never chosen


def test_the_route_offers_fable_by_the_plan_of_the_account_in_use(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(cli, "which", lambda p: f"/bin/{p}")
    monkeypatch.setattr(type(daemon.usage.accounts), "folder", lambda _self: tmp_path)
    plans = {str(tmp_path): "max_20x", "": "pro"}

    def program(call: CliCall) -> CliResult:
        plan = plans[call.env.get("CLAUDE_CONFIG_DIR", "")]
        said = {"loggedIn": True, "authMethod": "claude.ai", "planTier": plan, "email": "a@example.com"}
        return CliResult([json.dumps(said)], "", 0)

    sign_in.RUNNER = program
    ids = [m["id"] for m in client.get("/engines/claude_code/models").json()["models"]]
    assert "fable" in ids
    assert sign_in.status("claude_code", "/bin/claude").plan == "pro"  # kept apart, account by account


def test_claude_code_may_not_hand_the_call_to_another_model_and_says_who_answered() -> None:
    calls: list[CliCall] = []

    def program(call: CliCall) -> CliResult:
        calls.append(call)
        return CliResult(result("claude-sonnet-5-6"), "", 0)

    engine = ClaudeCodeEngine("claude", model="opus", runner=program)
    usage = [c for c in engine.complete([{"role": "user", "content": "x"}], []) if isinstance(c, Usage)]
    assert calls[0].env["CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK"] == "1"
    assert usage[0].model == "claude-sonnet-5-6" and not strongest.same_model("opus", usage[0].model)
    assert read_stream(result("claude-opus-5-6"))[1] == Usage(3, 1, 0.01)  # who answered changes no count


@pytest.mark.parametrize(
    ("asked", "answered", "same"),
    [
        ("opus", "claude-opus-5-6", True),
        ("opus", "claude-sonnet-5-6", False),
        ("claude-opus-5-6", "claude-opus-5-6-20261210", True),
        ("claude-opus-5-6", "claude-opus-5-5", False),
        ("gpt-6.3-astra", "gpt-6.3-astra-2026-12-11", True),
        ("gpt-6.3-astra", "gpt-6.3-astra-mini", False),
        ("gpt-6.3-astra", None, True),
    ],
)
def test_the_model_that_answered_is_compared_with_the_one_asked(
    asked: str, answered: str | None, same: bool
) -> None:
    assert strongest.same_model(asked, answered) is same


def test_no_child_gets_the_key_of_a_maker_athena_does_not_run(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("XAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"):
        monkeypatch.setenv(name, "synthetic-not-real")
    env: dict[str, Any] = cli.child_env()
    assert "synthetic-not-real" not in env.values()


def test_the_two_new_prices() -> None:
    assert estimate("claude-fable-5-2", 1_000_000, 1_000_000) == 48.0
    assert estimate("grok-4.7", 100_000, 0) == 0.2
    assert estimate("grok-4.7", 200_000, 0) == 0.8  # "200k prompt tokens or more"
