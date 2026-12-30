"""scripts/home_around.py: what stands in the bar of a made-up life. Each life shows what it is there to show,
and making it up starts no program and connects to nothing."""

from __future__ import annotations

import importlib.util
import socket
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from athena import clock
from athena.app import Daemon
from athena.contracts import FriendsAnswer, UsageAcross
from athena.server import create_app
from athena.usage import across
from shape_kit import conforms

SCRIPTS = Path(__file__).parent.parent / "scripts"


def _script(name: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / f"{name}.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # its dataclasses look their module up
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def scripts() -> tuple[ModuleType, ModuleType]:
    _script("home_setup")  # `home_around` asks for it by its name
    return _script("home_fixture"), _script("home_around")


@pytest.fixture
def nothing_leaves(monkeypatch: pytest.MonkeyPatch) -> None:
    """Whatever would start a program or connect to anything fails the test there."""

    def no(*args: Any, **_: Any) -> None:
        raise AssertionError(f"reached out: {args[1:]}")

    monkeypatch.setattr(subprocess.Popen, "__init__", no)
    monkeypatch.setattr(socket.socket, "connect", no)
    monkeypatch.setattr(socket.socket, "connect_ex", no)


def _around(
    scripts: tuple[ModuleType, ModuleType], monkeypatch: pytest.MonkeyPatch, folder: Path, life: str
) -> tuple[Daemon, UsageAcross, FriendsAnswer]:
    fixture, around = scripts
    monkeypatch.setattr(fixture, "EXCHANGES", {"month": 60, "years": 300})
    daemon = fixture.open_new(folder)
    around.put(daemon, life, fixture.fill(daemon, life), folder)
    create_app(daemon, "t")  # each part puts what it has to say on the host
    if daemon.peers is not None:
        daemon.peers.presence.probe_all()
    ways, friends = daemon.usage.across.view(daemon), daemon.friends.ask(daemon)
    conforms(ways, UsageAcross)
    conforms(friends, FriendsAnswer)
    daemon.store.close()
    return daemon, ways, friends


@pytest.mark.usefixtures("nothing_leaves")
def test_the_first_evening_has_one_plan_and_nobody(
    scripts: tuple[ModuleType, ModuleType], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, ways, friends = _around(scripts, monkeypatch, tmp_path / "evening", "evening")
    ((way,), silent) = ways["ways"], ways["silent"]
    assert (way["engine"], way["room"], silent) == ("claude_code", "ok", [])
    assert daemon.peers is not None and daemon.peers.registry.rows() == []
    assert friends["items"] == []


def test_another_computer_reads_its_plans_every_quarter_of_an_hour_and_not_at_every_hello(
    scripts: tuple[ModuleType, ModuleType],
) -> None:
    _, around = scripts
    filled = datetime(2026, 12, 28, 9, tzinfo=UTC)
    laptop = around.month(filled).computers[0]

    def said(minutes: float) -> Any:
        return laptop.ways(filled + timedelta(minutes=minutes))

    assert said(0) == said(0.5) == said(14.9) != said(15) == said(29)


@pytest.mark.usefixtures("nothing_leaves")
def test_a_month_has_a_laptop_and_friends_some_of_them_there(
    scripts: tuple[ModuleType, ModuleType], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, ways, friends = _around(scripts, monkeypatch, tmp_path / "month", "month")
    seen = {w["id"]: (w["room"], [(o["name"], o["in_use"]) for o in w["on"]]) for w in ways["ways"]}
    assert seen == {
        "plan:claude_code:acc_default": ("ok", [("Desk", True), ("Laptop", False)]),
        "key:anthropic": ("ok", [("Desk", False)]),
        "plan:codex": ("low", [("Desk", False), ("Laptop", True)]),
    }
    assert {i["name"]: i["state"] for i in friends["items"]} == {
        "Jana": "online",
        "Klára": "online",
        "Petr": "online",
        "Martin": "by_file",
        "Tomáš": "away",
    }


@pytest.mark.usefixtures("nothing_leaves")
def test_the_years_have_every_way_and_every_state(
    scripts: tuple[ModuleType, ModuleType], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, ways, friends = _around(scripts, monkeypatch, tmp_path / "years", "years")
    assert {(w["kind"], w.get("provider")) for w in ways["ways"]} == {
        *(("plan", p) for p in ("anthropic", "openai", "meta")),
        *(("key", p) for p in ("anthropic", "openai", "meta")),
        ("local", None),
    }
    assert {w["room"] for w in ways["ways"]} == {"ok", "low", "out", "unknown"}
    assert [w["on"][0]["name"] for w in ways["ways"] if w.get("holds")] == ["Desk"]
    assert [(s["name"], s["online"]) for s in ways["silent"]] == [("Attic PC", False)]
    assert daemon.peers is not None and {r.kind for r in daemon.peers.registry.rows()} == {"pc", "phone"}
    assert (friends["online"], len(friends["items"])) == (7, 23)


@pytest.mark.usefixtures("nothing_leaves")
@pytest.mark.parametrize("life", ["month", "years"])
@pytest.mark.parametrize("when", ["2026-12-28T17:00:00+00:00", "2027-01-01T00:20:00+00:00"])
def test_the_calls_come_to_what_the_keys_have_spent(
    scripts: tuple[ModuleType, ModuleType],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    life: str,
    when: str,
) -> None:
    """Whatever day of the month it is, on its first morning too."""
    fixture, around = scripts
    monkeypatch.setattr(fixture, "EXCHANGES", {"month": 60, "years": 300})
    now = datetime.fromisoformat(when)
    monkeypatch.setattr(clock, "now", lambda: now)
    daemon = fixture.open_new(tmp_path / life)
    fixture.fill(daemon, life, now)
    said = {k["provider"]: k["spent_usd"] for k in around.LIVES[life](now).keys}
    kept = {k["provider"]: k["spent_usd"] for k in daemon.usage.money.view(daemon, now) if k["spent_usd"]}
    assert kept == pytest.approx(said, abs=0.004)
    page = daemon.ledger.page(500, months=24)
    this, *before = page["months"]
    assert this["month"] == when[:7] and this["cost_usd"] == pytest.approx(sum(said.values()), abs=0.004)
    assert this["unpriced"] == 0 and len(before) == {"month": 1, "years": 23}[life]
    stamps = [r["ts"] for r in page["rows"]]  # the newest first, as the page lists them
    assert stamps == sorted(stamps, reverse=True) and stamps[0] <= clock.iso(now)
    daemon.store.close()


@pytest.mark.usefixtures("nothing_leaves")
@pytest.mark.parametrize("life", ["month", "years"])
def test_every_plan_was_read_since_long_ago_and_last_as_it_stands(
    scripts: tuple[ModuleType, ModuleType], tmp_path: Path, monkeypatch: pytest.MonkeyPatch, life: str
) -> None:
    fixture, around = scripts
    monkeypatch.setattr(fixture, "EXCHANGES", {"month": 60, "years": 300})
    now = datetime(2026, 12, 28, 17, tzinfo=UTC)
    monkeypatch.setattr(clock, "now", lambda: now)
    daemon = fixture.open_new(tmp_path / life)
    around.put(daemon, life, fixture.fill(daemon, life, now), tmp_path / life)
    began = daemon.store.query("SELECT MIN(created) AS at FROM spaces")[0]["at"]
    since = max(datetime.fromisoformat(began), now - timedelta(days=90))
    plans = [
        w
        for w in daemon.usage.across.view(daemon, now)["ways"]
        if w["kind"] == "plan" and "peer_id" not in w["on"][0] and w["engine"] != "muse_code"
    ]
    assert len(plans) == {"month": 2, "years": 3}[life]
    for plan in plans:
        for window in plan["windows"]:
            read = daemon.usage.plans.history(plan["id"], window["id"], 90, now)["readings"]
            last = read[-1]
            assert (last["used_pct"], last["resets_at"]) == (window["used_pct"], window["resets_at"])
            assert last["at"] == window["read_at"] == clock.iso(now)
            assert datetime.fromisoformat(read[0]["at"]) - since < timedelta(days=2)
            assert len(read) < 1000  # bounded, whatever the ledger holds
    # which account a call ran on is said of the newest only, as in a folder from before that was kept
    calls = daemon.store.query("SELECT ts, account FROM ledger WHERE engine = 'claude_code' ORDER BY ts")
    said = [r["account"] for r in calls]
    ids = [row["id"] for row in daemon.usage.accounts.rows()]
    assert said[0] is None and said == sorted(said, key=lambda a: -1 if a is None else ids.index(a))
    assert {a for a in said if a} <= set(ids) and said[-1] == ids[-1]
    daemon.store.close()


@pytest.mark.usefixtures("nothing_leaves")
def test_a_week_with_few_calls_is_a_quiet_one_of_the_plan(
    scripts: tuple[ModuleType, ModuleType], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fixture, around = scripts
    monkeypatch.setattr(fixture, "EXCHANGES", {"years": 300})
    now = datetime(2026, 12, 28, 17, tzinfo=UTC)
    monkeypatch.setattr(clock, "now", lambda: now)
    daemon = fixture.open_new(tmp_path / "years")
    around.put(daemon, "years", fixture.fill(daemon, "years", now), tmp_path / "years")
    ends: dict[str, float] = {}
    for r in daemon.usage.plans.history("plan:codex", "week", 90, now)["readings"]:
        ends[r["resets_at"]] = r["used_pct"]
    *weeks, _ = list(ends.items())[1:]  # the first began before the readings, and the last is not over
    calls = [
        daemon.store.query(
            "SELECT COUNT(*) AS n FROM ledger WHERE engine = 'codex' AND ts >= ? AND ts < ?",
            (clock.iso(datetime.fromisoformat(end) - timedelta(days=7)), end),
        )[0]["n"]
        for end, _ in weeks
    ]
    assert len(weeks) >= 11
    quiet, busy = calls.index(min(calls)), calls.index(max(calls))
    assert weeks[quiet][1] < weeks[busy][1]
    daemon.store.close()


@pytest.mark.usefixtures("nothing_leaves")
def test_the_sample_has_as_many_accounts_as_the_window_must_hold(
    scripts: tuple[ModuleType, ModuleType], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, around = scripts
    filled = clock.now().replace(microsecond=0)
    ways: tuple[across.Told, ...] = ()
    for computer in around.sample(filled).computers:
        said = computer.ways(filled) if computer.ways else []
        kept = across.clean(said)
        assert kept is not None and len(kept) == len(said), "each is told as another computer tells it"
        ways += kept
    engines = [w.engine for w in ways]
    claude = {w.who for w in ways if w.engine == "claude_code"}
    # this computer's own Claude plan is the laptop's too, and its own key comes on top
    assert (len(claude), engines.count("claude_api") + 1) == (5, 5)
    assert {"muse_code", "codex", "openai_api"} <= set(engines)
