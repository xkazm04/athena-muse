"""How the trial stands: our service's own figure, read again after an answer that used it and no more often,
told once when little is left and once when nothing is; what it cost, kept apart from the person's money; and
the way on. The real daemon against the stand-in gateway."""

from __future__ import annotations

import time
from datetime import timedelta
from typing import Any

import pytest

from athena.app import Daemon
from athena.clock import now_iso
from athena.contracts import AppEvent, UsageAcross
from athena.spend import Spend
from athena.trial import part
from athena.usage import across as across_mod
from contract_kit import _py_keys
from trial_app_kit import GIFT, Gateway, Person, gateway, in_days, person, until

__all__ = ["gateway", "person"]


@pytest.fixture
def chosen(person: Person) -> Person:
    person.takes()
    person.chooses()
    return person


def code(view: dict[str, Any]) -> str:
    found: str = view["reason_code"]["code"]
    return found


def heard(daemon: Daemon) -> list[AppEvent]:
    out: list[AppEvent] = []
    daemon.events.listen(out.append)
    return out


# --- what is left -----------------------------------------------------------------------------------------


def test_what_is_left_is_the_services_figure_read_after_the_answer(chosen: Person, gateway: Gateway) -> None:
    events = heard(chosen.daemon)
    gateway.costs_micro = 1_800_000
    chosen.asks()
    until(lambda: chosen.view()["left_usd"] == 3.2)
    view = chosen.view()
    assert (view["granted_usd"], view["spent_usd"], view["state"]) == (5.0, 1.8, "active")
    assert "low" not in view and any(e["type"] == "trial" for e in events)


def test_many_answers_are_one_look_and_one_more_after_the_last(
    chosen: Person, gateway: Gateway, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(part, "AGAIN_S", 0.4)
    chosen.daemon.trial.look()
    looks = len(gateway.calls("pass"))
    for _ in range(5):
        chosen.asks()
    until(lambda: chosen.view()["left_usd"] == round(5 - 5 * 0.06, 2))
    time.sleep(0.5)
    assert len(gateway.calls("pass")) - looks <= 3


def test_an_answer_on_another_engine_asks_nothing(person: Person, gateway: Gateway) -> None:
    person.takes()
    looks = len(gateway.seen)
    person.asks()  # the simulated engine
    time.sleep(0.2)
    assert len(gateway.seen) == looks


def test_a_look_that_fails_keeps_the_figures_and_says_why(chosen: Person, gateway: Gateway) -> None:
    gateway.down = True
    now = chosen.client.post("/trial/refresh").json()
    assert (now["state"], code(now), now["left_usd"]) == ("unreachable", "trial.unreachable", 5.0)
    gateway.down = False
    assert chosen.client.post("/trial/refresh").json()["state"] == "active"


def test_local_only_asks_nothing(chosen: Person, gateway: Gateway) -> None:
    chosen.client.post("/settings/local-only", json={"local_only": True})
    looks = len(gateway.seen)
    assert chosen.client.post("/trial/refresh").json()["left_usd"] == 5.0
    chosen.daemon.usage.round(chosen.daemon, force=True)
    assert len(gateway.seen) == looks


def test_a_pass_taken_to_another_computer_ends_here(chosen: Person, gateway: Gateway) -> None:
    gateway.passes.clear()
    now = chosen.client.post("/trial/refresh").json()
    assert (now["state"], code(now)) == ("none", "trial.refused.pass_unknown")
    assert not chosen.daemon.trial.has_pass()


@pytest.mark.parametrize(("turn", "state"), [({"state": "stopped"}, "stopped"), ({"paused": True}, "paused")])
def test_ended_by_us_and_paused_for_all_are_told_apart(
    chosen: Person, gateway: Gateway, turn: dict[str, Any], state: str
) -> None:
    for name, value in turn.items():
        setattr(gateway, name, value)
    now = chosen.client.post("/trial/refresh").json()
    assert (now["state"], code(now)) == (state, f"trial.refused.{state}")


# --- used up ----------------------------------------------------------------------------------------------


def test_a_used_up_trial_stops_the_turn_with_its_own_code(chosen: Person, gateway: Gateway) -> None:
    gateway.spend(GIFT)
    last = chosen.asks()[-1]
    assert (last["type"], last["reason_code"]["code"]) == ("error", "trial.refused.used_up")
    assert len(gateway.calls()) == 1  # not tried again
    assert chosen.view()["state"] == "used_up"
    # not `blocked`, which would open the first meeting again: she can still be opened and read
    assert "blocked" not in chosen.client.get("/engine").json()
    assert "blocked" not in chosen.client.get("/settings").json()


def test_what_was_stopped_goes_on_with_the_way_that_is_chosen(chosen: Person, gateway: Gateway) -> None:
    gateway.spend(GIFT)
    assert chosen.asks("Plan my week")[-1]["type"] == "error"
    chosen.chooses("scripted")
    assert chosen.asks("Plan my week")[-1]["type"] == "done"


def test_a_month_that_is_paid_goes_on_by_itself(chosen: Person, gateway: Gateway) -> None:
    gateway.spend(GIFT)
    chosen.asks()
    gateway.grants = [{"kind": "month", "granted_micro": 10_000_000, "spent_micro": 0, "until": in_days(30)}]
    gateway.plan = {"state": "active", "until": in_days(30)}
    now = chosen.client.post("/trial/refresh").json()
    assert (now["state"], now["left_usd"], now["plan"]["state"]) == ("active", 10.0, "active")
    assert "reason" not in now
    assert chosen.asks()[-1]["type"] == "done"


def test_a_paid_month_is_not_begun_by_the_package_before_it(chosen: Person, gateway: Gateway) -> None:
    gateway.spend(GIFT)
    gateway.grants[0]["until"] = in_days(5)
    month: Any = {
        "kind": "month",
        "granted_micro": 10_000_000,
        "spent_micro": 1_000_000,
        "until": in_days(30),
    }
    gateway.grants.append(month)
    now = chosen.client.post("/trial/refresh").json()
    assert (now["granted_usd"], now["spent_usd"], now["left_usd"]) == (10.0, 1.0, 9.0)
    assert now["until"] == month["until"]
    month["spent_micro"] = 10_000_000  # and both used up: it is the month that ended
    now = chosen.client.post("/trial/refresh").json()
    assert (now["state"], now["granted_usd"], now["until"]) == ("used_up", 10.0, month["until"])


def test_what_is_left_of_a_package_counts_beside_a_month(chosen: Person, gateway: Gateway) -> None:
    gateway.spend(2_000_000)
    gateway.grants.append(
        {"kind": "month", "granted_micro": 10_000_000, "spent_micro": 0, "until": in_days(30)}
    )
    now = chosen.client.post("/trial/refresh").json()
    assert (now["granted_usd"], now["left_usd"], len(now["grants"])) == (15.0, 13.0, 2)


def test_nothing_left_because_calls_still_run_is_not_the_end(chosen: Person, gateway: Gateway) -> None:
    gateway.held_micro = GIFT
    now = chosen.client.post("/trial/refresh").json()
    assert (now["state"], now["left_usd"]) == ("active", 0.0)


def test_a_time_that_is_over_says_so(chosen: Person, gateway: Gateway) -> None:
    gateway.grants[0]["until"] = in_days(-1)
    first = chosen.client.post("/trial/refresh").json()  # told by the day, before the service leaves it out
    assert (first["state"], code(first)) == ("used_up", "trial.time_over")
    gateway.grants = []
    now = chosen.client.post("/trial/refresh").json()
    assert (now["state"], code(now), now["granted_usd"]) == ("used_up", "trial.time_over", 5.0)


def test_what_has_ended_stays_ended_while_the_service_is_away(chosen: Person, gateway: Gateway) -> None:
    gateway.spend(GIFT)
    chosen.client.post("/trial/refresh")
    gateway.down = True
    assert chosen.client.post("/trial/refresh").json()["state"] == "used_up"


def test_routines_that_can_wait_do_when_it_is_used_up(chosen: Person, gateway: Gateway) -> None:
    acting = chosen.daemon.usage.acting
    assert acting.holding(chosen.daemon) == []
    gateway.spend(GIFT)
    chosen.client.post("/trial/refresh")
    [hold] = acting.holding(chosen.daemon)
    assert (hold["reason"], hold["source"]) == ("plan_low", "trial") and "free trial" in hold["words"]


# --- told once --------------------------------------------------------------------------------------------


def told(daemon: Daemon) -> list[tuple[str, str]]:
    return [(n["kind"], n["words_code"]["code"]) for n in daemon.usage.acting.after_poll(daemon)]


def test_little_left_and_nothing_left_are_told_once_each(chosen: Person, gateway: Gateway) -> None:
    daemon = chosen.daemon
    gateway.spend(3_900_000)
    chosen.client.post("/trial/refresh")
    assert "low" not in chosen.view() and told(daemon) == []
    gateway.spend(100_000)  # a fifth
    chosen.client.post("/trial/refresh")
    assert chosen.view()["low"] is True
    assert told(daemon) == [("trial_low", "trial.told.low")] and told(daemon) == []
    gateway.spend(GIFT)
    chosen.client.post("/trial/refresh")
    assert told(daemon) == [("trial_used_up", "trial.told.used_up")] and told(daemon) == []


def test_the_word_that_it_was_told_outlives_the_others(chosen: Person, gateway: Gateway) -> None:
    from athena import clock

    gateway.spend(GIFT)
    chosen.client.post("/trial/refresh")
    assert told(chosen.daemon)
    chosen.daemon.store.run("UPDATE usage_notices SET at = ?", (clock.iso(clock.now() - timedelta(days=90)),))
    assert told(chosen.daemon) == []


def test_how_little_is_a_setting(chosen: Person, gateway: Gateway) -> None:
    chosen.client.post("/usage/settings", json={"key": "trial_low_pct", "value": 50})
    gateway.spend(2_600_000)
    assert chosen.client.post("/trial/refresh").json()["low"] is True


# --- what it cost -----------------------------------------------------------------------------------------


def test_a_gift_is_counted_apart_and_held_to_no_limit(chosen: Person, daemon: Daemon) -> None:
    chosen.client.post("/spend", json={"month_usd": 0.01})  # less than one call may cost
    assert chosen.asks()[-1]["type"] == "done"
    [row] = chosen.client.get("/ledger").json()["rows"]
    assert row["engine"] == "athena_trial" and row["cost_usd"] > 0 and row["cost_estimated"] is True
    totals = chosen.client.get("/ledger").json()["totals"]
    assert (totals["cost_usd"], totals["gift_calls"], totals["gift_usd"]) == (0, 1, row["cost_usd"])
    spend = chosen.client.get("/spend").json()
    assert (spend["spent_usd"], spend["held_usd"]) == (0, 0) and "athena_trial" not in spend["metered"]
    [why] = [u["why"] for u in spend["unmetered"] if u["engine"] == "athena_trial"]
    assert "gift" in why
    daemon.ledger.record(surface="turn", space_id="", engine="scripted", model="m", latency_ms=1, ok=True)
    for totals in (daemon.ledger.page(1)["totals"], daemon.ledger.page(1, "")["totals"]):
        assert "gift_calls" not in totals  # said only where there is one


def test_what_an_answer_and_a_page_came_to_is_told_from_the_ledger(chosen: Person) -> None:
    assert "question" not in chosen.view() and "page" not in chosen.view()
    chosen.asks()
    until(lambda: "question" in chosen.view())
    assert chosen.view()["question"] == {
        "n": 1,
        "usd": pytest.approx(chosen.client.get("/ledger").json()["rows"][0]["cost_usd"], abs=1e-6),
    }
    ledger = chosen.daemon.ledger
    for space, surface, usd, engine in (
        ("a", "stand", 0.2, "athena_trial"),
        ("a", "page", 1.2, "athena_trial"),
        ("b", "stand", 0.3, "athena_trial"),  # it has no page yet
        ("c", "page", 9.0, "claude_api"),  # on a key
    ):
        ledger.record(
            surface=surface,  # type: ignore[arg-type]
            space_id=space,
            engine=engine,  # type: ignore[arg-type]
            model="m",
            latency_ms=1,
            ok=True,
            cost_usd=usd,
            at=now_iso(),
        )
    assert chosen.view()["page"] == {"n": 1, "usd": 1.4}


def test_who_follows_a_call_cannot_break_it(chosen: Person) -> None:
    def broken(_: object) -> None:
        raise RuntimeError("no")

    chosen.daemon.spend.after.insert(0, broken)
    assert chosen.asks()[-1]["type"] == "done"
    assert isinstance(chosen.daemon.spend, Spend)


# --- among the ways she can think -------------------------------------------------------------------------


def ways(person: Person) -> list[dict[str, Any]]:
    answer: UsageAcross = person.client.get("/usage/across").json()
    return [dict(w) for w in answer["ways"] if w["kind"] == "trial"]


def test_it_stands_among_the_ways(person: Person, gateway: Gateway) -> None:
    assert ways(person) == []
    person.takes()
    [way] = ways(person)
    assert set(way) <= set(_py_keys("UsageWay")) and "provider" not in way
    assert (way["engine"], way["room"], way["on"][0]["in_use"]) == ("athena_trial", "ok", False)
    assert way["trial"] == {"kind": "gift", "state": "active", "granted_usd": 5.0, "left_usd": 5.0}
    person.chooses()
    gateway.spend(4_200_000)
    person.client.post("/trial/refresh")
    [low] = ways(person)
    assert (low["room"], low["trial"]["left_usd"], low["on"][0]["in_use"]) == ("low", 0.8, True)
    gateway.spend(GIFT)
    person.client.post("/trial/refresh")
    assert ways(person)[0]["room"] == "out"


def test_another_computers_word_for_it_is_typed_again(gateway: Gateway) -> None:
    good = {
        "id": "trial",
        "engine": "athena_trial",
        "in_use": True,
        "trial": {"state": "active", "granted_usd": 5, "left_usd": 3.2, "until": "soon", "pass": "x"},
    }
    [told_] = across_mod.clean([good]) or ()
    assert told_.trial == {"kind": "gift", "state": "active", "granted_usd": 5.0, "left_usd": 3.2}
    bad = [{**good, "trial": t} for t in (None, {}, {"state": "rich"}, {**good["trial"], "left_usd": -1})]  # type: ignore[dict-item]
    assert across_mod.clean(bad) == ()
    assert "pass" not in str(across_mod.to_wire(told_))


# --- the monthly plan -------------------------------------------------------------------------------------


def test_the_page_for_a_plan_is_opened_only_when_there_is_one(chosen: Person, gateway: Gateway) -> None:
    got = chosen.client.post("/trial/plan")
    assert got.status_code == 400 and code(got.json()) == "trial.refused.no_plan"
    gateway.plan_offered = True
    assert chosen.client.post("/trial/refresh").json()["plan_offered"] is True
    assert chosen.client.post("/trial/plan").json() == {"url": f"{gateway.url}/pay", "page": "take"}
    gateway.plan = {"state": "active", "until": in_days(30)}
    assert chosen.client.post("/trial/plan").json()["page"] == "manage"


def test_without_a_pass_there_is_no_page(person: Person) -> None:
    got = person.client.post("/trial/plan")
    assert got.status_code == 400 and code(got.json()) == "trial.no_pass"
