"""The watched plans (ADR 0071): when one is read, what is kept of it, and how it stands later. The programs
are a stand-in that answers with the real captures."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import UsagePlan
from athena.engine import EngineError
from athena.engine.cli import CliCall, CliResult
from athena.errors import ApiError
from athena.usage.accounts import source_of
from athena.usage.plans import CODEX

FIXTURES = Path(__file__).parent / "fixtures"
CLAUDE: dict[str, Any] = json.loads((FIXTURES / "usage_claude.json").read_text(encoding="utf-8"))
SIGNED_OUT: dict[str, Any] = json.loads(
    (FIXTURES / "usage_claude_signed_out.json").read_text(encoding="utf-8")
)
CODEX_SAID: dict[str, Any] = json.loads((FIXTURES / "usage_codex.json").read_text(encoding="utf-8"))
STATUS = {"loggedIn": True, "authMethod": "claude.ai", "email": "someone@example.com", "planTier": "max_20x"}
NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
MINUTE = timedelta(minutes=1)
HOUR = timedelta(hours=1)
OWN = source_of("acc_default")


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


def plan(daemon: Daemon, now: datetime = NOW, source: str = OWN) -> UsagePlan:
    return next(p for p in daemon.usage.plans.view(daemon, now) if p["source"] == source)


def poll(daemon: Daemon, now: datetime = NOW, *, force: bool = False) -> bool:
    return daemon.usage.plans.poll(daemon, force=force, now=now)


def test_a_read_shows_each_plan_with_its_windows(daemon: Daemon, said: Said) -> None:
    assert [p["state"] for p in daemon.usage.plans.view(daemon, NOW)] == ["unread", "unread"]
    assert poll(daemon)
    claude, codex = daemon.usage.plans.view(daemon, NOW)
    assert (claude["state"], claude["active"], claude["watched"]) == ("ok", True, True)
    assert claude["account_id"] == "acc_default" and claude["plan"] == "max_20x"
    assert claude["last_ok"] == "2026-12-21T12:00:00Z" and "reason" not in claude
    week, model = claude["windows"]
    assert (week["id"], week["used_pct"], week["resets_at"]) == ("week", 42, "2026-12-27T16:00:00Z")
    # 20 of 168 hours are gone and 42 is used: ahead, and it runs out before the reset.
    assert week["elapsed_pct"] == 11.9 and week["pace"] == "ahead"
    assert "2026-12-21" < week["run_out_at"] < week["resets_at"] and week["unused_pct"] == 0
    assert (model["id"], model["pace"]) == ("week:fable", "on_pace")
    assert (codex["source"], codex["plan"], [w["id"] for w in codex["windows"]]) == (
        CODEX,
        "promax",
        ["week"],
    )
    assert "account_id" not in codex


def test_signed_out_is_a_state_with_no_figure(daemon: Daemon, said: Said) -> None:
    said.claude = SIGNED_OUT
    said.codex = {"id": 2, "error": {"message": "codex account authentication required to read rate limits"}}
    poll(daemon)
    for shown in daemon.usage.plans.view(daemon, NOW):
        assert shown["state"] == "signed_out" and shown["windows"] == [] and "last_ok" not in shown
        assert "signed in" in shown["reason"]


@pytest.mark.parametrize(
    ("answer", "state"),
    [
        (SIGNED_OUT, "signed_out"),
        (CLAUDE | {"local_command": None}, "unreadable"),
        (EngineError("slow"), "stale"),
        (RuntimeError("a fault of our own"), "unreadable"),
    ],
)
def test_a_failed_read_keeps_the_last_good_one(
    daemon: Daemon, said: Said, answer: dict[str, Any] | Exception, state: str
) -> None:
    poll(daemon)
    before = plan(daemon)
    said.claude = answer
    later = NOW + 15 * MINUTE
    assert poll(daemon, later)
    after = plan(daemon, later)
    assert after["state"] == state and after["reason"]
    assert after["last_ok"] == before["last_ok"]
    assert [(w["id"], w["used_pct"], w["read_at"]) for w in after["windows"]] == [
        ("week", 42, before["last_ok"]),
        ("week:fable", 17, before["last_ok"]),
    ]
    assert plan(daemon, later, CODEX)["state"] == "ok"  # the other plan was read all the same
    said.claude = CLAUDE
    poll(daemon, later + 15 * MINUTE)
    assert plan(daemon, later + 15 * MINUTE)["state"] == "ok"


def test_a_plan_never_read_that_does_not_answer_is_unread(daemon: Daemon, said: Said) -> None:
    said.claude = EngineError("slow")
    poll(daemon)
    assert plan(daemon)["state"] == "unread" and plan(daemon)["reason"] == "Claude Code did not answer."


def test_when_a_plan_is_due(daemon: Daemon, said: Said) -> None:
    poll(daemon)
    assert said.took() == ["claude", "codex", "status"]
    said.codex = EngineError("slow")
    assert not poll(daemon, NOW + 14 * MINUTE) and said.took() == []
    poll(daemon, NOW + 15 * MINUTE)
    assert said.took() == ["claude", "codex"]  # the account itself is asked about once an hour
    poll(daemon, NOW + 16 * MINUTE)
    assert said.took() == []  # a failed check waits as long as a good one
    assert poll(daemon, NOW + 16 * MINUTE, force=True)
    assert said.took() == ["claude", "codex", "status"]
    daemon.usage.params.set("poll_min", 60)
    poll(daemon, NOW + 60 * MINUTE)
    assert said.took() == []
    poll(daemon, NOW - HOUR)  # the clock was set back: a check from later than now holds nothing up
    assert "claude" in said.took()


def test_a_reading_grows_stale_by_itself(daemon: Daemon, said: Said) -> None:
    poll(daemon)
    assert plan(daemon, NOW + 45 * MINUTE)["state"] == "ok"
    assert plan(daemon, NOW + 46 * MINUTE)["state"] == "stale"
    assert plan(daemon, NOW - HOUR)["state"] == "stale"  # read later than now: its age is not known
    daemon.usage.params.set("poll_min", 60)
    assert plan(daemon, NOW + 46 * MINUTE)["state"] == "ok"


def test_a_question_that_was_billed_is_asked_again_only_by_the_person(daemon: Daemon, said: Said) -> None:
    said.claude = CLAUDE | {"num_turns": 1}
    poll(daemon)
    assert plan(daemon)["state"] == "unreadable"
    said.took()
    poll(daemon, NOW + 5 * HOUR)
    assert "claude" not in said.took()
    said.claude = CLAUDE
    poll(daemon, NOW + 5 * HOUR, force=True)
    assert "claude" in said.took()
    poll(daemon, NOW + 6 * HOUR)  # it answered as it should: it is asked by itself again
    assert "claude" in said.took()


def test_nothing_is_started_under_local_only(daemon: Daemon, said: Said) -> None:
    poll(daemon)
    said.took()
    daemon.settings.set_local_only(True)
    assert not poll(daemon, NOW + HOUR, force=True)
    assert said.took() == []
    for shown in daemon.usage.plans.view(daemon, NOW):
        assert shown["state"] == "local_only" and shown["windows"]


def test_local_only_switched_on_during_a_read_ends_it(daemon: Daemon, said: Said) -> None:
    def run(call: CliCall) -> CliResult:
        said(call)
        daemon.settings.set_local_only(True)
        assert daemon.usage.accounts.local_only.is_set()  # what a running call looks at, as at a Stop
        raise EngineError("You stopped her.")

    daemon.usage.accounts.programs.run = run
    poll(daemon)
    assert said.took() == ["claude"]
    daemon.settings.set_local_only(False)
    assert plan(daemon)["reason"] == "This plan was not read yet."  # not that Claude Code failed


def test_what_is_not_there_or_not_watched_is_not_read(
    daemon: Daemon, said: Said, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon.usage.params.set("watch.codex", "off")
    monkeypatch.setattr("athena.engine.cli.which", lambda name: name if name == "codex" else None)
    assert not poll(daemon, force=True) and said.took() == []
    assert [p["state"] for p in daemon.usage.plans.view(daemon, NOW)] == ["not_installed", "off"]
    assert not plan(daemon, source=CODEX)["watched"]


def test_auto_watches_the_engines_in_use(daemon: Daemon, said: Said, monkeypatch: pytest.MonkeyPatch) -> None:
    def watched() -> list[str]:
        return [p["engine"] for p in daemon.usage.plans.view(daemon, NOW) if p["watched"]]

    for engine in ("claude_code", "codex"):
        daemon.usage.params.set(f"watch.{engine}", None)
    assert watched() == []
    daemon.settings.set("engine", "codex")
    assert watched() == ["codex"]
    daemon.usage.params.set("watch.codex", "off")  # the person's word comes before what is in use
    assert watched() == []
    daemon.usage.params.set("watch.codex", None)
    space = daemon.spaces.create({"name": "Garden"})["id"]
    daemon.spaces.set_engine(space, "claude_code")
    assert watched() == ["claude_code", "codex"]
    daemon.spaces.set_phase(space, "delivered")
    assert watched() == ["claude_code", "codex"]
    daemon.spaces.set_phase(space, "closed")
    daemon.settings.set("engine", "")
    assert watched() == []
    monkeypatch.setenv("ATHENA_ENGINE", "claude_code")
    assert watched() == ["claude_code"]
    daemon.settings.set("engine", "muse")  # the choice in Settings comes before the pin
    assert watched() == []


def test_a_window_past_its_reset_is_not_known(daemon: Daemon, said: Said) -> None:
    said.week(97, "Dec 21, 12:20pm (UTC)")
    poll(daemon)
    assert plan(daemon, NOW + 19 * MINUTE)["windows"][0]["used_pct"] == 97
    assert plan(daemon, NOW + 20 * MINUTE)["windows"] == [
        {
            "id": "week",
            "label": "This week",
            "state": "rolled",
            "read_at": "2026-12-21T12:00:00Z",
            "length_s": 604800,
            "pace": "unknown",
        }
    ]


def test_a_window_no_longer_named_is_no_longer_shown(daemon: Daemon, said: Said) -> None:
    poll(daemon)
    said.week(43)
    poll(daemon, NOW + 15 * MINUTE)
    assert [w["id"] for w in plan(daemon, NOW + 15 * MINUTE)["windows"]] == ["week"]
    assert daemon.usage.plans.history(OWN, "week:fable", 1, NOW)["readings"]


def used(daemon: Daemon, now: datetime, days: int = 14) -> list[float]:
    return [r["used_pct"] for r in daemon.usage.plans.history(OWN, "week", days, now)["readings"]]


def test_a_reading_is_kept_when_something_moved_or_an_hour_passed(daemon: Daemon, said: Said) -> None:
    said.week(40)
    poll(daemon)
    poll(daemon, NOW + 15 * MINUTE)
    said.week(40, "Dec 27, 4:09pm (UTC)")  # the same reset, told a little differently
    poll(daemon, NOW + 30 * MINUTE)
    assert used(daemon, NOW) == [40]
    said.week(41)
    poll(daemon, NOW + 45 * MINUTE)
    said.week(41, "Dec 27, 5pm (UTC)")
    poll(daemon, NOW + 60 * MINUTE)
    assert used(daemon, NOW) == [40, 41, 41]
    poll(daemon, NOW + 119 * MINUTE)
    assert len(used(daemon, NOW)) == 3
    poll(daemon, NOW + 120 * MINUTE, force=True)
    assert used(daemon, NOW) == [40, 41, 41, 41]
    first = daemon.usage.plans.history(OWN, "week", 14, NOW)["readings"][0]
    assert first == {"at": "2026-12-21T12:00:00Z", "used_pct": 40, "resets_at": "2026-12-27T16:00:00Z"}


def test_the_forecast_is_from_this_windows_last_day(daemon: Daemon, said: Said) -> None:
    said.week(10, "Dec 21, 11am (UTC)")
    poll(daemon, NOW - 2 * HOUR)  # the window before, though within the last day, says nothing of this one
    for hours, share in ((0, 40), (2, 44), (4, 48)):
        said.week(share)
        poll(daemon, NOW + hours * HOUR)
    week = plan(daemon, NOW + 4 * HOUR)["windows"][0]
    # 8 in four hours: the 52 left are gone in 26.
    assert week["run_out_at"] == "2026-12-22T18:00:00Z" and week["unused_pct"] == 0


def test_history_is_of_a_known_window_and_no_older_than_it_is_kept(daemon: Daemon, said: Said) -> None:
    daemon.usage.params.set("history_days", 7)
    for day, share in enumerate((10, 20, 30)):
        said.week(share)
        poll(daemon, NOW + timedelta(days=4 * day))
    end = NOW + timedelta(days=8)
    assert used(daemon, end, 1) == [30] and used(daemon, end, 10**9) == [20, 30]
    assert daemon.store.query("SELECT COUNT(*) AS n FROM usage_readings WHERE used_pct = 10")[0]["n"] == 0
    for source, window in ((OWN, "session"), ("plan:nobody", "week"), ("", "")):
        with pytest.raises(ApiError) as e:
            daemon.usage.plans.history(source, window, 14, end)
        assert e.value.error == "unknown_ref"


def test_the_plan_of_an_engines_next_call(daemon: Daemon, said: Said, tmp_path: Path) -> None:
    accounts = daemon.usage.accounts
    work = next(
        a["id"] for a in accounts.add({"label": "Work", "folder": str(tmp_path)}) if a["label"] == "Work"
    )
    poll(daemon)
    # Each account's plan is read from its own folder, the active one's or not.
    assert [c.env.get("CLAUDE_CONFIG_DIR") for c in said.calls if said.kind(c) == "claude"] == [
        None,
        str(tmp_path),
    ]
    plans = daemon.usage.plans
    first = plans.plan_for(daemon, "claude_code", NOW)
    assert first is not None and first["source"] == OWN
    accounts.use(work)
    second = plans.plan_for(daemon, "claude_code", NOW)
    assert second is not None and (second["source"], second["label"]) == (source_of(work), "Work")
    chatgpt = plans.plan_for(daemon, "codex", NOW)
    assert chatgpt is not None and chatgpt["source"] == CODEX
    assert plans.plan_for(daemon, "claude_api", NOW) is None


def test_an_account_removed_while_it_is_read_leaves_nothing(
    daemon: Daemon, said: Said, tmp_path: Path
) -> None:
    accounts = daemon.usage.accounts
    work = accounts.add({"label": "Work", "folder": str(tmp_path)})[1]["id"]

    def run(call: CliCall) -> CliResult:
        if said.kind(call) == "claude" and "CLAUDE_CONFIG_DIR" in call.env:
            accounts.remove(work)
        return said(call)

    accounts.programs.run = run
    poll(daemon)
    for table in ("usage_sources", "usage_readings"):
        assert source_of(work) not in str([tuple(r) for r in daemon.store.query(f"SELECT * FROM {table}")])


def test_a_row_that_does_not_read_shows_no_window(daemon: Daemon, said: Said) -> None:
    poll(daemon)
    for body in ("not json", "[]", '{"windows": [{"id": "week"}]}', '{"windows": 4}'):
        daemon.store.run("UPDATE usage_sources SET body = ?", (body,))
        assert plan(daemon)["windows"] == []


def test_what_the_person_set_decides_when_figures_are_old_and_what_a_pace_is_from(
    daemon: Daemon, said: Said
) -> None:
    params = daemon.usage.params
    for hours, share in ((0, 40), (2, 41), (4, 48)):
        said.week(share)
        poll(daemon, NOW + hours * HOUR)
    then = NOW + 4 * HOUR
    params.set("stale_rounds", 1)
    assert plan(daemon, then + 15 * MINUTE)["state"] == "ok"
    assert plan(daemon, then + 16 * MINUTE)["state"] == "stale"

    assert plan(daemon, then)["windows"][0]["run_out_at"] == "2026-12-22T18:00:00Z"  # 8 in four hours
    params.set("pace_recent_h", 2)
    assert plan(daemon, then)["windows"][0]["run_out_at"][:13] == "2026-12-22T06"  # 7 in two

    params.set("pace_after_pct", 20)  # 24 of 168 hours are gone
    week = plan(daemon, then)["windows"][0]
    assert week["pace"] == "unknown" and not {"run_out_at", "unused_pct"} & set(week)
