"""OpenAI's engines (ADR 0083): both are built now, Codex on the plan (ADR 0067) and OpenAI's API on the
key (ADR 0095), so nothing is planned today; an engine a version names before its adapter exists is
offered with the reason and nothing chooses, pins or builds it (a test names one here); an OpenAI key is
kept like the others; a plan engine not installed says its sign-in cannot be read; and the ledger totals
calendar months when asked."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import EngineId
from athena.engine import NOT_INSTALLED, PLANNED, EngineError, build_engine, status
from athena.engine.manifest import manifest
from athena.keys import KeyStore, MemorySeal

pytestmark = pytest.mark.usefixtures("no_env_engine")


@pytest.fixture
def no_env_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("ATHENA_ENGINE", "META_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.delenv(name, raising=False)


#: What a planned engine says, for the tests that name one.
NOT_YET = "Not built yet: the engines track builds this engine."


@pytest.fixture
def planned(monkeypatch: pytest.MonkeyPatch) -> EngineId:
    """Codex as a version before its adapter would offer it."""
    monkeypatch.setitem(PLANNED, "codex", NOT_YET)
    return "codex"


def options(client: TestClient) -> dict[str, dict[str, Any]]:
    return {o["id"]: o for o in client.get("/settings").json()["engines"]}


def test_settings_offers_both_openai_engines_as_built(client: TestClient) -> None:
    offered = options(client)
    assert PLANNED == {}  # Codex (ADR 0067) and OpenAI's API (ADR 0095) are built
    assert (offered["openai_api"]["billing"], offered["openai_api"]["hosts"]) == (
        "own_key",
        ["api.openai.com"],
    )
    assert offered["openai_api"]["readiness"] == "no_key"
    assert (offered["codex"]["billing"], offered["codex"]["auth"]) == ("plan", "cli_sign_in")
    assert offered["codex"]["capabilities"]  # an adapter, with what it declares
    assert offered["codex"]["readiness"] == "not_installed"  # no `codex` on this test's PATH
    assert offered["codex"]["reason"] == NOT_INSTALLED["codex"]


def test_a_planned_engine_is_offered_with_the_reason(client: TestClient, planned: EngineId) -> None:
    offered = options(client)[planned]
    assert (offered["readiness"], offered["reason"]) == ("planned", NOT_YET)


def test_planned_comes_before_every_other_rule(client: TestClient, planned: EngineId) -> None:
    client.post("/settings/local-only", json={"local_only": True})
    assert options(client)[planned]["readiness"] == "planned"


def test_a_plan_engine_not_installed_says_its_sign_in_cannot_be_read(client: TestClient) -> None:
    offered = options(client)
    for engine in ("muse_code", "claude_code", "codex"):
        assert offered[engine]["sign_in"] == "unknown" and offered[engine]["sign_in_reason"]
    for engine in ("muse", "claude_api", "openai_api", "local", "scripted"):
        assert "sign_in" not in offered[engine]


def test_a_planned_engine_cannot_be_chosen_for_settings_or_a_project(
    client: TestClient, planned: EngineId
) -> None:
    r = client.post("/settings/engine", json={"engine": planned})
    assert r.status_code == 503 and r.json() == {"error": "engine_unavailable", "reason": NOT_YET}
    space = client.post("/spaces", json={"name": "Relay"}).json()["id"]
    r = client.post(f"/spaces/{space}/engine", json={"engine": planned})
    assert r.status_code == 503 and r.json()["reason"] == NOT_YET
    assert "choice" not in client.get("/settings").json()


def test_pinned_by_the_environment_it_stops_the_turn_with_the_reason(
    monkeypatch: pytest.MonkeyPatch, planned: EngineId
) -> None:
    monkeypatch.setenv("ATHENA_ENGINE", planned)
    monkeypatch.setenv("OPENAI_API_KEY", "synthetic-openai-key-not-real")
    keys = KeyStore(None, seal=MemorySeal())
    assert status(keys)["blocked"] == NOT_YET
    with pytest.raises(EngineError) as err:
        build_engine(keys)
    assert err.value.reason == NOT_YET


def test_an_openai_key_is_kept_like_any_other_and_never_shown(client: TestClient) -> None:
    secret = "sk-synthetic-openai-not-real"
    assert client.post("/engine/key", json={"key": secret, "provider": "openai"}).status_code == 200
    view = client.get("/settings")
    assert view.json()["keys"]["openai"] == "memory" and secret not in view.text
    assert options(client)["openai_api"]["readiness"] == "ready"  # ready to choose, never chosen for you
    assert "choice" not in client.get("/settings").json()
    assert client.delete("/engine/key?provider=openai").status_code == 200
    assert client.get("/settings").json()["keys"]["openai"] == "absent"


def test_the_manifests_declare_where_the_words_go() -> None:
    openai, codex = manifest("openai_api"), manifest("codex")
    assert (openai.provider, openai.destination, openai.auth) == ("OpenAI", "cloud", "api_key")
    assert (codex.provider, codex.destination, codex.hosts) == ("OpenAI, through Codex", "cloud", ())


# --- the ledger's months ----------------------------------------------------------------------------------


def _row(daemon: Daemon, space: str, cost: float | None, at: str) -> None:
    daemon.ledger.record(
        surface="chat",
        space_id=space,
        engine="claude_api",
        model="claude-sonnet-5-5",
        latency_ms=5,
        ok=True,
        cost_usd=cost,
        cost_estimated=cost is not None,
        at=at,
    )


def _apart(*, unpriced: int = 0) -> dict[str, float]:
    return {"unpriced": unpriced, "plan_calls": 0, "plan_usd": 0.0, "free_calls": 0}


def test_the_ledger_totals_calendar_months_when_asked(client: TestClient, daemon: Daemon) -> None:
    _row(daemon, "sp_a", 0.5, "2026-10-30T23:59:59Z")
    _row(daemon, "sp_a", 0.25, "2026-12-01T00:00:00Z")
    _row(daemon, "sp_b", None, "2026-12-20T10:00:00Z")
    _row(daemon, "sp_b", 1.0, "2026-11-15T10:00:00Z")
    assert "months" not in client.get("/ledger").json()  # unchanged unless asked
    months = client.get("/ledger?months=2").json()["months"]
    assert months == [
        {"month": "2026-12", "calls": 2, "cost_usd": 0.25, "cost_estimated": True, **_apart(unpriced=1)},
        {"month": "2026-11", "calls": 1, "cost_usd": 1.0, "cost_estimated": True, **_apart()},
    ]
    one = client.get("/ledger?space=sp_a&months=24").json()["months"]
    assert [m["month"] for m in one] == ["2026-12", "2026-10"]


@pytest.mark.parametrize("bad", ["0", "25", "two", "-1"])
def test_a_bad_month_count_is_refused(client: TestClient, bad: str) -> None:
    r = client.get(f"/ledger?months={bad}")
    assert r.status_code == 400 and "months must be a whole number from 1 to 24" in r.json()["reason"]
