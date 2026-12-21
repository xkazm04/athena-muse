"""ADR 0072: a routine the person marked as able to wait is held on a tick while the plan or the budget it
runs on is used up, and runs on the first tick with room. Only a known, fresh reading ever holds.

The fakes here answer the contract's shapes in place of the plans, the accounts and the money; the other
usage tests use them too."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, cast

import pytest

from athena import clock
from athena.app import Daemon
from athena.contracts import EngineId, UsageAccount, UsageKey, UsagePlan, UsageProvider, UsageWindow
from athena.engine import for_daemon, would_run
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.routines.context import RunContext
from athena.usage.acting import Acting
from routines_kit import host, kind, project, watch_of

NOW = datetime(2026, 12, 23, 12, 0, tzinfo=UTC)  # a Wednesday
WEEK_END = datetime(2026, 12, 27, 16, 0, tzinfo=UTC)  # the Sunday the captured reading resets on


def window(name: str = "week", used: float | None = 42.0, reset: datetime | None = WEEK_END) -> UsageWindow:
    out: UsageWindow = {
        "id": name,
        "label": name,
        "state": "ok",
        "read_at": clock.iso(NOW),
        "pace": "on_pace",
    }
    if used is not None:
        out["used_pct"] = used
    if reset is not None:
        out["resets_at"] = clock.iso(reset)
    return out


def plan(*windows: UsageWindow, account: str = "acc_default", **over: Any) -> UsagePlan:
    out: dict[str, Any] = {
        "source": f"plan:claude_code:{account}",
        "engine": "claude_code",
        "label": "Claude",
        "state": "ok",
        "watched": True,
        "active": account == "acc_default",
        "windows": list(windows),
        "account_id": account,
    }
    return cast("UsagePlan", out | over)


def codex(*windows: UsageWindow, **over: Any) -> UsagePlan:
    out = plan(*windows, source="plan:codex", engine="codex", label="ChatGPT", active=True, **over)
    out.pop("account_id")
    return out


def key(spent: float, budget: float | None = 20.0, held: float = 0.0, month: str = "2026-12") -> UsageKey:
    out: UsageKey = {
        "provider": "anthropic",
        "month": month,
        "spent_usd": spent,
        "held_usd": held,
        "cost_estimated": True,
        "real": {"state": "no_key", "tried": False},
    }
    if budget is not None:
        out["budget_usd"] = budget
    return out


class Fakes:
    """The plans, the accounts and the money as one object, set by the test."""

    def __init__(self) -> None:
        self.plans: list[UsagePlan] = []
        self.keys: list[UsageKey] = []
        self.accounts: list[UsageAccount] = []
        self.refuses: set[str] = set()
        self.used: list[str] = []
        self.where: Path | None = None

    def view(self, _daemon: Daemon, now: datetime | None = None) -> Any:
        return self.plans

    def plan_for(self, _daemon: Daemon, engine: EngineId, now: datetime | None = None) -> UsagePlan | None:
        return next((p for p in self.plans if p["engine"] == engine and p["active"]), None)

    def rows(self) -> list[UsageAccount]:
        return self.accounts

    def folder(self) -> Path | None:
        return self.where

    def use(self, account_id: str) -> None:
        if account_id in self.refuses:
            raise ApiError("bad_request", "that account is not signed in")
        self.used.append(account_id)
        for a in self.accounts:
            a["active"] = a["id"] == account_id
        for p in self.plans:
            if "account_id" in p:
                p["active"] = p["account_id"] == account_id

    def add(self, account_id: str, label: str, *, active: bool = False, state: str = "signed_in") -> None:
        row = {"id": account_id, "label": label, "active": active, "state": state, "own_folder": True}
        self.accounts.append(cast("UsageAccount", row))


class FakeMoney:
    def __init__(self, fakes: Fakes) -> None:
        self._fakes = fakes

    def view(self, _daemon: Daemon, now: datetime | None = None) -> list[UsageKey]:
        return self._fakes.keys

    def key_for(
        self, _daemon: Daemon, provider: UsageProvider, now: datetime | None = None
    ) -> UsageKey | None:
        return next((k for k in self._fakes.keys if k["provider"] == provider), None)


def wire(daemon: Daemon) -> Fakes:
    """Puts the fakes in the daemon's usage service, under a new Acting over the same store."""
    fakes = Fakes()
    usage: Any = daemon.usage
    usage.plans, usage.accounts, usage.money = fakes, fakes, FakeMoney(fakes)
    usage.acting = again(daemon)
    return fakes


def again(daemon: Daemon) -> Acting:
    """A new Acting over the same rows: what a restart leaves."""
    usage: Any = daemon.usage
    return Acting(daemon.store, usage.params, usage.plans, usage.accounts, usage.money)


@pytest.fixture
def fakes(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> Fakes:
    monkeypatch.setattr(clock, "now", lambda: NOW)
    return wire(daemon)


def held(daemon: Daemon, engine: EngineId = "claude_code", model: str = "claude-fable-5-2") -> Any:
    return daemon.usage.acting.hold(daemon, engine, model, NOW)


# --- the rule ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize("name", ["session", "week"])
def test_a_plan_at_the_share_holds_until_its_reset(daemon: Daemon, fakes: Fakes, name: str) -> None:
    fakes.plans = [plan(window(name, 95.0))]
    assert held(daemon) == {
        "reason": "plan_low",
        "source": "plan:claude_code:acc_default",
        "words": f"Your Claude {name} is 95% used, "
        "so routines that can wait are held until Sunday 16:00 UTC.",
        "until": "2026-12-27T16:00:00Z",
    }
    fakes.plans = [plan(window(name, 94.9))]
    assert held(daemon) is None
    daemon.usage.params.set("hold_at_pct", 60)
    assert held(daemon) is not None


def test_codex_is_held_by_its_own_plan(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window(used=99.0)), codex(window(used=10.0))]
    assert held(daemon, "codex", "gpt-6.2-sol") is None
    fakes.plans = [plan(window(used=10.0)), codex(window(used=99.0))]
    assert held(daemon, "codex", "gpt-6.2-sol")["words"].startswith("Your ChatGPT week is 99% used")


@pytest.mark.parametrize(
    "state", ["stale", "signed_out", "unreadable", "not_installed", "local_only", "off", "unread"]
)
def test_a_plan_not_read_now_never_holds(daemon: Daemon, fakes: Fakes, state: str) -> None:
    fakes.plans = [plan(window(used=100.0), state=state)]
    assert held(daemon) is None


def test_a_window_not_known_now_never_holds(daemon: Daemon, fakes: Fakes) -> None:
    assert held(daemon) is None  # no plan at all
    rolled = window(used=100.0)
    rolled["state"] = "rolled"
    fakes.plans = [plan(rolled, window("session", None))]
    assert held(daemon) is None


def test_one_models_week_holds_that_model_only(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window(), window("week:fable", 97.0))]
    assert held(daemon, model="claude-Fable-5-2")["words"].startswith(
        "Your Claude week for Fable is 97% used"
    )
    assert held(daemon, model="sonnet") is None


def test_until_is_the_latest_reset_and_left_out_when_one_is_not_known(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window("session", 99.0, NOW + timedelta(hours=2)), window(used=96.0))]
    found = held(daemon)
    assert found["until"] == clock.iso(WEEK_END) and "week is 96%" in found["words"]
    fakes.plans = [plan(window("session", 99.0, None), window(used=96.0))]
    found = held(daemon)
    assert "until" not in found and found["words"].endswith("routines that can wait are held.")


def test_a_budget_reached_holds_the_engine_on_that_key(daemon: Daemon, fakes: Fakes) -> None:
    fakes.keys = [key(18.0, held=2.0)]  # what running calls set aside counts too
    found = held(daemon, "claude_api")
    assert (found["reason"], found["source"]) == ("budget_reached", "key:anthropic")
    assert found["until"] == "2027-01-01T00:00:00Z" and "until 1 January 00:00 UTC" in found["words"]
    assert held(daemon, "muse") is None  # another key
    fakes.keys = [key(19.99)]
    assert held(daemon, "claude_api") is None
    fakes.keys = [key(500.0, budget=None)]
    assert held(daemon, "claude_api") is None


def test_what_costs_nothing_watched_is_never_held(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window(used=100.0)), codex(window(used=100.0))]
    fakes.keys = [key(100.0)]
    for engine in ("local", "scripted", "muse_code"):
        assert held(daemon, cast("EngineId", engine)) is None


def test_no_hold_while_another_account_can_take_over(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window(used=96.0)), plan(window(used=5.0), account="acc_b")]
    fakes.add("acc_default", "Work", active=True)
    fakes.add("acc_b", "Home")
    assert "Your Claude week (Work) is 96% used" in held(daemon)["words"]  # auto_switch is off
    daemon.usage.params.set("auto_switch", True)
    assert held(daemon) is None
    # One model's own week brings no switch, so waiting is all there is.
    fakes.plans[0]["windows"] = [window(used=50.0), window("week:fable", 96.0)]
    assert held(daemon) is not None
    fakes.plans[0]["windows"] = [window(used=96.0)]
    fakes.plans[1]["state"] = "stale"
    assert held(daemon) is not None


def test_holding_names_each_hold_of_the_engines_in_use_once(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [codex(window(used=99.0))]
    assert daemon.usage.acting.holding(daemon, NOW) == []  # nothing runs on it
    for name in ("A", "B"):
        daemon.spaces.set_engine(daemon.spaces.create({"name": name})["id"], "codex", f"gpt-{name}")
    [only] = daemon.usage.acting.holding(daemon, NOW)
    assert only["source"] == "plan:codex"
    for space in daemon.spaces.list():
        for phase in ("delivered", "closed"):
            daemon.spaces.set_phase(space["id"], phase)
    assert daemon.usage.acting.holding(daemon, NOW) == []


# --- the engine it is about ------------------------------------------------------------------------------


def test_the_engine_named_is_the_one_that_would_be_built(
    daemon: Daemon, fakes: Fakes, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.engine.cli.which", lambda name: name)
    keys = KeyStore(None)
    space = daemon.spaces.create({"name": "Channel"})["id"]
    daemon.settings.set("engine", "claude_code")
    for own in (None, ("codex", "gpt-x"), ("claude_code", "")):
        if own is not None:
            daemon.spaces.set_engine(space, *own)
        built = for_daemon(daemon, keys, space_id=space)
        assert would_run(daemon, keys, space) == (built.id, built.model)


# --- the routine -------------------------------------------------------------------------------------------


def test_only_the_person_marks_a_routine_and_a_twins_never_waits(daemon: Daemon) -> None:
    space = project(daemon, ["creator", "track"])
    routine = watch_of(daemon, space)
    assert daemon.routines.get(routine)["can_wait"] is False
    assert daemon.routines.change(routine, {"can_wait": True})["can_wait"] is True
    with pytest.raises(ApiError, match="true or false"):
        daemon.routines.change(routine, cast("Any", {"can_wait": 1}))
    assert daemon.routines.change(routine, {"can_wait": False})["can_wait"] is False
    daemon.routines._insert(space, "twin:t1", "twin", 300)
    with pytest.raises(ApiError, match="cannot wait"):
        daemon.routines.change("twin:t1", {"can_wait": True})
    assert daemon.routines.change("twin:t1", {"can_wait": False})["can_wait"] is False


@pytest.fixture
def ran(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    calls: list[str] = []

    def work(ctx: RunContext) -> None:
        calls.append(ctx.routine["id"])

    kind(monkeypatch, work)
    return calls


def low(daemon: Daemon, fakes: Fakes, *, can_wait: bool = True) -> str:
    """A routine of a project that runs on Codex, whose plan is used up."""
    space = project(daemon, ["creator", "track"])
    daemon.spaces.set_engine(space, "codex")
    fakes.plans = [codex(window(used=99.0))]
    routine = watch_of(daemon, space)
    daemon.routines.change(routine, {"can_wait": can_wait})
    return routine


def test_a_held_routine_stays_due_and_runs_on_the_first_tick_with_room(
    daemon: Daemon, fakes: Fakes, ran: list[str]
) -> None:
    routine = low(daemon, fakes)
    ticking = host(daemon)
    [skip] = ticking.tick()
    assert (skip["outcome"], skip.get("reason")) == ("skipped", "plan_low")
    assert skip["note"].startswith("Your ChatGPT week is 99% used") and ran == []
    assert daemon.routines.last_completed(routine) is None and daemon.routines.due(routine)
    assert ticking.tick() == [] and ran == []  # said once, not every tick
    fakes.plans = [codex(window(used=3.0))]
    [run] = ticking.tick()
    assert run["outcome"] == "ran" and ran == [routine]
    assert not daemon.routines.due(routine)


def test_run_now_is_never_held(daemon: Daemon, fakes: Fakes, ran: list[str]) -> None:
    routine = low(daemon, fakes)
    assert host(daemon).run_now(routine)["outcome"] == "ran" and ran == [routine]


def test_a_routine_not_marked_runs_all_the_same(daemon: Daemon, fakes: Fakes, ran: list[str]) -> None:
    routine = low(daemon, fakes, can_wait=False)
    assert [r["outcome"] for r in host(daemon).tick()] == ["ran"] and ran == [routine]


def test_a_routine_runs_when_whether_to_wait_cannot_be_told(
    daemon: Daemon, fakes: Fakes, ran: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    routine = low(daemon, fakes)

    def broken(*_: object) -> Callable[..., Any]:
        raise RuntimeError("no such table")

    monkeypatch.setattr(fakes, "plan_for", broken)
    assert [r["outcome"] for r in host(daemon).tick()] == ["ran"] and ran == [routine]
