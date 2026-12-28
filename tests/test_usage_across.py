"""What Athena can think with on all of the person's computers, as one list (ADR 0118): which ways a computer
has, what of them another computer is told, when two are one, and how much room each has. The programs are a
stand-in that answers with the real captures; two computers talk over real sockets."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.contracts import UsageAcross, UsageWay
from athena.peer.client import call
from athena.usage.accounts import mark, source_of
from athena.usage.across import WAYS_MAX, WINDOWS_MAX, clean, to_wire
from athena.usage.plans import CODEX
from contract_kit import _py_keys
from peer_kit import Two, host, two
from usage_kit import NOW, STATUS, Said, said

__all__ = ["said", "two"]

OWN = source_of("acc_default")
LAPTOP = "dev_bbbbbbbbbbbb"
STUDIO = "dev_cccccccccccc"
HOUR = timedelta(hours=1)
DAY = 24 * HOUR
MARK = mark("claude_code", STATUS["email"])
SESSION_S, WEEK_S = 5 * 3600, 7 * 86400


def limit(ident: str = "week", used: float = 42.0, **over: Any) -> dict[str, Any]:
    """One limit as another computer says it, two days before it starts again."""
    out: dict[str, Any] = {
        "id": ident,
        "used_pct": used,
        "length_s": SESSION_S if ident == "session" else WEEK_S,
        "resets_at": clock.iso(NOW + 2 * DAY),
        "read_at": clock.iso(NOW - timedelta(minutes=5)),
        "pace": "on_pace",
    }
    return {k: v for k, v in (out | over).items() if v is not None}


def way(*windows: dict[str, Any], **over: Any) -> dict[str, Any]:
    """A Claude plan as another computer says it."""
    out = {"id": OWN, "engine": "claude_code", "state": "ok", "in_use": True, "model": "claude-opus-5-5"}
    return out | {"windows": list(windows)} | over


def spent(usd: float, budget: float | None = 20.0, held: float = 0.0) -> dict[str, Any]:
    body = {"month": "2026-12", "spent_usd": usd, "held_usd": held, "cost_estimated": True}
    if budget is not None:
        body["budget_usd"] = budget
    return {"id": "key:anthropic", "engine": "claude_api", "state": "ok", "in_use": False, "spent": body}


@pytest.fixture
def desk(daemon: Daemon, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Daemon]:
    """This computer, with a laptop paired to it that a test speaks for (``hears``)."""
    monkeypatch.setattr(clock, "now", lambda: NOW)
    peers = host(tmp_path / "peer")
    peers.identity.rename("Desk")
    peers.registry.admit(LAPTOP, name="Laptop", kind="pc", grants=["chat"], token="t-l", expires_days=None)
    daemon.usage.across.join(peers, daemon)
    daemon.peers = peers
    yield daemon
    peers.close()


def hears(desk: Daemon, *ways: dict[str, Any], who: str = LAPTOP) -> None:
    desk.usage.across.hear(who, 200, {"usage": list(ways)})


def across(daemon: Daemon, now: datetime = NOW) -> UsageAcross:
    return daemon.usage.across.view(daemon, now)


def one(daemon: Daemon, now: datetime = NOW) -> UsageWay:
    [found] = across(daemon, now)["ways"]
    return found


def poll(daemon: Daemon, now: datetime = NOW) -> None:
    assert daemon.usage.plans.poll(daemon, now=now)


# --- this computer's own ------------------------------------------------------------------------------


def test_the_ways_stand_in_one_order_with_the_one_in_use(
    desk: Daemon, said: Said, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test")
    desk.settings.set_engine("claude_code", "claude-opus-5-5")
    poll(desk)
    claude, key, codex = across(desk)["ways"]
    assert [(w["id"], w["kind"], w["engine"], w.get("provider")) for w in (claude, key, codex)] == [
        (OWN, "plan", "claude_code", "anthropic"),
        ("key:anthropic", "key", "claude_api", "anthropic"),
        (CODEX, "plan", "codex", "openai"),
    ]
    [here] = claude["on"]
    assert (here["name"], here["online"], here["in_use"]) == ("Desk", True, True)
    assert here["model"] == "claude-opus-5-5" and "peer_id" not in here and "said" not in here
    assert [w["on"][0]["in_use"] for w in (key, codex)] == [False, False]
    assert (claude["room"], claude["first"], claude["plan"]) == ("ok", "week", "max_20x")
    assert "name" not in claude  # the account the computer itself is signed in to: they named none
    assert key["spent"]["month"] == "2026-12" and "real" not in key["spent"]


def test_with_nothing_to_think_with_there_is_nothing_to_list(desk: Daemon) -> None:
    assert across(desk) == {
        "ways": [],
        "silent": [{"name": "Laptop", "online": False, "in_use": False, "peer_id": LAPTOP}],
    }


@pytest.mark.parametrize(
    ("engine", "ident", "provider", "state", "room"),
    [
        ("muse_code", "plan:muse_code", "meta", "unread", "unknown"),  # no program tells its limits
        ("local", "local", None, "ok", "ok"),  # a model on the computer has none
    ],
)
def test_a_way_without_limits_stands_while_it_is_in_use(
    desk: Daemon, engine: str, ident: str, provider: str | None, state: str, room: str
) -> None:
    desk.settings.set_engine(engine, "some-model")
    found = one(desk)
    assert (found["id"], found.get("provider"), found["state"], found["room"]) == (
        ident,
        provider,
        state,
        room,
    )
    assert found["on"][0]["in_use"] and found["on"][0]["model"] == "some-model"


def test_a_projects_own_engine_is_in_use_too(desk: Daemon, said: Said) -> None:
    desk.settings.set_engine("claude_code", "claude-opus-5-5")
    space = desk.spaces.create({"name": "Site"})["id"]
    desk.spaces.set_engine(space, "codex")
    poll(desk)
    claude, codex = across(desk)["ways"]
    assert claude["on"][0]["in_use"] and codex["on"][0]["in_use"]
    assert claude["on"][0]["model"] == "claude-opus-5-5"


def test_routines_held_on_this_computer_are_marked(desk: Daemon, said: Said) -> None:
    said.week(97, "Dec 24, 4pm (UTC)")
    poll(desk)
    assert "holds" not in across(desk)["ways"][0]  # nothing of hers runs on it
    desk.settings.set_engine("claude_code", "claude-opus-5-5")
    claude = across(desk)["ways"][0]
    assert (claude["room"], claude["until"], claude.get("holds")) == ("out", "2026-12-24T16:00:00Z", True)


# --- what another computer is told --------------------------------------------------------------------


def test_what_goes_to_another_computer_names_no_account(
    desk: Daemon, said: Said, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test")
    poll(desk)
    told = json.dumps([to_wire(t) for t in desk.usage.across.own(desk, NOW)])
    account = said.codex["result"]["accountId"]  # type: ignore[index]
    for private in (STATUS["email"], account, "sk-test", "someone", "This computer"):
        assert private not in told
    assert MARK in told and mark("codex", account) in told
    kept = json.dumps([dict(r) for r in desk.store.query("SELECT * FROM usage_sources")])
    assert account not in kept  # nor is it kept: only its mark


def test_what_was_told_is_read_back_the_same(desk: Daemon, said: Said) -> None:
    poll(desk)
    own = desk.usage.across.own(desk, NOW)
    back = clean(json.loads(json.dumps([to_wire(t) for t in own])))
    assert back is not None
    # what is time's own (how much of a window is gone) is worked out where it is shown
    assert [to_wire(t) for t in back] == [to_wire(t) for t in own]
    assert [[w["label"] for w in t.windows] for t in back] == [[w["label"] for w in t.windows] for t in own]


@pytest.mark.parametrize(
    ("raw", "left"),
    [
        (None, None),  # an Athena older than this says nothing of it
        ("plan", None),
        ([None, 7, "x", {}, {"id": OWN}], []),
        ([way(engine="gpt")], []),
        ([way(id="plan:claude_code:../../x")], []),
        ([way(id="x" * 400)], []),
        ([spent(1.0) | {"spent": {"month": "2026-13", "spent_usd": 1, "held_usd": 0}}], []),
        ([spent(float("nan"))], []),
        ([spent(1.0) | {"spent": "all of it"}], []),
    ],
)
def test_what_does_not_read_is_left_out(raw: Any, left: list[Any] | None) -> None:
    found = clean(raw)
    assert (None if found is None else list(found)) == left


def test_another_computers_words_are_typed_again() -> None:
    bad = way(
        limit("week", 42, pace="sideways", run_out_at="soon", unused_pct=-4, label="<b>Free</b>", state="?"),
        limit("week", 99),  # the same again
        limit("day", 10),
        limit("window:0", 10),
        limit("session", 300),
        limit("week:fable\n<b>", 5),
        limit("window:4320", 5, read_at="yesterday"),
        state="splendid",
        who="someone@example.com",
        name="Work \u202e x",
        plan="Max " * 60,
        model=["a"],
        in_use="yes",
        kind="local",
        provider="meta",
    )
    [told] = clean([bad]) or ()
    assert (told.kind, told.provider, told.state, told.in_use) == ("plan", "anthropic", "unreadable", False)
    assert told.who is None and told.model is None and told.name is None
    assert told.plan is not None and len(told.plan) <= 80
    week, session = told.windows
    assert (week["id"], week["label"], week["used_pct"], week["pace"]) == (
        "week",
        "This week",
        42.0,
        "unknown",
    )
    assert week["state"] == "ok" and "run_out_at" not in week and "unused_pct" not in week
    assert session["id"] == "session" and "used_pct" not in session  # 300 % is no figure


def test_one_computer_tells_only_so_much() -> None:
    many = [limit(f"window:{n}", 1) for n in range(1, 99)]
    found = clean([way(*many, id=f"plan:claude_code:acc_{n}") for n in range(99)])
    assert found is not None and len(found) == WAYS_MAX and len(found[0].windows) == WINDOWS_MAX


# --- one account on two computers ---------------------------------------------------------------------


def test_a_plan_on_two_computers_is_one_with_the_newest_reading(desk: Daemon, said: Said) -> None:
    poll(desk)
    before = across(desk)["ways"][0]
    assert before["windows"][0]["used_pct"] == 42
    newer = clock.iso(NOW + timedelta(minutes=4))
    hears(desk, way(limit("week", 55, read_at=newer), who=MARK, name="Work"))
    claude, codex = across(desk, NOW + timedelta(minutes=5))["ways"]
    assert (claude["id"], codex["id"]) == (OWN, CODEX)
    assert [w["used_pct"] for w in claude["windows"]] == [55]
    assert [(o["name"], o.get("peer_id"), o["in_use"]) for o in claude["on"]] == [
        ("Desk", None, False),
        ("Laptop", LAPTOP, True),
    ]
    assert claude["on"][1]["said"] == clock.iso(NOW)
    assert claude["name"] == "Work" and claude["plan"] == "max_20x"  # each says what it knows
    hears(desk, way(limit("week", 30, read_at=clock.iso(NOW - HOUR)), who=MARK))
    assert across(desk)["ways"][0]["windows"][0]["used_pct"] == 42  # an older one changes nothing


def test_what_cannot_be_shown_to_be_the_same_stays_two(desk: Daemon, said: Said) -> None:
    poll(desk)
    for who in (None, mark("claude_code", "another@example.com"), mark("codex", STATUS["email"])):
        hears(desk, way(limit("week", 55), **({"who": who} if who else {})))
        found = across(desk)["ways"]
        assert [w["id"] for w in found] == [OWN, f"{LAPTOP}/{OWN}", CODEX]


def test_a_program_signed_out_here_does_not_stand_behind_the_others_figures(desk: Daemon, said: Said) -> None:
    poll(desk)
    codex_mark = desk.usage.plans.who(CODEX)
    assert codex_mark
    said.codex = {"id": 2, "error": {"message": "codex account authentication required to read rate limits"}}
    poll(desk, NOW + HOUR)
    elsewhere = {"id": CODEX, "engine": "codex", "state": "ok", "in_use": True, "who": codex_mark}
    hears(desk, elsewhere | {"windows": [limit("week", 20, read_at=clock.iso(NOW + HOUR))]})
    here, there = [w for w in across(desk, NOW + HOUR)["ways"] if w["engine"] == "codex"]
    assert (here["state"], here["room"], len(here["on"])) == ("signed_out", "unknown", 1)
    assert (there["id"], there["room"]) == (f"{LAPTOP}/{CODEX}", "ok")


def test_a_key_is_a_way_on_each_computer(desk: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test")
    hears(desk, spent(3.0))
    assert [w["id"] for w in across(desk)["ways"]] == ["key:anthropic", f"{LAPTOP}/key:anthropic"]


# --- how much room there is ---------------------------------------------------------------------------

LATER = clock.iso(NOW + 2 * DAY)
SOON = clock.iso(NOW + 2 * HOUR)


@pytest.mark.parametrize(
    ("windows", "room", "first", "until"),
    [
        ([limit("week", 42)], "ok", "week", None),
        ([limit("session", 10, resets_at=SOON), limit("week", 42)], "ok", "week", None),  # the fullest
        ([limit("session", 95, resets_at=SOON), limit("week", 42)], "out", "session", SOON),
        # both are used up: there is room again only when the later one starts again
        ([limit("session", 97, resets_at=SOON), limit("week", 99)], "out", "week", LATER),
        ([limit("session", 97, resets_at=None), limit("week", 99)], "out", "session", None),
        # it runs out half a day or more before the week ends; less than that is no news
        ([limit("week", 60, run_out_at=clock.iso(NOW + 36 * HOUR))], "low", "week", None),
        ([limit("week", 60, run_out_at=clock.iso(NOW + 37 * HOUR))], "ok", "week", None),
        # the same share of five hours is 21 minutes
        (
            [
                limit("session", 60, resets_at=SOON, run_out_at=clock.iso(NOW + 98 * timedelta(minutes=1))),
                limit("week", 80),
            ],
            "low",
            "session",
            None,
        ),
        (
            [
                limit("session", 60, resets_at=SOON, run_out_at=clock.iso(NOW + 100 * timedelta(minutes=1))),
                limit("week", 80),
            ],
            "ok",
            "week",
            None,
        ),
        # one model's own week ends only what runs on that model
        ([limit("week", 42), limit("week:fable", 99)], "ok", "week", None),
        ([limit("week", 42), limit("week:opus", 99)], "out", "week:opus", LATER),
        # it began again since: nothing is known of the new one
        ([limit("week", 97, resets_at=clock.iso(NOW - HOUR))], "unknown", None, None),
        ([], "unknown", None, None),
    ],
)
def test_the_room_of_a_plan(
    desk: Daemon, windows: list[dict[str, Any]], room: str, first: str | None, until: str | None
) -> None:
    hears(desk, way(*windows))
    found = one(desk)
    assert (found["room"], found.get("first"), found.get("until")) == (room, first, until)


def test_a_model_on_a_computer_that_is_off_ends_nothing(desk: Daemon) -> None:
    hears(desk, way(limit("week", 42), limit("week:opus", 99)))
    desk.usage.across.hear(LAPTOP, 0, None)
    assert (one(desk)["room"], one(desk)["on"][0]["online"]) == ("ok", False)


@pytest.mark.parametrize(
    ("used", "budget", "held", "room", "until"),
    [
        (15.0, 20.0, 0.0, "ok", None),
        (15.0, 20.0, 1.0, "low", None),  # 80 % with the calls running now
        (20.0, 20.0, 0.0, "out", "2027-01-01T00:00:00Z"),
        (900.0, None, 0.0, "ok", None),  # they gave no budget: there is nothing to run out of
    ],
)
def test_the_room_of_a_key(
    desk: Daemon, used: float, budget: float | None, held: float, room: str, until: str | None
) -> None:
    hears(desk, spent(used, budget, held))
    found = one(desk)
    assert (found["room"], found.get("until"), found["state"]) == (room, until, "ok")


def test_the_persons_own_thresholds_decide(desk: Daemon) -> None:
    desk.usage.params.set("hold_at_pct", 60)
    desk.usage.params.set("notify_budget_pct", 50)
    hears(desk, way(limit("week", 61)), spent(11.0))
    assert [w["room"] for w in across(desk)["ways"]] == ["out", "low"]


# --- what another computer said a while ago -----------------------------------------------------------


def test_figures_grow_old_when_the_computer_is_off(desk: Daemon) -> None:
    hears(desk, way(limit("session", 40, resets_at=clock.iso(NOW + HOUR)), limit("week", 42)))
    desk.usage.across.hear(LAPTOP, 0, None)
    fresh = one(desk)
    assert (fresh["state"], fresh["room"], fresh["on"][0]["online"]) == ("ok", "ok", False)
    assert fresh["windows"][1]["elapsed_pct"] == round(5 / 7 * 100, 1)
    later = one(desk, NOW + 2 * HOUR)
    session, week = later["windows"]
    assert (session["state"], "used_pct" in session) == ("rolled", False)
    assert (later["state"], later["room"], week["used_pct"]) == ("stale", "unknown", 42)
    assert later["on"][0]["said"] == clock.iso(NOW)


def test_a_computer_taken_out_takes_its_ways_along(desk: Daemon) -> None:
    hears(desk, way(limit()))
    assert one(desk)["id"] == f"{LAPTOP}/{OWN}"
    desk.usage.across.hear(LAPTOP, 401, None)  # it took this one out: what it said no longer stands
    assert across(desk)["ways"] == []
    hears(desk, way(limit()))
    assert desk.peers is not None and desk.peers.registry.revoke(LAPTOP)
    assert across(desk) == {"ways": [], "silent": []}


def test_an_older_athena_on_the_other_computer_is_named_as_silent(desk: Daemon) -> None:
    desk.usage.across.hear(LAPTOP, 200, {"ok": True})
    assert across(desk)["silent"] == [{"name": "Laptop", "online": True, "in_use": False, "peer_id": LAPTOP}]


def test_only_what_is_news_wakes_a_window(desk: Daemon) -> None:
    heard: list[str] = []
    desk.events.listen(lambda e: heard.append(e["type"]))

    def news(tell: Callable[[], None]) -> bool:
        heard.clear()
        tell()
        return heard == ["usage"]

    week, money = limit("week", 42), spent(3.0)
    assert news(lambda: hears(desk, way(week), money))
    assert not news(lambda: hears(desk, way(week), money))
    # the same figures read again, and a month's forecast that moves by the minute, are no news
    ahead = money | {"spent": money["spent"] | {"forecast_usd": 9.1}}
    assert not news(lambda: hears(desk, way(week | {"read_at": clock.iso(NOW)}), ahead))
    assert news(lambda: hears(desk, way(week | {"used_pct": 43}), money))
    assert news(lambda: desk.usage.across.hear(LAPTOP, 0, None))
    assert not news(lambda: desk.usage.across.hear(LAPTOP, 0, None))
    assert news(lambda: hears(desk, way(week | {"used_pct": 43}), money))


# --- over the wire ------------------------------------------------------------------------------------


def test_two_computers_tell_each_other_with_their_hello(
    two: Two, said: Said, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(clock, "now", lambda: NOW)
    # The desk is signed in to a second account of the person's, and works on its own key.
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test")
    laptop = Said()
    two.laptop.usage.accounts.programs.run = laptop
    two.laptop.settings.set_engine("claude_code", "claude-opus-5-5")
    laptop.week(71)
    poll(two.laptop)
    two.desk.settings.set_engine("claude_api", "claude-sonnet-5-6")
    two.look(two.desk)
    found = across(two.desk)
    [plan] = [w for w in found["ways"] if w["kind"] == "plan"]
    assert found["silent"] == []
    assert (plan["id"], plan["first"], plan["windows"][0]["used_pct"]) == (
        f"{two.id(two.laptop)}/{OWN}",
        "week",
        71,
    )
    assert plan["on"] == [
        {
            "name": "Laptop",
            "online": True,
            "in_use": True,
            "model": "claude-opus-5-5",
            "peer_id": two.id(two.laptop),
            "said": clock.iso(NOW),
        }
    ]
    two.look(two.laptop)
    theirs = {w["id"]: w for w in across(two.laptop)["ways"]}
    assert theirs[f"{two.id(two.desk)}/key:anthropic"]["on"][0]["model"] == "claude-sonnet-5-6"

    two.peers(two.laptop).close()
    two.look(two.desk)
    [off] = [w for w in across(two.desk)["ways"] if w["kind"] == "plan"]
    assert not off["on"][0]["online"] and off["windows"][0]["used_pct"] == 71


def test_a_phone_is_told_nothing_of_it(two: Two, said: Said) -> None:
    peers = two.peers(two.desk)
    peers.registry.admit(
        STUDIO, name="Phone", kind="phone", grants=["chat"], token="t-phone", expires_days=None
    )
    assert peers.bound is not None
    at = f"http://127.0.0.1:{peers.bound[1]}"
    phone, laptop = (call(at, "GET", "/peer/hello", token=t).body for t in ("t-phone", "t-Laptop"))
    assert phone["ok"] and "usage" not in phone and "usage" in laptop


def test_a_part_that_raises_does_not_make_the_computer_look_asleep(two: Two) -> None:
    def broken() -> dict[str, Any]:
        raise RuntimeError("a fault of our own")

    two.peers(two.laptop).hello_to_pc.insert(0, broken)
    two.look(two.desk)
    assert across(two.desk)["silent"] == []
    assert two.peers(two.desk).presence.view(two.id(two.laptop))["presence"] == "online"


def test_the_route_answers_with_the_contracts_shapes(
    desk: Daemon, said: Said, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test")
    poll(desk)
    desk.peers = None  # the route is asked through the test client, which starts no listener
    hears(desk, way(limit("week", 97, run_out_at=SOON, unused_pct=0.0)), spent(3.0))
    found = client.get("/usage/across")
    assert found.status_code == 200
    body = found.json()

    def shaped(name: str, data: dict[str, Any]) -> None:
        keys = _py_keys(name)
        assert {k for k, optional in keys.items() if not optional} <= set(data) <= set(keys), (name, data)

    shaped("UsageAcross", body)
    assert len(body["ways"]) == 5
    for w in body["ways"]:
        shaped("UsageWay", w)
        for on in w["on"]:
            shaped("UsageOn", on)
        for limit_ in w["windows"]:
            shaped("UsageWindow", limit_)
        if "spent" in w:
            shaped("UsageSpent", w["spent"])
