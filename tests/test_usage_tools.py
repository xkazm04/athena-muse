"""ADR 0072 with ADR 0064: Athena reads the plans, the budgets and the settings in a chat turn of the
person's, and changes a setting at once only when the turn read nothing from outside. Otherwise a card
waits, and the setting changes when the person signs. Nobody but her own turn is offered any of it."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import connect, names, rpc
from athena import mcp, turn
from athena.agents.store import offered_names
from athena.app import Daemon
from athena.chores.portal import Portal
from athena.chores.spec import PLAYBOOKS_ENV, load_chore
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.links.asked import Asked
from athena.memory import Source
from athena.operations import checkers
from athena.usage.tools import NAMES
from links_kit import Engine, linked, tool, use
from test_chores_spec import make_chore
from test_taint import live, signing, waiting
from test_usage_holds import Fakes, codex, fakes, key, plan, window

__all__ = ["fakes", "signing"]
LABEL = "Hold routines that can wait once this much of a plan is used"
URL = "http://127.0.0.1:9/mcp"


def call(daemon: Daemon, name: str, source: Source, space: str = "", **args: Any) -> Any:
    return turn.dispatch(daemon, space, ToolCall("u1", name, args), source=source)


def tainted_set(daemon: Daemon, space: str = "", **args: Any) -> Any:
    """`usage_set` in a turn that read an outside answer first."""
    with live() as source:
        call(daemon, "no_such_tool", source, space)
        return call(daemon, "usage_set", source, space, **args)


@pytest.fixture
def heard(daemon: Daemon) -> list[Any]:
    out: list[Any] = []
    daemon.events.listen(lambda e: out.append(e) if e["type"] == "usage" else None)
    return out


# --- one change --------------------------------------------------------------------------------------------


def test_a_clean_turn_changes_a_setting_at_once(daemon: Daemon, heard: list[Any]) -> None:
    with live() as source:
        call(daemon, "usage_status", source)  # neither read taints the turn
        call(daemon, "usage_settings", source)
        done = call(daemon, "usage_set", source, key="hold_at_pct", value=80)
        assert done.card is None and done.result == "Changed hold_at_pct from 95 percent to 80 percent."
        assert daemon.usage.params.number("hold_at_pct") == 80 and heard == [{"type": "usage"}]
        call(daemon, "usage_set", source, key="hold_at_pct", value=None)
        assert daemon.usage.params.number("hold_at_pct") == 95
        assert call(daemon, "remember", source, text="The plan is watched").card is None
    assert waiting(daemon) == []


def test_a_tainted_turn_changes_nothing_until_the_person_signs(signing: Daemon, heard: list[Any]) -> None:
    space = signing.spaces.create({"name": "Studio"})["id"]
    done = tainted_set(signing, space, key="hold_at_pct", value=80)
    [card] = waiting(signing)
    assert done.card == card and "Nothing has changed yet" in done.result
    assert (card["action"], card["space_id"]) == ("usage_set", space)
    assert card["label"] == (
        f'Change this setting from 95 percent to 80 percent? "{LABEL}" '
        "It came from a turn that read a tool's answer."
    )
    assert signing.usage.params.number("hold_at_pct") == 95 and heard == []
    signed = signing.gate.resolve(card["id"], "approve")
    assert signed["state"] == "approved" and signed["outcome"] == f"{LABEL}: 80 percent."
    assert signing.usage.params.number("hold_at_pct") == 80 and heard == [{"type": "usage"}]


def test_declining_changes_nothing(signing: Daemon) -> None:
    tainted_set(signing, key="budget_usd.anthropic", value=9000)
    [card] = waiting(signing)
    assert "from not set to $9,000.00" in card["label"]
    signing.gate.resolve(card["id"], "decline")
    assert signing.usage.params.budget("anthropic") is None


def test_a_change_no_running_turn_asks_for_files_a_card(daemon: Daemon) -> None:
    done = call(daemon, "usage_set", Source(turn_id="turn_gone"), key="auto_switch", value=True)
    assert done.card is not None and "a turn that has ended" in done.card["label"]
    assert "from off to on" in done.card["label"] and not daemon.usage.params.on("auto_switch")


@pytest.mark.parametrize(
    ("args", "said"),
    [
        ({"key": "hold_at_pct", "value": 20}, "50 to 100 percent"),
        ({"key": "nothing", "value": 1}, "there is no usage setting"),
        ({"key": ["hold_at_pct"], "value": 1}, "there is no usage setting"),
        ({"key": "hold_at_pct"}, "Send key and value"),  # a value left out is not a wish for the default
    ],
)
def test_a_change_that_does_not_fit_is_refused_in_words_and_files_nothing(
    daemon: Daemon, args: dict[str, Any], said: str
) -> None:
    daemon.usage.params.set("hold_at_pct", 70)
    done = tainted_set(daemon, **args)
    assert done.refused and said in done.result and waiting(daemon) == []
    assert daemon.usage.params.number("hold_at_pct") == 70


def test_a_value_in_force_already_asks_for_no_signature(daemon: Daemon) -> None:
    done = tainted_set(daemon, key="hold_at_pct", value=95)
    assert done.card is None and "already" in done.result and waiting(daemon) == []


def test_a_signed_change_that_was_cut_off_is_known_by_the_value_in_force(daemon: Daemon) -> None:
    check: Any = checkers(daemon)["usage_set"]
    for value, stored in ((80, 80), (None, None)):
        daemon.usage.params.set("hold_at_pct", 60)
        [card] = [tainted_set(daemon, key="hold_at_pct", value=value).card]
        assert check(card, None) is None
        daemon.usage.params.set("hold_at_pct", stored)
        assert check(card, None).outcome == "ok"


# --- who is offered it ----------------------------------------------------------------------


def test_every_ordinary_chat_turn_has_the_three(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Studio"})["id"]
    for where in ("", space):
        engine: Any = Engine("Fine.")
        list(turn.run_turn(daemon, engine, "How are my plans?", where))
        assert set(engine.tools[0]) >= NAMES
        with live() as source:  # and the lease of a turn on an engine that calls her tools itself
            lease = daemon.mcp.mint(where, turn_id=source.turn_id, tools=frozenset(engine.tools[0]))
            listed: Any = mcp.handle(daemon, lease, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
            assert {t["name"] for t in listed["result"]["tools"]} >= NAMES
            out = mcp.call_tool(daemon, lease, "usage_set", {"key": "hold_at_pct", "value": 80})
            assert out["isError"] is False
        daemon.usage.params.set("hold_at_pct", None)


def test_a_portal_turn_has_none(daemon: Daemon, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(PLAYBOOKS_ENV, str(tmp_path))
    portal = Portal(load_chore(make_chore(tmp_path)), "desk")
    engine: Any = Engine("Fine.")
    list(turn.run_turn(daemon, engine, "go through the bills", "", portal=portal))
    assert engine.tools[0] and not NAMES & set(engine.tools[0])


def test_no_agent_and_no_outside_host_is_offered_any(client: TestClient, daemon: Daemon) -> None:
    daemon.mcp_url = URL
    space = client.post("/spaces", json={"name": "Channel"}).json()["id"]
    assert not NAMES & offered_names(daemon, space)
    refused = client.post(f"/spaces/{space}/agents", json={"label": "C", "tools": ["usage_set"]})
    assert refused.status_code == 400
    tokens = [connect(client, space)["token"]]
    tokens.append(client.post("/mcp/lease", json={"space_id": space}).json()["token"])
    for token in tokens:
        assert not NAMES & set(names(client, token))
        for name in NAMES:
            args = {"name": name, "arguments": {"key": "hold_at_pct", "value": 80}}
            assert rpc(client, token, "tools/call", args).json()["result"]["isError"] is True
    assert daemon.usage.params.number("hold_at_pct") == 95 and waiting(daemon) == []


def test_no_turn_a_connected_app_asked_for_has_any(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    engine = use(monkeypatch, Engine(ToolCall("c1", "usage_set", {"key": "hold_at_pct", "value": 80}), "Ok."))
    _, token = linked(client, daemon)
    tool(client, token, "ask_athena", space_id=space, text="Raise it")
    assert engine.tools and not NAMES & set(engine.tools[0])
    assert daemon.usage.params.number("hold_at_pct") == 95 and waiting(daemon) == []
    # and the door itself refuses, whatever was offered
    asked: Any = object.__new__(Asked)
    with live() as source:
        done = turn.dispatch(daemon, space, ToolCall("c1", "usage_status", {}), source=source, by_app=asked)
    assert done.refused


# --- what she reads ----------------------------------------------------------------------


def test_the_status_says_each_figure_its_age_and_what_is_not_known(daemon: Daemon, fakes: Fakes) -> None:
    aged = window(used=42.9)
    aged["read_at"], aged["pace"] = "2026-12-23T11:48:00Z", "ahead"
    aged["run_out_at"] = "2026-12-26T10:00:00Z"
    rolled = window("session", 100.0)
    rolled["state"] = "rolled"
    fakes.plans = [
        plan(aged, rolled, label="Work", plan="max"),
        codex(state="signed_out", reason="Codex is not signed in", last_ok="2026-12-21T12:00:00Z"),
    ]
    fakes.keys = [key(16.0, held=1.5)]
    fakes.add("acc_default", "Work", active=True)
    fakes.accounts[0]["email"] = "someone@example.com"
    with live() as source:
        said = call(daemon, "usage_status", source).result
    assert said.splitlines() == [
        "Claude plan, Work (max), the account in use:",
        "- week: 42% used, faster than an even pace, starts again Sunday 16:00 UTC, "
        "would run out Saturday 10:00 UTC (est.); read 12 minutes ago",
        "- session: how much is used is not known (last read just now)",
        "ChatGPT plan:",
        "- Codex is not signed in. Last read 2 days ago.",
        "Anthropic key this month: $16.00 spent by Athena (est.), $1.50 set aside for calls running now, "
        "budget $20.00.",
        "Nothing is held.",
    ]


def test_the_status_says_so_when_nothing_was_read(daemon: Daemon, fakes: Fakes) -> None:
    with live() as source:
        said = call(daemon, "usage_status", source).result
    assert said == "Plans: not known; none has been read.\nProvider keys: none in use.\nNothing is held."


def test_the_settings_say_key_value_and_range(daemon: Daemon) -> None:
    daemon.usage.params.set("hold_at_pct", 80)
    with live() as source:
        lines = call(daemon, "usage_settings", source).result.splitlines()
    assert len(lines) == len(daemon.usage.params.list())
    assert lines[0] == f"- hold_at_pct: 80 percent (50 to 100 percent; default 95 percent). {LABEL}."
    assert any(x.startswith("- auto_switch: off (true or false; default off).") for x in lines)
    assert any(x.startswith("- budget_usd.meta: not set (0.01 to 10000 USD).") for x in lines)
    assert any(x.startswith("- watch.codex: auto (auto or on or off; default auto).") for x in lines)


def test_a_signed_change_out_of_range_by_then_goes_back_to_the_person(signing: Daemon) -> None:
    [card] = [tainted_set(signing, key="hold_at_pct", value=80).card]
    signing.store.run("UPDATE cards SET args = replace(args, '80', '20') WHERE id = ?", (card["id"],))
    with pytest.raises(ApiError):
        signing.gate.resolve(card["id"], "approve")
    assert signing.gate.get(card["id"])["state"] == "waiting"
    assert signing.usage.params.number("hold_at_pct") == 95
