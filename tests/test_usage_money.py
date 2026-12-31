"""What each provider's key cost, against its budget, and the provider's own figures beside it (ADR 0071)."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.seal import MemorySeal, SealUnavailable
from athena.contracts import EngineId, UsageKey, UsageProvider
from athena.errors import ApiError
from athena.server import create_app
from athena.spend import METERED
from athena.store import ERASED_SPACE
from athena.usage import money as money_mod
from athena.usage.money import DRAWN, PROVIDER_OF, Money, forecast

NOW = datetime(2026, 12, 21, 15, 30, tzinfo=UTC)
ADMIN = "sk-ant-admin01-very-secret-0001"
OPENAI = "sk-admin-very-secret-0002"


class Provider:
    """Both providers at once: the answer each gives next, and every request made."""

    def __init__(self) -> None:
        self.asked: list[httpx.Request] = []
        self.answers: dict[str, list[Any]] = {}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(request)
        queue = self.answers[request.url.host]
        found = queue.pop(0) if len(queue) > 1 else queue[0]
        if callable(found):
            found = found()
        return found if isinstance(found, httpx.Response) else httpx.Response(200, json=found)

    def anthropic(self, *answers: Any) -> None:
        self.answers["api.anthropic.com"] = list(answers)

    def openai(self, *answers: Any) -> None:
        self.answers["api.openai.com"] = list(answers)


def cents(*rows: tuple[str, str], more: str | None = None, at: str | None = "2026-12-21T12:00:00Z") -> Any:
    data = [
        {"starting_at": f"{day}T00:00:00Z", "group": {}, "cost": {"amount": amount, "currency": "USD"}}
        for day, amount in rows
    ]
    return {"data": data, "has_more": more is not None, "next_page": more, "data_refreshed_at": at}


def dollars(*rows: tuple[str, float]) -> Any:
    data = [
        {
            "start_time": int(datetime.fromisoformat(f"{day}T00:00:00+00:00").timestamp()),
            "results": [{"amount": {"value": usd, "currency": "usd"}}],
        }
        for day, usd in rows
    ]
    return {"object": "page", "data": data, "has_more": False, "next_page": None}


@pytest.fixture
def provider() -> Provider:
    return Provider()


@pytest.fixture
def money(daemon: Daemon, provider: Provider) -> Money:
    """The daemon's own `Money`, over a mock transport."""
    daemon.usage.money = Money(
        daemon.store, daemon.usage.params, None, transport=httpx.MockTransport(provider)
    )
    return daemon.usage.money


def call(daemon: Daemon, engine: EngineId, usd: float | None, at: str, space: str = "") -> None:
    daemon.ledger.record(
        surface="turn", space_id=space, engine=engine, model="m", latency_ms=1, ok=True, cost_usd=usd, at=at
    )


def hold(daemon: Daemon, engine: EngineId, usd: float, name: str = "hold_1") -> None:
    daemon.store.run(
        "INSERT INTO spend_holds(id, space_id, usd, surface, engine, model, created) VALUES (?,?,?,?,?,?,?)",
        (name, "", usd, "turn", engine, "m", "2026-12-21T15:00:00Z"),
    )


def key(money: Money, daemon: Daemon, provider: UsageProvider, now: datetime = NOW) -> UsageKey:
    found = money.key_for(daemon, provider, now)
    assert found is not None
    return found


# --- Athena's own calls -------------------------------------------------------------------------------


def test_every_metered_engine_has_a_provider() -> None:
    assert set(PROVIDER_OF) | DRAWN == METERED and not set(PROVIDER_OF) & DRAWN


def test_nothing_known_is_no_entry(daemon: Daemon, money: Money) -> None:
    assert money.view(daemon, NOW) == [] and money.key_for(daemon, "meta", NOW) is None


def test_the_month_across_every_project_and_only_the_metered_engines(daemon: Daemon, money: Money) -> None:
    for space, usd in (("", 1.0), ("sp_a", 2.0), ("sp_b", 4.0), (ERASED_SPACE, 8.0)):
        call(daemon, "muse", usd, "2026-12-05T10:00:00Z", space)
    call(daemon, "claude_api", 0.5, "2026-12-05T10:00:00Z", "sp_a")
    call(daemon, "claude_code", 100.0, "2026-12-05T10:00:00Z", "sp_a")  # on the plan: not money a call
    call(daemon, "muse", None, "2026-12-05T10:00:00Z")
    hold(daemon, "claude_api", 0.25)
    hold(daemon, "claude_code", 9.0, "hold_2")
    view = money.view(daemon, NOW)
    assert [(k["provider"], k["spent_usd"], k["held_usd"]) for k in view] == [
        ("meta", 15.0, 0.0),
        ("anthropic", 0.5, 0.25),
    ]
    assert all(k["month"] == "2026-12" and k["cost_estimated"] is True for k in view)
    assert all("budget_usd" not in k and "used_pct" not in k for k in view)


def test_a_rehearsals_calls_count(daemon: Daemon, money: Money) -> None:
    daemon.ledger.record(
        surface="rehearsal",
        space_id="sp_a",
        engine="muse",
        model="m",
        latency_ms=1,
        ok=True,
        cost_usd=3.0,
        at="2026-12-05T10:00:00Z",
    )
    assert key(money, daemon, "meta")["spent_usd"] == 3.0


def test_the_months_edges_are_utc(daemon: Daemon, money: Money) -> None:
    for at, usd in (
        ("2026-11-30T23:59:59Z", 1.0),
        ("2026-12-01T00:00:00Z", 2.0),
        ("2026-12-31T23:59:59Z", 4.0),
        ("2027-01-01T00:00:00Z", 8.0),
    ):
        call(daemon, "muse", usd, at)
    assert key(money, daemon, "meta")["spent_usd"] == 6.0
    prague = datetime.fromisoformat("2027-01-01T00:30:00+01:00")  # still December in UTC
    assert key(money, daemon, "meta", prague)["month"] == "2026-12"
    january = key(money, daemon, "meta", datetime(2027, 1, 1, tzinfo=UTC))
    assert (january["month"], january["spent_usd"]) == ("2027-01", 8.0)


def test_the_month_is_read_through_the_index(daemon: Daemon) -> None:
    sql = money_mod._SPENT.format("?")
    plan = daemon.store.query(f"EXPLAIN QUERY PLAN {sql}", ("2026-12-01", "2027-01-01", "muse"))
    lines = [str(r["detail"]) for r in plan]
    assert any("SEARCH l USING INDEX ledger_space (space_id=? AND ts>? AND ts<?)" in x for x in lines), lines
    assert not any(x.startswith(("SCAN l", "SCAN ledger")) for x in lines), lines


def test_the_budget_counts_what_is_held(daemon: Daemon, money: Money) -> None:
    daemon.usage.params.set("budget_usd.anthropic", 20)
    empty = key(money, daemon, "anthropic")
    assert (empty["budget_usd"], empty["used_pct"], empty["spent_usd"]) == (20.0, 0.0, 0.0)
    call(daemon, "claude_api", 15.0, "2026-12-05T10:00:00Z")
    hold(daemon, "claude_api", 1.0)
    assert key(money, daemon, "anthropic")["used_pct"] == 80.0
    call(daemon, "claude_api", 9.0, "2026-12-06T10:00:00Z")
    assert key(money, daemon, "anthropic")["used_pct"] == 125.0


EARLY = timedelta(days=3)


def test_the_forecast() -> None:
    start = datetime(2026, 11, 1, tzinfo=UTC)  # thirty days
    assert forecast(10.0, start + timedelta(days=15), EARLY) == pytest.approx(20.0)
    assert forecast(10.0, start + EARLY - timedelta(seconds=1), EARLY) is None
    assert forecast(10.0, start + EARLY, EARLY) == pytest.approx(100.0)
    assert forecast(0.0, start + timedelta(days=15), EARLY) is None


def test_the_forecast_leaves_out_what_is_held(daemon: Daemon, money: Money) -> None:
    hold(daemon, "muse", 5.0)
    held = key(money, daemon, "meta")
    assert held["held_usd"] == 5.0 and "forecast_usd" not in held
    call(daemon, "muse", 10.0, "2026-12-05T10:00:00Z")
    gone = (NOW - datetime(2026, 12, 1, tzinfo=UTC)) / timedelta(days=31)
    assert key(money, daemon, "meta")["forecast_usd"] == pytest.approx(10.0 / gone)


def test_a_provider_shows_for_a_key_a_budget_or_an_admin_key(
    daemon: Daemon, money: Money, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("META_API_KEY", "sk-meta")
    daemon.usage.params.set("budget_usd.openai", 5)
    money.set_admin_key("anthropic", ADMIN)
    assert [k["provider"] for k in money.view(daemon, NOW)] == ["meta", "anthropic", "openai"]


# --- the provider's own figures -----------------------------------------------------------------------


def test_before_any_read(daemon: Daemon, money: Money) -> None:
    for p in ("meta", "anthropic", "openai"):
        daemon.usage.params.set(f"budget_usd.{p}", 5)
    money.set_admin_key("anthropic", ADMIN)
    real = {k["provider"]: k["real"] for k in money.view(daemon, NOW)}
    assert {p: (r["state"], r["tried"]) for p, r in real.items()} == {
        "meta": ("no_key", False),
        "anthropic": ("unread", False),
        "openai": ("no_key", False),
    }
    assert all("usd" not in r and "refreshed" not in r and r["reason"] for r in real.values())


def test_a_read_from_both(daemon: Daemon, money: Money, provider: Provider) -> None:
    provider.anthropic(cents(("2026-12-02", "41280.000000"), ("2026-12-01", "10.000000")))
    provider.openai(dollars(("2026-12-01", 412.80), ("2026-12-02", 0.10)))
    money.set_admin_key("anthropic", ADMIN)
    money.set_admin_key("openai", OPENAI)
    assert money.poll(daemon, now=NOW) is True
    assert key(money, daemon, "anthropic")["real"] == {
        "state": "ok",
        "tried": True,
        "usd": 412.9,
        "refreshed": "2026-12-21T12:00:00Z",
    }
    assert key(money, daemon, "openai")["real"] == {
        "state": "ok",
        "tried": True,
        "usd": 412.9,
        "refreshed": "2026-12-21T15:30:00Z",
    }
    assert key(money, daemon, "openai")["spent_usd"] == 0.0  # never added to Athena's own


def test_nothing_spent_is_zero_and_not_known_is_left_out(
    daemon: Daemon, money: Money, provider: Provider
) -> None:
    money.set_admin_key("anthropic", ADMIN)
    provider.anthropic({"data": "?"})
    assert money.poll(daemon, now=NOW)
    bad = key(money, daemon, "anthropic")["real"]
    assert bad["state"] == "unreadable" and bad["tried"] is False and "usd" not in bad
    provider.anthropic(cents(at=None))
    money.poll(daemon, force=True, now=NOW)
    none_yet = key(money, daemon, "anthropic")["real"]
    assert none_yet["state"] == "unread" and "usd" not in none_yet and none_yet["tried"] is False
    provider.anthropic(cents())
    assert money.poll(daemon, force=True, now=NOW)
    good = key(money, daemon, "anthropic")["real"]
    assert (good["state"], good["usd"], good["tried"]) == ("ok", 0.0, True) and "reason" not in good


@pytest.mark.parametrize(
    ("second", "state"),
    [
        ([cents(("2026-12-03", "9900.0"), more="c2"), httpx.Response(500)], "unreachable"),
        ([cents(("2026-12-03", "9900.0"), more="c2"), {"data": []}], "unreadable"),
        ([httpx.Response(401)], "refused"),
        ([cents(("2026-12-03", "-1.0"))], "unreadable"),
    ],
)
def test_a_failed_read_leaves_the_last_good_figures(
    daemon: Daemon, money: Money, provider: Provider, second: list[Any], state: str
) -> None:
    money.set_admin_key("anthropic", ADMIN)
    provider.anthropic(cents(("2026-12-02", "500.0")))
    money.poll(daemon, now=NOW)
    provider.anthropic(*second)
    assert money.poll(daemon, now=NOW + timedelta(minutes=60)) is True
    real = key(money, daemon, "anthropic")["real"]
    assert real["state"] == state and real["reason"]
    assert (real["usd"], real["refreshed"], real["tried"]) == (5.0, "2026-12-21T12:00:00Z", True)
    row = daemon.store.query("SELECT * FROM usage_sources WHERE id = 'cost:anthropic'")[0]
    assert row["last_ok"] == "2026-12-21T15:30:00Z" and row["checked"] == "2026-12-21T16:30:00Z"


def test_a_two_page_read_keeps_both(daemon: Daemon, money: Money, provider: Provider) -> None:
    money.set_admin_key("anthropic", ADMIN)
    provider.anthropic(cents(("2026-12-02", "500.0"), more="c2"), cents(("2026-12-01", "250.0")))
    money.poll(daemon, now=NOW)
    assert key(money, daemon, "anthropic")["real"]["usd"] == 7.5


def test_a_read_replaces_its_own_month_only(daemon: Daemon, money: Money, provider: Provider) -> None:
    money.set_admin_key("anthropic", ADMIN)
    money.set_admin_key("openai", OPENAI)
    provider.openai(dollars(("2026-12-02", 1)))
    provider.anthropic(cents(("2026-12-02", "500.0"), ("2026-12-03", "500.0")))
    money.poll(daemon, now=NOW)
    provider.anthropic(cents(("2026-12-02", "700.0")))  # revised down: the third is gone
    money.poll(daemon, force=True, now=NOW)
    assert key(money, daemon, "anthropic")["real"]["usd"] == 7.0
    january = datetime(2027, 1, 2, tzinfo=UTC)
    before = key(money, daemon, "anthropic", january)["real"]
    assert before["state"] == "unread" and "usd" not in before and before["tried"] is True
    provider.anthropic(cents(("2027-01-01", "100.0")))
    provider.openai(dollars())
    money.poll(daemon, now=january)
    assert key(money, daemon, "anthropic", january)["real"]["usd"] == 1.0
    kept = daemon.store.query("SELECT provider, day, usd FROM usage_costs ORDER BY provider, day")
    assert [tuple(r) for r in kept] == [
        ("anthropic", "2026-12-02", 7.0),
        ("anthropic", "2027-01-01", 1.0),
        ("openai", "2026-12-02", 1.0),
    ]


def test_due_once_an_hour_or_when_asked(daemon: Daemon, money: Money, provider: Provider) -> None:
    money.set_admin_key("openai", OPENAI)
    provider.openai(dollars(("2026-12-02", 1)))
    assert money.poll(daemon, now=NOW) is True
    assert money.poll(daemon, now=NOW + timedelta(minutes=60) - timedelta(seconds=1)) is False
    assert len(provider.asked) == 1
    assert money.poll(daemon, now=NOW + timedelta(minutes=60)) is False  # read again, and nothing changed
    assert len(provider.asked) == 2
    money.poll(daemon, force=True, now=NOW + timedelta(minutes=60))
    assert len(provider.asked) == 3
    money.poll(daemon, now=NOW - timedelta(days=1))  # the clock was set back
    assert len(provider.asked) == 4


def test_a_provider_that_asks_to_wait_is_left_alone(daemon: Daemon, money: Money, provider: Provider) -> None:
    money.set_admin_key("openai", OPENAI)
    provider.openai(httpx.Response(429, headers={"retry-after": "7200"}))
    money.poll(daemon, now=NOW)
    money.poll(daemon, force=True, now=NOW + timedelta(seconds=7199))
    assert len(provider.asked) == 1
    provider.openai(dollars())
    money.poll(daemon, now=NOW + timedelta(seconds=7200))
    assert len(provider.asked) == 2 and key(money, daemon, "openai")["real"]["state"] == "ok"
    money.poll(daemon, force=True, now=NOW + timedelta(seconds=7201))
    assert len(provider.asked) == 3


def test_one_provider_failing_does_not_stop_the_other(
    daemon: Daemon, money: Money, provider: Provider
) -> None:
    money.set_admin_key("anthropic", ADMIN)
    money.set_admin_key("openai", OPENAI)

    def down() -> httpx.Response:
        raise httpx.ConnectError("no route")

    provider.anthropic(down)
    provider.openai(dollars(("2026-12-02", 1)))
    assert money.poll(daemon, now=NOW) is True
    assert key(money, daemon, "anthropic")["real"]["state"] == "unreachable"
    assert key(money, daemon, "openai")["real"]["usd"] == 1.0


def test_nothing_is_asked_without_an_admin_key(daemon: Daemon, money: Money, provider: Provider) -> None:
    assert money.poll(daemon, force=True, now=NOW) is False
    assert provider.asked == [] and daemon.store.query("SELECT * FROM usage_sources") == []


def test_nothing_is_asked_under_local_only(daemon: Daemon, money: Money, provider: Provider) -> None:
    money.set_admin_key("openai", OPENAI)
    provider.openai(dollars(("2026-12-02", 1)))
    money.poll(daemon, now=NOW)
    daemon.settings.set_local_only(True)
    assert (
        money.poll(daemon, force=True, now=NOW + timedelta(minutes=60)) is False and len(provider.asked) == 1
    )
    real = key(money, daemon, "openai")["real"]
    assert (real["state"], real["usd"]) == ("local_only", 1.0) and "Local-only" in real["reason"]


def test_local_only_switched_on_between_two_reads_stops_the_second(
    daemon: Daemon, money: Money, provider: Provider
) -> None:
    money.set_admin_key("anthropic", ADMIN)
    money.set_admin_key("openai", OPENAI)

    def switch() -> Any:
        daemon.settings.set_local_only(True)
        return cents()

    provider.anthropic(switch)
    money.poll(daemon, now=NOW)
    assert [r.url.host for r in provider.asked] == ["api.anthropic.com"]


def test_a_locked_seal_is_locked(daemon: Daemon, provider: Provider) -> None:
    class Locked(MemorySeal):
        def unseal(self, name: str) -> str | None:
            raise SealUnavailable("the keystore is locked")

    money = Money(
        daemon.store, daemon.usage.params, None, transport=httpx.MockTransport(provider), seal=Locked()
    )
    assert money.poll(daemon, force=True, now=NOW) is False and provider.asked == []
    real = key(money, daemon, "anthropic")["real"]
    assert real["state"] == "locked" and "the keystore is locked" in real["reason"]


def test_a_key_changed_or_cleared_takes_its_figures_with_it(
    daemon: Daemon, money: Money, provider: Provider
) -> None:
    money.set_admin_key("anthropic", ADMIN)
    money.set_admin_key("openai", OPENAI)
    provider.anthropic(cents(("2026-12-02", "500.0")))
    provider.openai(dollars(("2026-12-02", 1)))
    money.poll(daemon, now=NOW)
    money.set_admin_key("anthropic", ADMIN + "-other")
    real = key(money, daemon, "anthropic")["real"]
    assert real["state"] == "unread" and "usd" not in real and real["tried"] is False
    money.poll(daemon, now=NOW)  # due at once
    money.clear_admin_key("anthropic")
    assert money.key_for(daemon, "anthropic", NOW) is None
    assert [r["provider"] for r in daemon.store.query("SELECT provider FROM usage_costs")] == ["openai"]
    assert [r["id"] for r in daemon.store.query("SELECT id FROM usage_sources")] == ["cost:openai"]


@pytest.mark.parametrize("answer", [cents(("2026-12-02", "500.0")), httpx.Response(401)])
def test_a_key_cleared_while_it_is_read_leaves_nothing(
    daemon: Daemon, money: Money, provider: Provider, answer: Any
) -> None:
    money.set_admin_key("anthropic", ADMIN)

    def cleared() -> Any:
        money.clear_admin_key("anthropic")
        return answer

    provider.anthropic(cleared)
    money.poll(daemon, now=NOW)
    assert len(provider.asked) == 1
    assert daemon.store.query("SELECT * FROM usage_costs") == []
    assert daemon.store.query("SELECT * FROM usage_sources") == []


def test_a_key_the_environment_no_longer_gives_takes_its_figure_out_of_sight(
    daemon: Daemon, money: Money, provider: Provider, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon.usage.params.set("budget_usd.openai", 5)
    monkeypatch.setenv("OPENAI_ADMIN_KEY", OPENAI)
    provider.openai(dollars(("2026-12-02", 1)))
    money.poll(daemon, now=NOW)
    assert key(money, daemon, "openai")["real"]["usd"] == 1.0
    monkeypatch.delenv("OPENAI_ADMIN_KEY")
    gone = key(money, daemon, "openai")["real"]
    assert gone["state"] == "no_key" and "usd" not in gone


@pytest.mark.parametrize("bad", ["sk-ant-api03-ordinary", "sk-ant-admin01-\u00e9", "sk-ant-admin01-a\nb"])
def test_an_environment_key_that_cannot_be_one_is_never_sent(
    daemon: Daemon, money: Money, provider: Provider, monkeypatch: pytest.MonkeyPatch, bad: str
) -> None:
    monkeypatch.setenv("ANTHROPIC_ADMIN_KEY", bad)
    money.poll(daemon, now=NOW)
    real = key(money, daemon, "anthropic")["real"]
    assert provider.asked == [] and real["state"] == "refused"
    assert "ANTHROPIC_ADMIN_KEY" in real["reason"] and bad not in real["reason"]


def test_the_key_is_seen_nowhere(
    tmp_path: Path, provider: Provider, caplog: pytest.LogCaptureFixture
) -> None:
    """Through the routes, sealed in a real folder: no view, log, repr, refusal, row or file has it."""
    caplog.set_level(logging.DEBUG)
    daemon = Daemon.open(tmp_path)
    try:
        money = Money(daemon.store, daemon.usage.params, tmp_path, transport=httpx.MockTransport(provider))
        daemon.usage.money = money
        client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
        seen: list[str] = []
        seen.append(client.post("/usage/admin-keys/anthropic", json={"key": ADMIN}).text)

        def broken() -> httpx.Response:
            raise httpx.LocalProtocolError(f"Illegal header value {ADMIN!r}")

        echo = {"error": {"message": f"invalid x-api-key {ADMIN}"}}
        for answer in (cents(("2026-12-02", "5.0")), httpx.Response(401, json=echo), echo, broken):
            provider.anthropic(answer)
            money.poll(daemon, force=True, now=NOW)
            seen.append(client.get("/usage").text)
        assert len(provider.asked) == 4 and all(r.headers["x-api-key"] == ADMIN for r in provider.asked)
        seen += [repr(money), repr(money._admin), caplog.text]
        with pytest.raises(ApiError) as e:
            money.set_admin_key("anthropic", ADMIN + " x")
        seen += [str(e.value), repr(e.value)]
        for table in ("usage_sources", "usage_costs", "settings"):
            seen.append(json.dumps([dict(r) for r in daemon.store.query(f"SELECT * FROM {table}")]))
        assert '"real"' in seen[0] and "very-secret" not in "\n".join(seen)
        client.delete("/usage/admin-keys/anthropic")
        assert daemon.store.query("SELECT * FROM usage_sources") == []
    finally:
        daemon.store.close()
    assert not any(b"very-secret" in f.read_bytes() for f in tmp_path.rglob("*") if f.is_file())


def test_a_call_at_an_unknown_price_is_counted_and_not_hidden(daemon: Daemon, money: Money) -> None:
    call(daemon, "claude_api", None, "2026-12-05T10:00:00Z")
    call(daemon, "claude_api", 2.0, "2026-12-05T10:00:00Z")
    found = key(money, daemon, "anthropic")
    assert found["spent_usd"] == 2.0 and found["unpriced_calls"] == 1
    call(daemon, "muse", 1.0, "2026-12-05T10:00:00Z")
    assert "unpriced_calls" not in key(money, daemon, "meta")


def test_how_often_and_how_early_are_settings(daemon: Daemon, money: Money, provider: Provider) -> None:
    daemon.usage.params.set("cost_min", 120)
    money.set_admin_key("openai", OPENAI)
    provider.openai(dollars(("2026-12-02", 1.0)))
    assert money.poll(daemon, now=NOW) is True
    money.poll(daemon, now=NOW + timedelta(minutes=119))
    assert len(provider.asked) == 1
    money.poll(daemon, now=NOW + timedelta(minutes=120))
    assert len(provider.asked) == 2
    call(daemon, "muse", 1.0, "2026-12-01T10:00:00Z")
    early = datetime(2026, 12, 5, tzinfo=UTC)
    assert "forecast_usd" in key(money, daemon, "meta", early)
    daemon.usage.params.set("forecast_after_days", 10)
    assert "forecast_usd" not in key(money, daemon, "meta", early)
