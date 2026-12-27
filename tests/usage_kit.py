"""Plans and keys with a limit, read by fake readers at a fixed time; and a stand-in for the two programs
that answers with the real captures."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast

import pytest

from athena import clock
from athena.app import Daemon
from athena.contracts import EngineId, UsageAccount, UsageKey, UsagePlan, UsageProvider, UsageWindow
from athena.engine.cli import CliCall, CliResult
from athena.errors import ApiError
from athena.usage.acting import Acting

FIXTURES = Path(__file__).parent / "fixtures"
CLAUDE: dict[str, Any] = json.loads((FIXTURES / "usage_claude.json").read_text(encoding="utf-8"))
SIGNED_OUT: dict[str, Any] = json.loads(
    (FIXTURES / "usage_claude_signed_out.json").read_text(encoding="utf-8")
)
CODEX_SAID: dict[str, Any] = json.loads((FIXTURES / "usage_codex.json").read_text(encoding="utf-8"))
STATUS = {"loggedIn": True, "authMethod": "claude.ai", "email": "someone@example.com", "planTier": "max_20x"}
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


class Said:
    """What each program answers now, and every call made. An EngineError is raised, not answered."""

    def __init__(self) -> None:
        self.claude: dict[str, Any] | Exception = CLAUDE
        self.codex: dict[str, Any] | Exception = CODEX_SAID
        self.status: dict[str, Any] | Exception = STATUS
        self.calls: list[CliCall] = []

    def __call__(self, call: CliCall) -> CliResult:
        self.calls.append(call)
        kind = self.kind(call)
        answer = {"codex": self.codex, "status": self.status, "claude": self.claude}[kind]
        if isinstance(answer, Exception):
            raise answer
        return CliResult([json.dumps(answer)], "", 0)

    @staticmethod
    def kind(call: CliCall) -> str:
        if call.argv[1] == "app-server":
            return "codex"
        return "status" if call.argv[1] == "auth" else "claude"

    def took(self) -> list[str]:
        """The kinds of call made since this was last asked."""
        kinds, self.calls = [self.kind(c) for c in self.calls], []
        return kinds

    def week(self, used: int, resets: str = "Dec 27, 4pm (UTC)") -> None:
        self.claude = CLAUDE | {"result": f"Current week (all models): {used}% used · resets {resets}"}


@pytest.fixture
def said(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> Iterator[Said]:
    """Both programs on the computer, both plans watched."""
    monkeypatch.setattr("athena.engine.cli.which", lambda name: name)
    fake = Said()
    daemon.usage.accounts.programs.run = fake
    for engine in ("claude_code", "codex"):
        daemon.usage.params.set(f"watch.{engine}", "on")
    yield fake
