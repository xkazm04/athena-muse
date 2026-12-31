"""One monthly cap over every project (ADR 0083, 5; ADR 0090, 4): `GET /spend` answers this month's
metered spend across every project, the cap and which engines it holds; `POST /spend` sets or clears it.
A metered call passes its project's caps and this one in the transaction that holds its estimate; an
engine on the person's plan or on this computer is never refused and never counted."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import SPEND_CAP_MAX, GlobalSpend
from athena.engine.manifest import MANIFESTS
from athena.spend import GLOBAL_CAP_KEY, METERED, Guess, SpendRefused, refusal
from athena.store import ERASED_SPACE
from athena.turn import run_turn
from settings_kit import heard
from shape_kit import conforms
from spend_kit import Metered, OnPlan, errors, spent_before, studio

EVERY = "monthly limit over every project"


def capped(daemon: Daemon, usd: float) -> None:
    daemon.spend.set_global({"month_usd": usd})


def stored(daemon: Daemon) -> list[str]:
    return [
        r["value"] for r in daemon.store.query("SELECT value FROM settings WHERE key = ?", (GLOBAL_CAP_KEY,))
    ]


# --- the route -------------------------------------------------------------------------------------


def test_with_no_cap_the_month_is_answered_with_what_is_metered_and_why_the_rest_is_not(
    client: TestClient,
) -> None:
    r = client.get("/spend")
    assert r.status_code == 200
    view = r.json()
    conforms(view, GlobalSpend)
    assert "month_usd" not in view and view["cost_estimated"] is True
    assert (view["spent_usd"], view["held_usd"]) == (0, 0)
    assert len(view["month"]) == 7 and view["month"][4] == "-"
    assert view["metered"] == ["muse", "claude_api", "openai_api", "leonardo"]  # the contract's order
    unmetered = {u["engine"]: u["why"] for u in view["unmetered"]}
    assert list(unmetered) == ["muse_code", "claude_code", "codex", "local", "scripted"]
    # the free trial is in no list while there is no service to call (test_trial_standing.py)
    assert set(unmetered) | set(view["metered"]) == set(MANIFESTS) - {"athena_trial"}
    for engine, why in unmetered.items():
        assert "never metered and never refused by a spending limit" in why, engine
        place = "on your plan" if MANIFESTS[engine].billing == "plan" else "on this computer"
        assert place in why, engine


def test_the_cap_is_set_read_and_cleared_and_kept_as_one_settings_row(
    client: TestClient, daemon: Daemon
) -> None:
    set_ = client.post("/spend", json={"month_usd": 25})
    assert set_.status_code == 200 and set_.json()["month_usd"] == 25.0
    conforms(set_.json(), GlobalSpend)
    assert client.get("/spend").json()["month_usd"] == 25.0
    assert stored(daemon) == ["25.0"]
    client.post("/spend", json={"month_usd": 0.5})
    assert client.get("/spend").json()["month_usd"] == 0.5
    cleared = client.post("/spend", json={"month_usd": None})
    assert cleared.status_code == 200 and "month_usd" not in cleared.json()
    assert stored(daemon) == []


@pytest.mark.parametrize(
    ("body", "said"),
    [
        ({"month_usd": -1}, "more than $0"),
        ({"month_usd": 0}, "more than $0"),
        ({"month_usd": SPEND_CAP_MAX + 1}, "at most $10,000.00"),
        ({"month_usd": "ten"}, "a number of dollars"),
        ({"month_usd": True}, "a number of dollars"),
        ({"month_usd": 5, "turn_usd": 1}, "no setting called turn_usd"),
        ({"week_usd": 1}, "no setting called week_usd"),
        ({}, "send month_usd"),
    ],
)
def test_a_bad_cap_is_refused_in_plain_words_and_nothing_changes(
    client: TestClient, daemon: Daemon, body: dict[str, Any], said: str
) -> None:
    capped(daemon, 7.0)
    seen = heard(daemon)
    r = client.post("/spend", json=body)
    assert r.status_code == 400 and r.json()["error"] == "bad_request"
    assert said in r.json()["reason"], r.json()
    assert client.get("/spend").json()["month_usd"] == 7.0 and seen == []


def test_a_cap_that_is_not_a_finite_number_is_refused(client: TestClient) -> None:
    for raw in ('{"month_usd": NaN}', '{"month_usd": Infinity}', "[1]", "nope"):
        r = client.post("/spend", content=raw, headers={"Content-Type": "application/json"})
        assert r.status_code == 400, raw
    assert "month_usd" not in client.get("/spend").json()


def test_setting_or_clearing_the_cap_tells_every_window_with_no_project(
    client: TestClient, daemon: Daemon
) -> None:
    seen = heard(daemon)
    client.post("/spend", json={"month_usd": 3})
    client.post("/spend", json={"month_usd": None})
    assert seen == [{"type": "spend_changed"}, {"type": "spend_changed"}]


def test_a_stored_row_that_does_not_read_is_no_cap(daemon: Daemon) -> None:
    for raw in ("ten", "nan", "-1", "0", "1e9"):
        daemon.settings.set(GLOBAL_CAP_KEY, raw)
        assert daemon.spend.global_cap() is None, raw
        assert "month_usd" not in daemon.spend.global_view()


# --- what is spent across every project ------------------------------------------------------------


def test_the_month_counts_every_projects_metered_rows_the_core_and_the_erased_too(daemon: Daemon) -> None:
    one, two = studio(daemon), studio(daemon)
    spent_before(daemon, one, 0.10)
    spent_before(daemon, two, 0.20)
    spent_before(daemon, "", 0.40)  # the core
    spent_before(daemon, ERASED_SPACE, 0.80)  # a project erased since (ADR 0058)
    daemon.ledger.record(  # a plan engine's own figure is not money per call
        surface="turn",
        space_id=one,
        engine="claude_code",
        model="sonnet",
        latency_ms=1,
        ok=True,
        cost_usd=5.0,
    )
    daemon.ledger.record(  # last year's
        surface="turn",
        space_id=one,
        engine="muse",
        model="muse-spark-1.3",
        latency_ms=1,
        ok=True,
        cost_usd=9.0,
        at="2020-01-15T10:00:00Z",
    )
    view = daemon.spend.global_view()
    assert view["spent_usd"] == pytest.approx(1.50) and view["held_usd"] == 0
    assert daemon.spend.spent_everywhere("2020-01") == pytest.approx(9.0)


def test_the_month_over_every_project_is_read_through_the_ledgers_index(daemon: Daemon) -> None:
    said: list[str] = []
    daemon.store.db.set_trace_callback(said.append)
    try:
        daemon.spend.spent_everywhere("2026-12")
    finally:
        daemon.store.db.set_trace_callback(None)
    [sql] = [s for s in said if "FROM ledger" in s]
    plan = " | ".join(str(r["detail"]) for r in daemon.store.query("EXPLAIN QUERY PLAN " + sql))
    assert "INDEX ledger_space (space_id=? AND ts>? AND ts<?)" in plan, plan
    assert "SCAN ledger" not in plan and "SCAN l " not in plan, plan


# --- the refusal ------------------------------------------------------------------------------------


def test_a_metered_call_is_refused_by_the_cap_over_every_project_when_its_own_has_none(
    daemon: Daemon,
) -> None:
    other, space = studio(daemon), studio(daemon)
    spent_before(daemon, other, 0.70)
    capped(daemon, 1.0)
    engine = Metered()
    events = list(run_turn(daemon, engine, "Plan the week", space))  # type: ignore[arg-type]
    [reason] = errors(events)
    assert f"pass the {EVERY} of $1.00" in reason
    assert "$0.70 is spent this month across every project (est.)" in reason and "this project" not in reason
    assert engine.calls == 0 and daemon.spend.global_view()["held_usd"] == 0
    daemon.spend.set_global({"month_usd": None})
    assert errors(list(run_turn(daemon, engine, "Plan the week", space))) == []  # type: ignore[arg-type]
    assert engine.calls == 1


def test_a_core_turn_is_held_to_the_cap_over_every_project(daemon: Daemon) -> None:
    capped(daemon, 0.01)
    engine = Metered()
    [reason] = errors(list(run_turn(daemon, engine, "Hi", "")))  # type: ignore[arg-type]
    assert EVERY in reason and engine.calls == 0


def test_with_both_caps_set_the_lower_one_refuses_and_its_reason_says_which(daemon: Daemon) -> None:
    space = studio(daemon, month_usd=1.0)
    spent_before(daemon, space, 0.70)
    capped(daemon, 50.0)
    [own] = errors(list(run_turn(daemon, Metered(), "Hi", space)))  # type: ignore[arg-type]
    assert "pass this project's monthly limit of $1.00" in own and EVERY not in own

    daemon.spend.set_caps(space, {"month_usd": 50.0})
    capped(daemon, 1.0)
    [every] = errors(list(run_turn(daemon, Metered(), "Hi", space)))  # type: ignore[arg-type]
    assert f"{EVERY} of $1.00" in every and "this project's" not in every


def test_when_a_call_would_pass_both_the_one_with_less_room_is_named() -> None:
    priced = Guess("muse-spark-1.3", 10, 10, 0.40, True)
    project_tighter = refusal(
        {"month_usd": 1.0}, priced, month_spent=0.90, turn_spent=0, every_cap=2.0, every_spent=1.80
    )
    assert project_tighter is not None and "this project's monthly limit of $1.00" in project_tighter
    every_tighter = refusal(
        {"month_usd": 1.0}, priced, month_spent=0.70, turn_spent=0, every_cap=2.0, every_spent=1.95
    )
    assert every_tighter is not None and f"{EVERY} of $2.00" in every_tighter
    assert "$1.95 is spent this month across every project (est.)" in every_tighter
    # exactly at the cap is within it; a turn's limit is checked after both monthly ones
    assert refusal({}, priced, month_spent=0, turn_spent=0, every_cap=1.0, every_spent=0.60) is None
    turn = refusal({"turn_usd": 0.1}, priced, month_spent=0, turn_spent=0, every_cap=9.0, every_spent=0)
    assert turn is not None and "a turn" in turn


def test_running_calls_in_other_projects_hold_their_estimates_against_the_cap(
    client: TestClient, daemon: Daemon
) -> None:
    one, two = studio(daemon), studio(daemon)
    capped(daemon, 0.6)
    messages = [{"role": "user", "content": "hi"}]
    with daemon.spend.held(Metered(), one, messages, [], surface="turn") as first:  # type: ignore[arg-type]
        view = client.get("/spend").json()
        assert view["held_usd"] == pytest.approx(first.held_usd, abs=1e-6) and view["spent_usd"] == 0
        with (
            pytest.raises(SpendRefused, match=EVERY) as refused,
            daemon.spend.held(Metered(), two, messages, [], surface="turn"),  # type: ignore[arg-type]
        ):
            pass
        assert f"{EVERY} of $0.60" in refused.value.reason
    after = client.get("/spend").json()
    # the first answered (its block ended without an error): its estimate is now spent, not held
    assert after["held_usd"] == 0 and after["spent_usd"] == pytest.approx(first.held_usd, abs=1e-6)


def test_an_engine_on_the_plan_is_never_refused_by_the_cap_nor_counted(daemon: Daemon) -> None:
    space = studio(daemon)
    spent_before(daemon, space, 0.01)
    capped(daemon, 0.01)
    for _ in range(2):
        assert errors(list(run_turn(daemon, OnPlan(), "Hi", space))) == []  # type: ignore[arg-type]
    assert daemon.spend.global_view()["spent_usd"] == pytest.approx(0.01)
    assert "claude_code" not in METERED


def test_an_unknown_rate_is_refused_while_the_cap_over_every_project_is_set(daemon: Daemon) -> None:
    space = studio(daemon)
    engine = Metered(model="muse-mystery")
    assert errors(list(run_turn(daemon, engine, "Hi", space))) == []  # type: ignore[arg-type]
    capped(daemon, 50.0)
    [reason] = errors(list(run_turn(daemon, engine, "Hi", space)))  # type: ignore[arg-type]
    assert "does not know what muse-mystery costs" in reason and EVERY in reason
    assert engine.calls == 1  # only the call before the cap


def test_the_costs_month_and_the_cap_read_the_same_money_over_one_ledger(
    client: TestClient, daemon: Daemon
) -> None:
    """What the cap counts is what Costs shows as billed (ADR NEXT-ae); plan use stands apart."""
    month = client.get("/spend").json()["month"]
    for engine, cost in (("claude_api", 0.25), ("muse", 0.5), ("claude_code", 4.0), ("scripted", 7.0)):
        daemon.ledger.record(
            surface="turn", space_id="", engine=engine, model="m", latency_ms=1, ok=True, cost_usd=cost,
            cost_estimated=True, at=f"{month}-02T10:00:00Z",
        )  # fmt: skip
    for tokens, ok in ((12, True), (12, False), (None, False)):  # answered, broke midway, never answered
        daemon.ledger.record(
            surface="turn", space_id="", engine="claude_api", model="new", latency_ms=1, ok=ok,
            input_tokens=tokens, at=f"{month}-02T10:00:00Z",
        )  # fmt: skip
    daemon.ledger.record(  # a check of a key spends nothing
        surface="probe", space_id="", engine="muse", model="m", latency_ms=1, ok=True
    )
    page = client.get("/ledger?months=1").json()
    row = page["months"][0]
    assert row["cost_usd"] == page["totals"]["cost_usd"] == client.get("/spend").json()["spent_usd"] == 0.75
    assert (row["plan_calls"], row["plan_usd"], row["unpriced"], row["calls"]) == (1, 4.0, 2, 8)
