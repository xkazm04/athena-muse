"""Reading a plan from what the programs really answer (ADR 0071): the captures in tests/fixtures, varied by
code. No provider's program is started; the one real child here is a Python stand-in for Codex's server."""

from __future__ import annotations

import copy
import json
import logging
import sys
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

from athena.engine import EngineError
from athena.engine.cli import CallLimits, CliCall, CliResult, call_limits, child_env
from athena.usage import readers
from athena.usage.readers import ReadFailure, Reading, parse_claude, parse_codex

FIXTURES = Path(__file__).parent / "fixtures"
CLAUDE: dict[str, Any] = json.loads((FIXTURES / "usage_claude.json").read_text(encoding="utf-8"))
SIGNED_OUT: dict[str, Any] = json.loads(
    (FIXTURES / "usage_claude_signed_out.json").read_text(encoding="utf-8")
)
CODEX: dict[str, Any] = json.loads((FIXTURES / "usage_codex.json").read_text(encoding="utf-8"))
NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
RESET = datetime(2026, 12, 27, 16, 0, tzinfo=UTC)
SUBSCRIBED = "You are currently using your subscription to power your Claude Code usage\n\n"


def said(line: str, now: datetime = NOW) -> Reading:
    return parse_claude(CLAUDE | {"result": SUBSCRIBED + line}, now)


def reset_of(text: str, now: datetime = NOW, *, session: bool = False) -> datetime | None:
    line = (
        f"Current session: 12% used · resets {text}"
        if session
        else f"Current week (all models): 12% used · {text}"
    )
    (window,) = said(line, now).windows
    assert window.used_pct == 12  # whatever became of its reset
    return window.resets_at


def failure(answer: dict[str, Any] | None) -> ReadFailure:
    with pytest.raises(ReadFailure) as e:
        parse_claude(answer, NOW)
    return e.value


def test_the_real_claude_answer() -> None:
    week, model = parse_claude(CLAUDE, NOW).windows
    assert (week.id, week.used_pct, week.length_s, week.resets_at) == ("week", 42, 604800, RESET)
    assert (model.id, model.used_pct, model.length_s, model.resets_at) == ("week:fable", 17, 604800, RESET)


def test_signed_out_is_said_and_never_nothing_used() -> None:
    assert failure(SIGNED_OUT).kind == "signed_out"
    # On the plan, but with no line known here: the plan is there and its use is not known.
    assert failure(CLAUDE | {"result": SUBSCRIBED + "Usage could not be loaded"}).kind == "unreadable"


def test_an_answer_that_is_not_the_commands_own_is_refused(caplog: pytest.LogCaptureFixture) -> None:
    without = {k: v for k, v in CLAUDE.items() if k != "num_turns"}
    for bad in (
        None,
        without,
        CLAUDE | {"local_command": "cost"},
        CLAUDE | {"is_error": True},
        CLAUDE | {"result": None},
        {k: v for k, v in CLAUDE.items() if k != "local_command"},
    ):
        why = failure(bad)
        assert why.kind == "unreadable" and not why.billed
    assert not caplog.records
    with caplog.at_level(logging.WARNING):
        billed = failure(CLAUDE | {"num_turns": 1})
    assert billed.kind == "unreadable" and billed.billed and len(caplog.records) == 1


def test_a_session_line_and_its_time_alone() -> None:
    (window,) = said("Current session: 12% used · resets 3pm (UTC)").windows
    assert (window.id, window.used_pct, window.length_s) == ("session", 12, 18000)
    assert window.resets_at == datetime(2026, 12, 21, 15, 0, tzinfo=UTC)
    assert reset_of("3:30pm (UTC)", session=True) == datetime(2026, 12, 21, 15, 30, tzinfo=UTC)
    late = datetime(2026, 12, 21, 22, 30, tzinfo=UTC)
    assert reset_of("1am (UTC)", late, session=True) == datetime(2026, 12, 22, 1, 0, tzinfo=UTC)
    assert reset_of("12am (UTC)", late, session=True) == datetime(2026, 12, 22, 0, 0, tzinfo=UTC)
    # A few minutes past, also across midnight, is the reset that just was, not tomorrow's.
    just = datetime(2026, 12, 22, 0, 4, tzinfo=UTC)
    assert reset_of("12am (UTC)", just, session=True) == datetime(2026, 12, 22, 0, 0, tzinfo=UTC)
    assert reset_of("11:58pm (UTC)", just, session=True) == datetime(2026, 12, 21, 23, 58, tzinfo=UTC)


def test_a_date_has_no_year() -> None:
    assert reset_of("day 2 of 7 · resets Dec 27, 4pm (UTC)") == RESET
    turn = datetime(2026, 12, 30, 9, 0, tzinfo=UTC)
    assert reset_of("resets Jan 3, 12pm (UTC)", turn) == datetime(2027, 1, 3, 12, 0, tzinfo=UTC)
    past = datetime(2027, 1, 1, 0, 5, tzinfo=UTC)
    assert reset_of("resets Dec 31, 11:58pm (UTC)", past) == datetime(2026, 12, 31, 23, 58, tzinfo=UTC)
    # Further off than a week is long: it is not next year's that was meant, so it is not known.
    assert reset_of("resets Dec 20, 4pm (UTC)") is None


@pytest.mark.parametrize(
    "text",
    [
        "resets Dec 27, 5pm (Europe/Prague)",
        "resets Dec 27, 5pm",
        "resets Dec 27, 13pm (UTC)",
        "resets Dec 27, 4:75pm (UTC)",
        "resets Feb 30, 4pm (UTC)",
        "resets Dez 27, 4pm (UTC)",
        "resets soon",
        "",
    ],
)
def test_a_reset_that_cannot_be_told_keeps_the_percentage(text: str) -> None:
    assert reset_of(text) is None


def test_other_lines_are_ignored_and_a_share_stays_within_100() -> None:
    lines = "Last 24h: 90% used\nCurrent month: 5% used\nCurrent week (Sonnet only): 104% used"
    (window,) = said(lines).windows
    assert (window.id, window.used_pct) == ("week:sonnet", 100)


def codex(**limits: Any) -> dict[str, Any]:
    answer = copy.deepcopy(CODEX)
    answer["result"]["rateLimits"].update(limits)
    return answer


def test_the_real_codex_answer_is_a_week_by_its_length_not_its_place() -> None:
    reading = parse_codex(CODEX)
    (week,) = reading.windows
    assert (week.id, week.used_pct, week.length_s) == ("week", 42, 604800)
    assert week.resets_at == datetime.fromtimestamp(1798322358, UTC)
    assert reading.plan == "promax"
    primary = CODEX["result"]["rateLimits"]["primary"]
    session = {"usedPercent": 7, "windowDurationMins": 300, "resetsAt": 1797870000}
    month = {"usedPercent": 1.5, "windowDurationMins": 43200, "resetsAt": None}
    assert [w.id for w in parse_codex(codex(primary=session, secondary=primary)).windows] == [
        "session",
        "week",
    ]
    assert [w.id for w in parse_codex(codex(primary=primary, secondary=session)).windows] == [
        "week",
        "session",
    ]
    (other,) = parse_codex(codex(primary=None, secondary=month)).windows
    assert (other.id, other.label, other.resets_at) == ("window:43200", "Each 30 days", None)


@pytest.mark.parametrize(
    ("answer", "kind"),
    [
        (
            {"id": 2, "error": {"message": "codex account authentication required to read rate limits"}},
            "signed_out",
        ),
        ({"id": 2, "error": {"message": "failed to fetch codex rate limits"}}, "unreadable"),
        ({"id": 2, "error": "no"}, "unreadable"),
        ({"id": 2, "result": {}}, "unreadable"),
        (None, "unreadable"),
        (codex(primary=None), "unreadable"),
        (codex(primary={"usedPercent": None, "windowDurationMins": 300}), "unreadable"),
        (codex(primary={"usedPercent": 4, "windowDurationMins": None}), "unreadable"),
    ],
)
def test_a_codex_answer_that_says_no_use(answer: dict[str, Any] | None, kind: str) -> None:
    with pytest.raises(ReadFailure) as e:
        parse_codex(answer)
    assert e.value.kind == kind


def test_what_each_program_is_started_with(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "a-key")
    monkeypatch.setenv("OPENAI_BASE_URL", "http://127.0.0.1:1")
    monkeypatch.setenv("ATHENA_TOKEN", "the-daemons")
    calls: list[CliCall] = []

    def run(call: CliCall) -> CliResult:
        assert call.cwd.is_dir() and not any(call.cwd.iterdir())
        calls.append(call)
        answer = CODEX if "app-server" in call.argv else CLAUDE
        return CliResult(["a warning", json.dumps(answer)], "", 0)

    stop = threading.Event()
    assert readers.read_claude(run, "claude", None, stop, NOW).windows
    assert readers.read_claude(run, "claude", tmp_path, stop, NOW).windows
    assert readers.read_codex(run, "codex", stop).plan == "promax"
    own, folder, server = calls
    assert own.argv[1:3] == ["-p", "/usage"] and own.argv[own.argv.index("--tools") + 1] == ""
    assert own.env["TZ"] == "UTC" and "CLAUDE_CONFIG_DIR" not in own.env and not own.stdin
    assert folder.env["CLAUDE_CONFIG_DIR"] == str(tmp_path)
    asked = [json.loads(line) for line in (server.stdin or "").splitlines()]
    assert [m["method"] for m in asked] == ["initialize", "initialized", "account/rateLimits/read"]
    assert set(asked[0]["params"]["clientInfo"]) == {"name", "version"}
    for call in calls:
        assert not {"ANTHROPIC_API_KEY", "ATHENA_TOKEN"} & set(call.env)
    assert "OPENAI_BASE_URL" not in server.env


def test_a_program_that_does_not_answer_says_nothing_of_the_plan() -> None:
    def slow(_: CliCall) -> CliResult:
        raise EngineError("The model took longer than 30 seconds and was stopped")

    def absent(_: CliCall) -> CliResult:
        raise PermissionError("no")

    for run in (slow, absent):
        with pytest.raises(ReadFailure) as a:
            readers.read_claude(run, "claude", None, threading.Event(), NOW)
        with pytest.raises(ReadFailure) as b:
            readers.read_codex(run, "codex", threading.Event())
        assert a.value.kind == b.value.kind == "no_answer"


#: Codex's server as measured: it answers only while its input is open, and does not end by itself.
STAND_IN = """
import json, subprocess, sys, threading, time
child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(20)'])
closed = threading.Event()
def read():
    for line in sys.stdin:
        asked = json.loads(line)
        if asked.get('id') == 2 and MODE == 'answers':
            threading.Timer(0.3, reply).start()
    closed.set()
def reply():
    if not closed.is_set():
        print(json.dumps({'method': 'account/updated', 'id': 2}), flush=True)
        print(json.dumps({'id': 2, 'result': {}}), flush=True)
threading.Thread(target=read, daemon=True).start()
time.sleep(20)
"""


def converse(mode: str, tmp_path: Path, limits: CallLimits) -> tuple[CliResult, float]:
    program = f"MODE = {mode!r}\n{STAND_IN}"
    call = CliCall([sys.executable, "-c", program], readers._question(), child_env(), tmp_path)
    started = time.monotonic()
    with call_limits(limits):
        try:
            done = readers._converse(call)
        except EngineError:
            done = CliResult([], "", -1)
    return done, time.monotonic() - started


def test_the_server_is_heard_with_its_input_open_and_then_ended(tmp_path: Path) -> None:
    done, took = converse("answers", tmp_path, CallLimits(15))
    assert json.loads(done.stdout[-1]) == {"id": 2, "result": {}}
    # Its child holds the pipe and would for 20 s: closing it that soon means the child was ended too.
    assert took < 12


def test_a_server_that_does_not_answer_is_ended_at_the_limit_and_on_a_stop(tmp_path: Path) -> None:
    done, took = converse("silent", tmp_path, CallLimits(0.5))
    assert done.code == -1 and took < 12
    stop = threading.Event()
    threading.Timer(0.5, stop.set).start()
    done, took = converse("silent", tmp_path, CallLimits(15, stop))
    assert done.code == -1 and took < 12


def test_no_file_here_names_the_file_a_login_is_kept_in() -> None:
    files = list(Path(readers.__file__).parent.glob("*.py"))
    assert len(files) > 5
    for file in files:
        text = file.read_text(encoding="utf-8")
        assert ".credentials" + ".json" not in text and "auth" + ".json" not in text, file.name
