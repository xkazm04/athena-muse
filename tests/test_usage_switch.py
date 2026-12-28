"""ADR 0072: Athena moves to another Claude account only when the person asked for that, only from a plan
known to be nearly used up to one known to have room, and at most once in five minutes. The account's folder
reaches both of Claude Code's call paths, and nothing is set while the person has one account."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from athena import clock
from athena.app import Daemon
from athena.engine import McpAccess, for_daemon
from athena.engine.claude_code import FOLDER_ENV, TOKEN_ENV, ClaudeCodeEngine
from athena.engine.cli import CliCall, CliResult
from athena.keys import KeyStore
from athena.replay import run as replay
from athena.usage.readers import claude_env
from usage_kit import NOW, WEEK_END, Fakes, again, plan, window, wire

DONE = json.dumps({"type": "result", "is_error": False, "usage": {"input_tokens": 1, "output_tokens": 1}})


@pytest.fixture
def fakes(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> Fakes:
    """Work is in use and nearly used up; Home has room. The person asked Athena to switch by herself."""
    monkeypatch.setattr(clock, "now", lambda: NOW)
    out = wire(daemon)
    out.plans = [plan(window(used=96.0)), plan(window(used=5.0), window("session", 1.0), account="acc_b")]
    out.add("acc_default", "Work", active=True)
    out.add("acc_b", "Home")
    daemon.usage.params.set("auto_switch", True)
    return out


def kinds(daemon: Daemon, **later: float) -> list[str]:
    """The notices of a poll some time `later`, by a new Acting each time (as after a restart)."""
    return [n["kind"] for n in again(daemon).after_poll(daemon, NOW + timedelta(**later))]


def test_it_moves_to_the_account_with_room_and_says_so(daemon: Daemon, fakes: Fakes) -> None:
    notices = daemon.usage.acting.after_poll(daemon, NOW)
    assert fakes.used == ["acc_b"]
    assert notices[0] == {
        "kind": "switched",
        "source": "plan:claude_code:acc_b",
        "words": "Your Claude week (Work) is 96% used, so Athena now uses another account: Home.",
    }


def test_never_without_being_asked(daemon: Daemon, fakes: Fakes) -> None:
    daemon.usage.params.set("auto_switch", None)
    assert "switched" not in kinds(daemon) and fakes.used == []


def test_not_below_the_share_the_person_set(daemon: Daemon, fakes: Fakes) -> None:
    daemon.usage.params.set("switch_at_pct", 97)
    assert "switched" not in kinds(daemon) and fakes.used == []


@pytest.mark.parametrize("state", ["stale", "unreadable", "signed_out", "unread", "off", "local_only"])
def test_never_from_or_to_a_plan_not_read_now(daemon: Daemon, fakes: Fakes, state: Any) -> None:
    for at in (0, 1):
        was = fakes.plans[at]["state"]
        fakes.plans[at]["state"] = state
        assert "switched" not in kinds(daemon) and fakes.used == []
        fakes.plans[at]["state"] = was


def test_never_from_a_window_not_known_now(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans[0]["windows"][0]["state"] = "rolled"
    assert "switched" not in kinds(daemon) and fakes.used == []


def test_a_candidate_is_signed_in_and_known_to_have_room_in_every_window(
    daemon: Daemon, fakes: Fakes
) -> None:
    rolled = window("session", 1.0)
    rolled["state"] = "rolled"
    for windows in (
        [],
        [window("week:fable", 1.0)],
        [window(used=5.0), window("session", None)],
        [window(used=5.0), rolled],
        [window(used=5.0), window("session", 95.0)],
    ):
        fakes.plans[1]["windows"] = windows
        assert "switched" not in kinds(daemon) and fakes.used == []
    fakes.plans[1]["windows"] = [window(used=5.0)]
    fakes.accounts[1]["state"] = "unknown"
    assert "switched" not in kinds(daemon) and fakes.used == []


def test_the_soonest_week_reset_first_and_the_next_when_one_refuses(daemon: Daemon, fakes: Fakes) -> None:
    for name, reset in (("acc_c", WEEK_END - timedelta(days=2)), ("acc_d", None)):
        fakes.plans.insert(0, plan(window(used=5.0, reset=reset), account=name))
        fakes.add(name, name)
    fakes.refuses = {"acc_c"}
    tried: list[str] = []
    use = fakes.use

    def noting(account_id: str) -> None:
        tried.append(account_id)
        use(account_id)

    fakes.use = noting  # type: ignore[method-assign]
    assert "switched" in kinds(daemon)
    assert tried == ["acc_c", "acc_b"]  # the one with no known reset would have come last
    assert fakes.used == ["acc_b"]


def test_at_most_once_in_five_minutes_across_a_restart(daemon: Daemon, fakes: Fakes) -> None:
    assert "switched" in kinds(daemon)
    fakes.plans[0]["windows"], fakes.plans[1]["windows"] = [window(used=5.0)], [window(used=99.0)]
    assert "switched" not in kinds(daemon, minutes=4, seconds=59)
    assert "switched" in kinds(daemon, minutes=5)
    assert fakes.used == ["acc_b", "acc_default"]


def test_or_as_seldom_as_the_person_set(daemon: Daemon, fakes: Fakes) -> None:
    daemon.usage.params.set("switch_every_min", 60)
    assert "switched" in kinds(daemon)
    fakes.plans[0]["windows"], fakes.plans[1]["windows"] = [window(used=5.0)], [window(used=99.0)]
    assert "switched" not in kinds(daemon, minutes=59)
    assert "switched" in kinds(daemon, minutes=60)


def test_it_still_moves_with_notices_off_and_the_windows_hear_it(daemon: Daemon, fakes: Fakes) -> None:
    heard: list[Any] = []
    daemon.events.listen(heard.append)
    daemon.usage.params.set("notices", False)
    assert kinds(daemon) == [] and fakes.used == ["acc_b"]
    assert heard == [{"type": "usage"}]


def test_no_engine_or_model_is_ever_changed(daemon: Daemon, fakes: Fakes) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    daemon.spaces.set_engine(space, "claude_code", "opus")
    daemon.settings.set("engine", "codex")
    assert "switched" in kinds(daemon)
    assert daemon.spaces.engine_of(space) == ("claude_code", "opus")
    assert daemon.settings.engine_choice() == "codex"


# --- the folder ------------------------------------------------------------------------------------------


def envs(folder: Path | None) -> list[dict[str, str]]:
    """What both call paths of an engine pass to `claude`."""
    seen: list[CliCall] = []

    def run(call: CliCall) -> CliResult:
        seen.append(call)
        return CliResult([DONE], "", 0)

    def stream(call: CliCall) -> Iterator[str]:
        seen.append(call)
        yield DONE

    engine = ClaudeCodeEngine("claude", model="sonnet", runner=run, streamer=stream, folder=folder)
    list(engine.complete([{"role": "user", "content": "hi"}], []))
    list(engine.agent([{"role": "user", "content": "hi"}], McpAccess("u", "t", [])))
    assert len(seen) == 2
    return [c.env for c in seen]


def test_both_call_paths_carry_the_folder_only_when_one_is_set(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert all(env[FOLDER_ENV] == str(tmp_path) for env in envs(tmp_path))
    assert all(FOLDER_ENV not in env for env in envs(None))
    monkeypatch.setenv(FOLDER_ENV, "mine")  # the person's own choice for this computer stays
    assert all(env[FOLDER_ENV] == "mine" for env in envs(None))


def test_a_sign_in_in_the_environment_is_the_computers_own_account_alone(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(TOKEN_ENV, "given")
    assert all(TOKEN_ENV not in env for env in [*envs(tmp_path), claude_env(tmp_path)])
    assert all(env[TOKEN_ENV] == "given" for env in [*envs(None), claude_env(None)])


def test_the_next_engine_built_uses_the_account_and_one_already_built_does_not(
    daemon: Daemon, fakes: Fakes, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: name)
    daemon.settings.set("engine", "claude_code")
    before: Any = for_daemon(daemon, KeyStore(None))
    fakes.where = tmp_path
    after: Any = for_daemon(daemon, KeyStore(None))
    assert FOLDER_ENV not in before._env() and after._env()[FOLDER_ENV] == str(tmp_path)


def test_the_ledger_says_which_account_a_call_ran_on(daemon: Daemon, tmp_path: Path) -> None:
    daemon.store.run(
        "INSERT INTO usage_accounts(id, label, folder, own_folder, state, created) "
        "VALUES ('acc_b', 'Home', ?, 0, 'signed_in', '')",
        (str(tmp_path),),
    )

    def ran_on(folder: Path | None) -> object:
        engine = ClaudeCodeEngine("claude", model="m", runner=lambda _: CliResult(0, DONE, ""), folder=folder)
        with daemon.spend.held(engine, "", [], [], surface="turn"):
            pass
        return daemon.ledger.page(1)["rows"][0].get("account")

    assert [ran_on(None), ran_on(tmp_path)] == ["acc_default", "acc_b"]
    daemon.store.run("DELETE FROM usage_accounts WHERE id = 'acc_b'")
    assert ran_on(tmp_path) is None  # it was taken out meanwhile: nobody guesses
    assert daemon.ledger.page(2)["rows"][1]["account"] == "acc_b"


def test_a_replay_runs_on_the_account_in_use(
    daemon: Daemon, fakes: Fakes, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: name)
    fakes.where = tmp_path
    engine: Any = replay.build(daemon, KeyStore(None), replay.Arm("claude_code", ""))
    assert engine._env()[FOLDER_ENV] == str(tmp_path)
