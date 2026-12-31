"""Asking Claude Code and Codex how much of the person's plan is used, through their own programs.

Measured on Claude Code 2.1.354 and codex-cli 0.177.4, 2026-12-21:

- `claude -p /usage` answers from a command of its own: no model call, no tokens, about 2 s. Its answer is
  prose, so only the lines known here are read. It must be handed over as a list: a shell rewrote `/usage`
  into a path, which is a prompt, and that is billed. So an answer that is not the command's own is refused,
  and one that took a model call is not asked for again by itself.
- `codex app-server` answers `account/rateLimits/read`. It drops the answer when its input is closed first (4
  of 4 runs), so `cli.stream_cli`, which closes it, cannot ask; `_converse` keeps it open until the answer.
  Signed out, it says "codex account authentication required to read rate limits".

Neither program is given a login or asked for one, and nothing here opens the files they keep theirs in.
What they print is never logged: it may name the person."""

from __future__ import annotations

import contextlib
import json
import logging
import math
import re
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal

from athena.contracts import VERSION
from athena.engine import PROGRAMS, EngineError, cli, codex
from athena.engine.claude_code import account_env
from athena.engine.cli import CallLimits, CliCall, CliResult, Runner, call_limits
from athena.usage.pace import SAME_RESET
from athena.voice.children import Tree

if TYPE_CHECKING:
    from athena.settings import Settings

log = logging.getLogger(__name__)

READ_S = 30.0  # one program's whole answer; about 2 s and 0.4 s measured
SESSION_S = 5 * 3600
WEEK_S = 7 * 86400
SHOWN_MAX = 60  # a plan's or a model's name, as a program says it

#: `no_answer` says nothing about the plan (it took too long, or did not start), so the last reading stands
#: until it is too old. The other two say the last reading can no longer be trusted.
FailKind = Literal["signed_out", "unreadable", "no_answer"]

CLAUDE_SIGNED_OUT = "Claude Code is not signed in with a Claude plan. Sign in, then refresh."
CLAUDE_UNREADABLE = "Claude Code answered in a way Athena does not know, so how much is used is not known."
CLAUDE_BILLED = (
    "Claude Code took the question for a prompt, which used a little of the plan. Athena will not ask again "
    "by herself. Update Athena or Claude Code, then refresh."
)
CLAUDE_SILENT = "Claude Code did not answer."
CODEX_SIGNED_OUT = "Codex is not signed in with a ChatGPT plan. Run `codex login`, then refresh."
CODEX_UNREADABLE = "Codex answered in a way Athena does not know, so how much is used is not known."
CODEX_SILENT = "Codex did not answer."


class ReadFailure(Exception):
    """A plan that could not be read. `reason` is plain words for the screen."""

    def __init__(self, kind: FailKind, reason: str, *, billed: bool = False) -> None:
        super().__init__(reason)
        self.kind: FailKind = kind
        self.reason = reason
        self.billed = billed


@dataclass(frozen=True)
class Window:
    id: str
    label: str
    used_pct: float
    length_s: int
    resets_at: datetime | None = None


@dataclass(frozen=True)
class Reading:
    windows: tuple[Window, ...]
    plan: str | None = None
    account: str | None = None  # whose plan it is, as the program names it; never kept as it is


class LocalOnly(threading.Event):
    """Set while local-only is on. A running call looks at it as it does at a Stop, so switching local-only on
    ends a program already asking, not only the next one."""

    def __init__(self, settings: Settings) -> None:
        super().__init__()
        self._settings = settings

    def is_set(self) -> bool:
        return self._settings.local_only()


def run_program(call: CliCall) -> CliResult:
    """The real runner: one program to its end, or Codex's server until it has answered."""
    return _converse(call) if call.argv[1:2] == ["app-server"] else cli.run_cli(call)


def open_console(call: CliCall, closed: Callable[[], None]) -> bool:
    """Starts a program in a console window of its own, where the person talks to it and Athena does not hear.
    `closed` is called once it ends. False where no such window can be opened."""
    if sys.platform != "win32":
        return False
    try:
        proc = subprocess.Popen(
            call.argv, env=call.env, cwd=call.cwd, creationflags=subprocess.CREATE_NEW_CONSOLE
        )
    except OSError:
        return False

    def wait() -> None:
        proc.wait()
        with contextlib.suppress(Exception):  # the daemon may be gone by then
            closed()

    threading.Thread(target=wait, name="usage-sign-in", daemon=True).start()
    return True


@dataclass
class Programs:
    """The one door to the programs. A test puts its own `run` and `launch` here and starts nothing."""

    run: Runner = run_program
    launch: Callable[[CliCall, Callable[[], None]], bool] = open_console

    def claude(self) -> str | None:
        return cli.which(PROGRAMS["claude_code"])

    def codex(self) -> str | None:
        return cli.which(PROGRAMS["codex"])


def claude_env(folder: Path | None) -> dict[str, str]:
    """Claude Code's environment for one account. None adds nothing: the computer's own account stays."""
    return account_env(_without_token(cli.child_env()), folder)


def codex_env() -> dict[str, str]:
    """Codex's environment, as its engine's runs get it."""
    return _without_token(codex.codex_env())


def _without_token(env: dict[str, str]) -> dict[str, str]:
    """Less the daemon's own token, which neither program has a use for."""
    return {k: v for k, v in env.items() if k.upper() != "ATHENA_TOKEN"}


def ask(
    run: Runner, argv: list[str], env: dict[str, str], stop: threading.Event, stdin: str = ""
) -> CliResult:
    """One short run in an empty folder. Raises EngineError when it did not start, took too long or was
    stopped by `stop`."""
    with (
        tempfile.TemporaryDirectory(prefix="athena-usage-", ignore_cleanup_errors=True) as tmp,
        call_limits(CallLimits(READ_S, stop)),
    ):
        try:
            return run(CliCall(argv, stdin, env, Path(tmp)))
        except OSError as e:
            raise EngineError("the program could not be started") from e


def first_object(lines: list[str]) -> dict[str, Any] | None:
    """The JSON object a program printed, whatever it wrote before or after it."""
    text = "\n".join(lines)
    start = text.find("{")
    if start < 0:
        return None
    try:
        found, _ = json.JSONDecoder().raw_decode(text, start)
    except ValueError:
        return None
    return found if isinstance(found, dict) else None


def name_of(value: object, most: int = SHOWN_MAX) -> str | None:
    """A name a program said, fit to keep: None when it is not one."""
    if not isinstance(value, str) or not value.strip() or not value.isprintable():
        return None
    return value.strip()[:most]


def window_label(ident: str) -> str:
    """Plain words for a window, from its id."""
    if ident.startswith("week:"):
        return f"This week on {ident.removeprefix('week:').capitalize()}"
    if ident.startswith("window:"):
        return f"Each {_length(int(ident.removeprefix('window:')))}"
    return {"session": "This session", "week": "This week"}[ident]


# --- Claude -----------------------------------------------------------------------------------------------


def claude_argv(program: str) -> list[str]:
    return [
        program,
        "-p",
        "/usage",
        "--output-format",
        "json",
        "--tools",
        "",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--no-session-persistence",
    ]


def read_claude(
    run: Runner, program: str, folder: Path | None, stop: threading.Event, now: datetime
) -> Reading:
    env = claude_env(folder) | {"TZ": "UTC"}  # it then names its resets in UTC, and says so
    try:
        done = ask(run, claude_argv(program), env, stop)
    except EngineError:
        raise ReadFailure("no_answer", CLAUDE_SILENT) from None
    return parse_claude(first_object(done.stdout), now)


def parse_claude(answer: dict[str, Any] | None, now: datetime) -> Reading:
    if answer is None:
        raise ReadFailure("unreadable", CLAUDE_UNREADABLE)
    turns = answer.get("num_turns")
    if isinstance(turns, int) and turns > 0:
        log.warning("Claude Code answered /usage with a model call; that plan is not asked again by itself")
        raise ReadFailure("unreadable", CLAUDE_BILLED, billed=True)
    text = answer.get("result")
    if (
        answer.get("local_command") != "usage"
        or turns != 0
        or answer.get("is_error")
        or not isinstance(text, str)
    ):
        raise ReadFailure("unreadable", CLAUDE_UNREADABLE)
    windows: dict[str, Window] = {}
    for line in text.splitlines():
        window = _claude_line(line, now)
        if window is not None:
            windows.setdefault(window.id, window)
    if windows:
        return Reading(tuple(windows.values()))
    if "using your subscription" not in text.lower():
        raise ReadFailure("signed_out", CLAUDE_SIGNED_OUT)
    raise ReadFailure("unreadable", CLAUDE_UNREADABLE)


_LINE = re.compile(r"Current (session|week)(?: \(([^)]+)\))?: (\d+(?:\.\d+)?)% used\b(.*)", re.ASCII)
_RESET = re.compile(
    r"\bresets (?:([A-Z][a-z]{2}) (\d{1,2}),? (?:at )?)?(\d{1,2})(?::(\d{2}))?(am|pm) \((?:Etc/)?UTC\)",
    re.ASCII,
)
#: Not `strptime`, which reads month names in the computer's language.
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def _claude_line(line: str, now: datetime) -> Window | None:
    found = _LINE.match(line.strip())
    if found is None:
        return None
    kind, of, used, rest = found.groups()
    pct = min(100.0, float(used))
    if kind == "session":
        return Window("session", "This session", pct, SESSION_S, _reset(rest, now, SESSION_S))
    resets_at = _reset(rest, now, WEEK_S)
    if of is None or of.lower() == "all models":
        return Window("week", "This week", pct, WEEK_S, resets_at)
    model = name_of(of.removesuffix(" only"))
    if model is None:
        return None
    return Window(f"week:{model.lower()}", f"This week on {model}", pct, WEEK_S, resets_at)


def _reset(text: str, now: datetime, length_s: int) -> datetime | None:
    """The reset a line names. It has no year, and a time alone has no day, so the nearest one that is not
    past is meant. One a few minutes past is still the one meant: the program rounds. None for another zone,
    which this computer may have no table for, and for one further off than the window is long."""
    found = _RESET.search(text)
    if found is None:
        return None
    month, day, hour, minute, half = found.groups()
    if not 1 <= int(hour) <= 12 or (month is not None and month not in _MONTHS):
        return None
    hours, minutes = int(hour) % 12 + (12 if half == "pm" else 0), int(minute or 0)
    today = now.astimezone(UTC).replace(second=0, microsecond=0)
    candidates: list[datetime] = []
    with contextlib.suppress(ValueError):  # a minute of 75
        if month is None:
            candidates = [(today + timedelta(days=n)).replace(hour=hours, minute=minutes) for n in (-1, 0, 1)]
        else:
            for year in (today.year - 1, today.year, today.year + 1):
                with contextlib.suppress(ValueError):  # Feb 29 in a year without one
                    candidates.append(
                        datetime(year, _MONTHS.index(month) + 1, int(day), hours, minutes, tzinfo=UTC)
                    )
    meant = next((c for c in candidates if c >= now - SAME_RESET), None)
    if meant is None or meant > now + timedelta(seconds=length_s) + SAME_RESET:
        return None
    return meant


# --- Codex ------------------------------------------------------------------------------------------------

_ASKED = 2  # the id of the question; the first is the greeting


def codex_argv(program: str) -> list[str]:
    return [program, "app-server"]


def _question() -> str:
    messages: list[dict[str, Any]] = [
        {
            "id": 1,
            "method": "initialize",
            "params": {"clientInfo": {"name": "athena", "version": VERSION}},
        },
        {"method": "initialized"},
        {"id": _ASKED, "method": "account/rateLimits/read"},
    ]
    return "".join(json.dumps(m) + "\n" for m in messages)


def _answer(line: str) -> dict[str, Any] | None:
    try:
        message = json.loads(line)
    except ValueError:
        return None
    if not isinstance(message, dict) or message.get("id") != _ASKED or "method" in message:
        return None
    return message


def _converse(call: CliCall) -> CliResult:
    """Codex's server, asked and ended: its input stays open until the answer came, then the whole tree goes,
    also at the time limit and on a stop."""
    limits = cli.current_limits()
    proc, job = cli.start(
        call.argv,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        env=call.env,
        cwd=call.cwd,
        creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
        start_new_session=sys.platform != "win32",
    )
    tree = Tree(proc, job)
    done = threading.Event()
    late = threading.Event()
    deadline = time.monotonic() + (limits.timeout_s or READ_S)

    def watch() -> None:
        while not done.wait(cli.WATCH_S):
            if (limits.cancel is not None and limits.cancel.is_set()) or time.monotonic() >= deadline:
                late.set()
                tree.end()
                return

    watcher = threading.Thread(target=watch, name="usage-codex", daemon=True)
    watcher.start()
    lines: list[str] = []
    try:
        assert proc.stdin is not None and proc.stdout is not None
        with contextlib.suppress(OSError, ValueError):  # it ended, or was ended: what came is all there is
            proc.stdin.write((call.stdin or "").encode("utf-8"))
            proc.stdin.flush()
            for raw in proc.stdout:
                lines.append(raw.decode("utf-8", "replace"))
                if _answer(lines[-1]) is not None:
                    break
    finally:
        done.set()
        watcher.join()
        tree.end()
    if late.is_set() and not any(_answer(x) for x in lines):
        raise EngineError("Codex took too long, or was stopped")
    return CliResult(lines, "", proc.returncode or 0)


def read_codex(run: Runner, program: str, stop: threading.Event) -> Reading:
    try:
        done = ask(run, codex_argv(program), codex_env(), stop, _question())
    except EngineError:
        raise ReadFailure("no_answer", CODEX_SILENT) from None
    return parse_codex(next((a for a in map(_answer, done.stdout) if a is not None), None))


def parse_codex(answer: dict[str, Any] | None) -> Reading:
    if answer is None:
        raise ReadFailure("unreadable", CODEX_UNREADABLE)
    error = answer.get("error")
    if error is not None:
        said = str(error.get("message", "")).lower() if isinstance(error, dict) else ""
        if "authentication" in said or "not logged in" in said:
            raise ReadFailure("signed_out", CODEX_SIGNED_OUT)
        raise ReadFailure("unreadable", CODEX_UNREADABLE)
    result = answer.get("result")
    limits = result.get("rateLimits") if isinstance(result, dict) else None
    if not isinstance(limits, dict):
        raise ReadFailure("unreadable", CODEX_UNREADABLE)
    windows: dict[str, Window] = {}
    for place in ("primary", "secondary"):  # which is which differs by plan: its length says
        window = _codex_window(limits.get(place))
        if window is not None:
            windows.setdefault(window.id, window)
    if not windows:
        raise ReadFailure("unreadable", CODEX_UNREADABLE)
    account = name_of(result.get("accountId")) if isinstance(result, dict) else None
    return Reading(tuple(windows.values()), name_of(limits.get("planType")), account)


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        return None
    return float(value)


def _codex_window(raw: object) -> Window | None:
    if not isinstance(raw, dict):
        return None
    used, minutes, resets = (_number(raw.get(k)) for k in ("usedPercent", "windowDurationMins", "resetsAt"))
    if used is None or used < 0 or minutes is None or minutes < 1:
        return None
    resets_at: datetime | None = None
    if resets is not None:
        with contextlib.suppress(OverflowError, ValueError, OSError):
            resets_at = datetime.fromtimestamp(resets, UTC)
    mins = int(minutes)
    ident = {300: "session", 10080: "week"}.get(mins, f"window:{mins}")
    return Window(ident, window_label(ident), min(100.0, used), mins * 60, resets_at)


def _length(minutes: int) -> str:
    for size, word in ((1440, "days"), (60, "hours")):
        if minutes % size == 0:
            return f"{minutes // size} {word}"
    return f"{minutes} minutes"
