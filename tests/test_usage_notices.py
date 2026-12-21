"""ADR 0072: each notice is told once per window and reset (or month), across a restart, and only from a
figure known now. Turned off, nothing is told and nothing is marked as told."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

import pytest

from athena import clock
from athena.app import Daemon
from athena.contracts import UsageNotice, UsageWindow
from routines_kit import project, watch_of
from test_usage_holds import NOW, WEEK_END, Fakes, again, codex, fakes, key, plan, window

__all__ = ["fakes"]  # the fixture, used by every test here


def told(daemon: Daemon, now: datetime = NOW) -> list[UsageNotice]:
    return again(daemon).after_poll(daemon, now)


def early(hours: float, **over: Any) -> UsageWindow:
    """A week that would run out `hours` before its reset."""
    out = window(**over)
    out["run_out_at"] = clock.iso(WEEK_END - timedelta(hours=hours))
    return out


def unused(share: float, name: str = "week") -> UsageWindow:
    out = window(name)
    out["unused_pct"] = share
    return out


def test_a_plan_nearly_used_up_is_told_once_across_a_restart(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window(used=96.4))]
    source = "plan:claude_code:acc_default"
    words = "Your Claude week is 96% used. It starts again Sunday 16:00 UTC."
    assert told(daemon) == [{"kind": "plan_low", "source": source, "words": words}]
    assert told(daemon) == []
    fakes.plans = [plan(window(used=96.4, reset=WEEK_END + timedelta(days=7)))]
    assert len(told(daemon)) == 1  # the next week


def test_routines_are_said_to_be_held_only_when_one_is(daemon: Daemon, fakes: Fakes) -> None:
    space = project(daemon, ["creator", "track"])
    daemon.spaces.set_engine(space, "codex")
    routine = watch_of(daemon, space)
    fakes.plans = [codex(window(used=96.0))]
    assert "held" not in told(daemon)[0]["words"]  # no routine may wait
    daemon.store.run("DELETE FROM usage_notices")
    daemon.routines.change(routine, {"can_wait": True})
    assert told(daemon)[0]["words"] == (
        "Your ChatGPT week is 96% used. Routines that can wait are held until Sunday 16:00 UTC."
    )
    daemon.store.run("DELETE FROM usage_notices")
    fakes.plans, fakes.keys = [], [key(20.0)]
    assert "held" not in told(daemon)[0]["words"]  # the project runs on Codex, not on that key


@pytest.mark.parametrize("wobble", [-10, 10])
def test_a_reset_that_wobbles_is_the_same_window(daemon: Daemon, fakes: Fakes, wobble: int) -> None:
    for start in (WEEK_END, WEEK_END + timedelta(minutes=5), WEEK_END - timedelta(minutes=5)):
        daemon.store.run("DELETE FROM usage_notices")
        fakes.plans = [plan(window(used=96.0, reset=start))]
        assert len(told(daemon)) == 1
        fakes.plans = [plan(window(used=96.0, reset=start + timedelta(minutes=wobble)))]
        assert told(daemon) == []
        past = wobble + (1 if wobble > 0 else -1)
        fakes.plans = [plan(window(used=96.0, reset=start + timedelta(minutes=past)))]
        assert len(told(daemon)) == 1


def test_running_out_early_is_told_when_early_enough_and_not_beside_a_low_plan(
    daemon: Daemon, fakes: Fakes
) -> None:
    fakes.plans = [plan(early(11.9))]
    assert told(daemon) == []
    fakes.plans = [plan(early(12.0))]
    [one] = told(daemon)
    assert one["kind"] == "runs_out_early"
    assert one["words"] == (
        "At this pace your Claude week runs out Sunday 04:00 UTC (est.). It starts again Sunday 16:00 UTC."
    )
    daemon.store.run("DELETE FROM usage_notices")
    fakes.plans = [plan(early(48.0, used=96.0))]
    assert [n["kind"] for n in told(daemon)] == ["plan_low"]
    daemon.usage.params.set("hold_at_pct", 99)  # the same window, and the graver thing was told
    assert told(daemon) == []


def test_a_week_that_would_go_unused_is_told_near_its_reset(daemon: Daemon, fakes: Fakes) -> None:
    near = WEEK_END - timedelta(hours=24)
    fakes.plans = [plan(unused(30.0), unused(90.0, "session"), unused(90.0, "week:fable"))]
    assert told(daemon, near - timedelta(minutes=1)) == []
    assert told(daemon, WEEK_END) == []  # it is over
    [one] = told(daemon, near)
    assert (one["kind"], one["words"]) == (
        "unused_near_reset",
        "About 30% of your Claude week would go unused (est.). It starts again Sunday 16:00 UTC.",
    )
    fakes.plans = [codex(unused(29.9))]
    assert told(daemon, near) == []


def test_a_budget_is_told_near_and_at_its_end_once_a_month(daemon: Daemon, fakes: Fakes) -> None:
    fakes.keys = [key(15.99)]
    assert told(daemon) == []
    fakes.keys = [key(16.0)]
    [near] = told(daemon)
    assert (near["kind"], near["source"]) == ("budget_near", "key:anthropic")
    assert near["words"] == "80% of this month's Anthropic budget is spent: $16.00 of $20.00 (est.)."
    fakes.keys = [key(20.0)]
    assert [n["kind"] for n in told(daemon)] == ["budget_reached"]
    assert told(daemon) == []
    fakes.keys = [key(16.0, month="2027-01")]
    assert [n["kind"] for n in told(daemon)] == ["budget_near"]
    fakes.keys = [key(500.0, budget=None)]
    assert told(daemon) == []


def test_only_a_watched_plan_known_now_is_told_about(daemon: Daemon, fakes: Fakes) -> None:
    rolled = window(used=99.0)
    rolled["state"] = "rolled"
    for one in (
        plan(window(used=99.0), state="stale"),
        plan(window(used=99.0), watched=False),
        plan(rolled),
        plan(window(used=None)),
    ):
        fakes.plans = [one]
        assert told(daemon) == []


def test_notices_off_marks_nothing_so_on_again_still_tells(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans, fakes.keys = [plan(window(used=99.0))], [key(20.0)]
    daemon.usage.params.set("notices", False)
    assert told(daemon) == []
    assert daemon.store.query("SELECT * FROM usage_notices") == []
    daemon.usage.params.set("notices", True)
    assert [n["kind"] for n in told(daemon)] == ["plan_low", "budget_reached"]


def test_old_marks_are_dropped(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window(used=99.0))]
    told(daemon)
    fakes.plans = []
    told(daemon, NOW + timedelta(days=60))
    assert len(daemon.store.query("SELECT * FROM usage_notices")) == 1
    told(daemon, NOW + timedelta(days=60, seconds=1))
    assert daemon.store.query("SELECT * FROM usage_notices") == []


def test_a_notice_reaches_the_windows_with_the_round(daemon: Daemon, fakes: Fakes) -> None:
    heard: list[Any] = []
    daemon.events.listen(heard.append)
    fakes.plans = [plan(window(used=99.0))]
    events: Any = daemon.events
    events.heard = lambda: True  # a window is open
    usage: Any = daemon.usage
    usage.plans.poll = usage.money.poll = lambda _d, *, force=False: False
    usage.round(daemon)
    assert [e["notice"]["kind"] for e in heard] == ["plan_low"]


def test_nothing_is_told_or_marked_while_no_window_listens() -> None:
    import asyncio

    daemon = Daemon.open(None)
    asked: list[bool] = []

    def after_poll(_: Daemon, now: datetime | None = None, *, tell: bool = True) -> list[UsageNotice]:
        asked.append(tell)
        return []

    daemon.usage.acting.after_poll = after_poll  # type: ignore[method-assign]
    daemon.settings.set_local_only(True)  # nothing is read
    daemon.usage.round(daemon)

    async def with_a_window() -> None:
        listening = daemon.events.subscribe()
        waiting = asyncio.ensure_future(anext(listening))
        await asyncio.sleep(0)
        await asyncio.to_thread(daemon.usage.round, daemon)
        waiting.cancel()

    asyncio.run(with_a_window())
    assert asked == [False, True]


def test_what_no_window_heard_is_told_once_one_does(daemon: Daemon, fakes: Fakes) -> None:
    fakes.plans = [plan(window(used=96.4))]
    assert again(daemon).after_poll(daemon, NOW, tell=False) == []
    assert [n["kind"] for n in told(daemon)] == ["plan_low"]
