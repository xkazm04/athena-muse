"""What the CLI engines share: one subprocess call per model call, behind a seam tests replace.

A CLI engine has no function-calling API, so tools travel as op lines (see oplines.py). A reply whose
OP lines could not all be read is handled in two ways: when it still made at least one call, the notes
ride along into the next call's prompt as tool results; when it made none (the turn would end with the
person told something was done that was not), the engine asks once more, at once, with the notes.
"""

from __future__ import annotations

import contextvars
import ctypes
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager, nullcontext, suppress
from dataclasses import dataclass, replace
from pathlib import Path
from typing import IO, Any
from urllib.parse import urlsplit

from athena.codes import Said, said
from athena.contracts import EngineId, Phrase, Probe
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.oplines import parse_reply

CLI_TIMEOUT_S = 300.0
#: The words a model call ends with when the person pressed Stop.
STOPPED = "You stopped her."
#: How often a running call looks at its limit and its Stop.
WATCH_S = 0.1
#: Addresses a search brings that are no page: Athena reads pages alone, and trying one uses up a reading.
DOCUMENTS = (".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".zip")
#: Keys a child process never inherits: each would move a run off the person's plan, and no CLI needs
#: another's.
STRIPPED_KEYS = (
    "ANTHROPIC_API_KEY",
    "META_API_KEY",
    "OPENAI_API_KEY",
    "CODEX_API_KEY",
    "ANTHROPIC_ADMIN_KEY",
    "OPENAI_ADMIN_KEY",
    # makers Athena does not run: no child of hers has a use for their keys
    "XAI_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "LEONARDO_API_KEY",
)


def is_document(url: str) -> bool:
    """Whether an address says of itself that it is a document to download, not a page."""
    try:
        return urlsplit(url).path.rstrip("/").lower().endswith(DOCUMENTS)
    except ValueError:
        return False


class Ended(EngineError):
    """A call ended by a Stop or its time limit, with the code of those words."""

    def __init__(self, reason: str, code: Phrase | None = None) -> None:
        super().__init__(reason)
        self.code = code


class Stop(threading.Event):
    """A Stop that can say why it was set, when it was not the person who pressed it."""

    why: Said | None = None


@dataclass(frozen=True)
class CallLimits:
    """What ends a model call early: a wall clock (None: none at all) and a Stop."""

    timeout_s: float | None = CLI_TIMEOUT_S
    cancel: threading.Event | None = None
    #: When the clock runs out (`time.monotonic`), fixed once a call starts (`started`), so its retries
    #: share one clock.
    deadline: float | None = None
    #: The limit is the person's `answer_max_s`: its end names that setting.
    named: bool = False
    #: The Stops of the work these limits are set inside: they end this call too (`call_limits`).
    outer: tuple[threading.Event, ...] = ()

    def pressed(self) -> bool:
        return self.stopped() is not None

    def stopped(self) -> Ended | None:
        """What a Stop ends the call with, in its own words when it has any; None while none is set."""
        for stop in (*self.outer, self.cancel):
            if stop is not None and stop.is_set():
                why = stop.why if isinstance(stop, Stop) else None
                return Ended(STOPPED) if why is None else Ended(why.text, why.code)
        return None

    def started(self) -> CallLimits:
        if self.timeout_s is None or self.deadline is not None:
            return self
        return replace(self, deadline=time.monotonic() + self.timeout_s)

    def left(self) -> float | None:
        """Seconds of the clock left; None when it has none or has not started."""
        return None if self.deadline is None else self.deadline - time.monotonic()

    def ended(self) -> Ended | None:
        """Why the call ends now; None while it may go on."""
        if (stopped := self.stopped()) is not None:
            return stopped
        left = self.left()
        if left is None or left > 0:
            return None
        if self.named:
            words = said("engines.time_limit", seconds=int(self.timeout_s or 0))
            return Ended(words.text, words.code)
        return Ended(f"The model took longer than {self.timeout_s or 0:g} seconds and was stopped")

    def check(self) -> None:
        if (end := self.ended()) is not None:
            raise end


#: The limits of the calls made on this thread; unset means the default (CLI_TIMEOUT_S, no Stop), read
#: when the call starts, so every caller that never sets them (chat, twins) is unchanged.
_LIMITS: contextvars.ContextVar[CallLimits | None] = contextvars.ContextVar(
    "athena_call_limits", default=None
)


def current_limits() -> CallLimits:
    set_ = _LIMITS.get()
    return set_ if set_ is not None else CallLimits(CLI_TIMEOUT_S, None)


@contextmanager
def call_limits(limits: CallLimits) -> Iterator[None]:
    """Every model call made inside runs under `limits`. A Stop
    already set around them still holds: a turn's Stop ends the calls a reply in threads makes under its
    own (needs/threads.py)."""
    around = _LIMITS.get()
    if around is not None and around.cancel is not None and around.cancel is not limits.cancel:
        limits = replace(limits, outer=(*around.outer, around.cancel))
    token = _LIMITS.set(limits)
    try:
        yield
    finally:
        _LIMITS.reset(token)


def under[T](items: Iterable[T], limits: CallLimits | None = None) -> Iterator[T]:
    """One call's answer read under `limits` (the thread's own when None), its clock started at the first
    step. Each step runs inside them and none of them stays set between steps, so it is safe in a
    generator; a call whose Stop is already pressed never starts."""
    held = (limits or current_limits()).started()
    iterator = iter(items)
    try:
        with call_limits(held):
            held.check()
        while True:
            with call_limits(held):
                try:
                    item = next(iterator)
                except StopIteration:
                    return
            yield item
    finally:
        close = getattr(iterator, "close", None)
        if callable(close):
            with call_limits(held):
                close()


def watched[T](lines: Iterable[T]) -> Iterator[T]:
    """`lines` already received are not read on past a Stop or the time limit."""
    for line in lines:
        current_limits().check()
        yield line


def pause(seconds: float, wait: Callable[[float], None] | None = None) -> None:
    """A retry's wait, ended by a Stop or the time limit. `wait` replaces the sleep (tests)."""
    limits = current_limits()
    limits.check()
    if wait is not None:
        wait(seconds)
    else:
        until = time.monotonic() + seconds
        while (rest := until - time.monotonic()) > 0:
            time.sleep(min(WATCH_S, rest))
            limits.check()
    limits.check()


#: Who takes what a provider has reported of the call being read on this thread (its spend hold).
_REPORT: contextvars.ContextVar[Callable[[Usage], None] | None] = contextvars.ContextVar(
    "athena_call_report", default=None
)


@contextmanager
def reporting(sink: Callable[[Usage], None]) -> Iterator[None]:
    token = _REPORT.set(sink)
    try:
        yield
    finally:
        _REPORT.reset(token)


def report(usage: Usage) -> None:
    """What the provider has reported so far, so it is booked however the call ends (ADR NEXT-p). The
    latest one stands; a finished call's `Usage` replaces it."""
    if (sink := _REPORT.get()) is not None:
        sink(usage)


class Spent(EngineError):
    """A program's error result that reported what the call used before it failed."""

    def __init__(self, reason: str, usage: Usage | None) -> None:
        super().__init__(reason)
        self.usage = usage


def stopped() -> bool:
    """Whether the person pressed Stop on the work running on this thread."""
    return current_limits().pressed()


def check_stopped() -> None:
    """Raises EngineError(STOPPED), or the Stop's own words, once it is set: a call not yet started never
    starts."""
    if (end := current_limits().stopped()) is not None:
        raise end


#: CreateProcess: the program is there, and its first step waits for `let_run`.
CREATE_SUSPENDED = 0x00000004


class _Job:
    """A Windows job holding one process and everything it starts from then on, so the whole tree ends in
    one step. `taskkill /T` lists the tree first and kills it after, and misses a child started between
    the two: 14 to 31 of 80 calls stopped while starting a child (measured 2026-12-21, 20 at once).

    What the process started before it was put in here is outside, and `end` does not reach it: `start` makes
    the job while the program is still suspended, so there is no such child."""

    def __init__(self, proc: subprocess.Popen[Any]) -> None:
        self._handle: int | None = None
        if sys.platform != "win32":
            return
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.CreateJobObjectW.restype = ctypes.c_void_p
        kernel32.CreateJobObjectW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p]
        kernel32.AssignProcessToJobObject.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        kernel32.TerminateJobObject.argtypes = [ctypes.c_void_p, ctypes.c_uint]
        kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
        self._kernel32 = kernel32
        handle = kernel32.CreateJobObjectW(None, None)
        if not handle:
            return
        if kernel32.AssignProcessToJobObject(handle, int(proc._handle)):  # type: ignore[attr-defined]
            self._handle = handle
        else:  # it ended already, or may not be held: `kill_tree` falls back on taskkill
            kernel32.CloseHandle(handle)

    def end(self) -> bool:
        """Ends everything in the job; False when there is no job to end."""
        return self._handle is not None and bool(self._kernel32.TerminateJobObject(self._handle, 1))

    def close(self) -> None:
        if self._handle is not None:
            self._kernel32.CloseHandle(self._handle)
            self._handle = None


class NotLetRun(OSError):
    """The program was made, but Windows did not let it take its first step. It is ended."""


def let_run(proc: subprocess.Popen[Any]) -> bool:
    """Lets a program started with CREATE_SUSPENDED run; False when Windows refuses.

    ResumeThread needs the main thread's handle, which Popen has closed, and finding the thread again takes a
    list of every thread on the computer. This one call works on the process handle Popen keeps. Microsoft
    does not document it, so a Windows without it counts as a refusal."""
    if sys.platform != "win32":
        return True
    resume = getattr(ctypes.WinDLL("ntdll"), "NtResumeProcess", None)
    if resume is None:
        return False
    resume.argtypes = [ctypes.c_void_p]
    return bool(resume(int(proc._handle)) == 0)  # type: ignore[attr-defined]


def start(argv: list[str], *, creationflags: int = 0, **how: Any) -> tuple[subprocess.Popen[Any], _Job]:
    """Starts a program and the job that ends it with all it starts; `how` is Popen's. On Windows it is put
    in the job before its first step. One that cannot be put there runs all the same, and `kill_tree` falls
    back on taskkill. Raises what Popen raises, and NotLetRun."""
    if sys.platform == "win32":
        creationflags |= CREATE_SUSPENDED
    proc: subprocess.Popen[Any] = subprocess.Popen(argv, creationflags=creationflags, **how)
    job: _Job | None = None
    try:
        job = _Job(proc)
        if not let_run(proc):
            raise NotLetRun("the program could not be let run")
    except BaseException:  # whatever it was: a suspended program would stay for ever
        with suppress(OSError, subprocess.TimeoutExpired):
            proc.kill()
            proc.wait(timeout=10)
        for pipe in (proc.stdin, proc.stdout, proc.stderr):
            if pipe is not None:
                pipe.close()
        if job is not None:
            job.close()
        raise
    return proc, job


def kill_tree(proc: subprocess.Popen[Any], job: _Job) -> None:
    """Ends the process and everything it started (a CLI wrapper runs the model in a child)."""
    if job.end():
        return
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
            capture_output=True,
            check=False,
        )
    if proc.poll() is None:
        proc.kill()


class _Watch:
    """Watches one running process against its limits; kills its tree at the wall clock or on Stop."""

    def __init__(self, proc: subprocess.Popen[str], job: _Job, limits: CallLimits) -> None:
        self._proc = proc
        self._limits = limits
        self._done = threading.Event()
        self._job = job
        self.why: Ended | None = None
        self._thread = threading.Thread(target=self._watch, name="cli-watch", daemon=True)

    def __enter__(self) -> _Watch:
        self._thread.start()
        return self

    def __exit__(self, *_: object) -> None:
        self._done.set()
        self._thread.join()
        self._job.close()

    def end(self) -> None:
        kill_tree(self._proc, self._job)

    def _watch(self) -> None:
        limits = self._limits.started()
        while not self._done.wait(WATCH_S):
            if (end := limits.ended()) is None:
                continue
            self.why = end
            self.end()
            return

    def raise_if_stopped(self) -> None:
        if self.why is not None:
            raise self.why


@dataclass(frozen=True)
class CliCall:
    argv: list[str]
    stdin: str | None
    env: dict[str, str]
    cwd: Path
    #: Where `stream_cli` leaves what the program wrote to stderr; None drops it.
    errors: Path | None = None


@dataclass(frozen=True)
class CliResult:
    stdout: list[str]
    stderr: str
    code: int


Runner = Callable[[CliCall], CliResult]


def _start(call: CliCall, stderr: int | IO[bytes]) -> tuple[subprocess.Popen[str], _Job]:
    """The call's program, started with pipes for its words, or the plain reason it could not be."""
    name = Path(call.argv[0]).name
    try:
        return start(
            call.argv,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=stderr,
            env=call.env,
            cwd=call.cwd,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
    except FileNotFoundError as e:
        raise EngineError(f"Could not start {name}; is it installed?") from e
    except NotLetRun as e:
        raise EngineError(f"Windows did not let {name} run, so it was ended. Try again.") from e


def run_cli(call: CliCall) -> CliResult:
    """The real runner. Plain-words errors for a missing program, a run past its limit and a Stop."""
    limits = current_limits()
    check_stopped()
    proc, job = _start(call, subprocess.PIPE)
    with _Watch(proc, job, limits) as watch:
        stdout, stderr = proc.communicate(call.stdin)
    watch.raise_if_stopped()
    return CliResult(stdout.splitlines(), stderr or "", proc.returncode)


#: Runs one CLI call and hands back its stdout line by line as it comes (an engine with tools on).
Streamer = Callable[[CliCall], Iterator[str]]


def stream_cli(call: CliCall) -> Iterator[str]:
    """The real streamer: stdout lines as they arrive; the run is stopped at its limit (CLI_TIMEOUT_S
    unless a job set another) or on Stop, and says so. Its stderr goes to `call.errors` when the call
    names a file, else nowhere: the final line says how it ended."""
    limits = current_limits()
    check_stopped()
    with call.errors.open("wb") if call.errors is not None else nullcontext() as errors:
        yield from _stream(call, limits, errors)


def _stream(call: CliCall, limits: CallLimits, errors: IO[bytes] | None) -> Iterator[str]:
    proc, job = _start(call, errors if errors is not None else subprocess.DEVNULL)
    with _Watch(proc, job, limits) as watch:
        try:
            assert proc.stdin is not None and proc.stdout is not None
            proc.stdin.write(call.stdin or "")
            proc.stdin.close()
            yield from (line.rstrip("\n") for line in proc.stdout)
            proc.wait()
        finally:
            if proc.poll() is None:
                watch.end()
                proc.wait()
    watch.raise_if_stopped()


def child_env() -> dict[str, str]:
    env = dict(os.environ)
    for name in STRIPPED_KEYS:
        env.pop(name, None)
    return env


#: How long a looked-up program is taken as it was found. One look walks every folder of PATH, and
#: Settings asks for each program several times a read.
FOUND_S = 10.0
_found: dict[tuple[str, str], tuple[float, str | None]] = {}


def which(program: str) -> str | None:
    """The program's full path (on Windows this finds a `.cmd` shim too), looked up at most once in
    `FOUND_S` for one PATH. A path that is gone is looked up again at once, and so is every program after
    `look_again`."""
    asked = (program, os.environ.get("PATH", ""))
    kept = _found.get(asked)
    if (
        kept is not None
        and time.monotonic() - kept[0] < FOUND_S
        and (kept[1] is None or os.path.exists(kept[1]))
    ):
        return kept[1]
    found = shutil.which(program)
    _found[asked] = (time.monotonic(), found)
    return found


def look_again() -> None:
    """Forgets where programs were: the person asked for a check, and may have just installed one."""
    _found.clear()


@dataclass(frozen=True)
class Reply:
    text: str
    usage: Usage | None


def _summed(usages: list[Usage | None]) -> Usage | None:
    counted = [u for u in usages if u is not None]
    if not counted:
        return None
    costs = [u.cost_usd for u in counted if u.cost_usd is not None]
    return Usage(
        sum(u.input_tokens for u in counted),
        sum(u.output_tokens for u in counted),
        round(sum(costs), 8) if costs else None,
        sum(u.cache_read_tokens for u in counted),
        sum(u.cache_write_tokens for u in counted),
        model=counted[-1].model,
    )


class OpLineEngine:
    """The shared half of a CLI engine. A subclass says how to run one call and read its output."""

    id: EngineId
    model: str
    simulated = False
    cost_estimated: bool
    #: How hard the program is asked to think; "" leaves it at its own default. It stands on the ledger row.
    effort = ""

    def __init__(self, program: str, *, model: str, runner: Runner | None = None) -> None:
        self.program = program
        self.model = model
        self._runner: Runner = runner or run_cli
        self._next_id = 1
        self._notes: list[str] = []

    def __repr__(self) -> str:
        return f"{type(self).__name__}(model={self.model!r})"

    # A subclass implements this: one stateless CLI call over the whole conversation.
    def _call(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]], notes: list[str], workdir: Path
    ) -> Reply:
        raise NotImplementedError

    def _run(self, call: CliCall) -> CliResult:
        return self._runner(call)

    def _once(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]], notes: list[str]) -> Reply:
        with tempfile.TemporaryDirectory(prefix="athena-engine-") as tmp:
            try:
                return self._call(messages, tools, notes, Path(tmp))
            except Spent as e:
                if e.usage is not None:
                    report(e.usage)
                raise

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        return under(self._complete(messages, tools))  # a second ask shares the first one's clock

    def _complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        notes, self._notes = self._notes, []
        reply = self._once(messages, tools, notes)
        parsed = parse_reply(reply.text, first=self._next_id)
        usages = [reply.usage]
        visible, calls, broken = parsed.visible, list(parsed.calls), parsed.broken
        if broken and not calls:
            # Nothing would run and the turn would end; hand the notes back now, once.
            retry = [*messages, {"role": "assistant", "content": reply.text}]
            try:
                again = self._once(retry, tools, broken)
            except Spent as e:  # both asks are booked, not the failed one alone
                if (both := _summed([*usages, e.usage])) is not None:
                    report(both)
                raise
            usages.append(again.usage)
            second = parse_reply(again.text, first=self._next_id)
            calls = list(second.calls)
            visible = visible or second.visible
            broken = second.broken
        self._next_id += len(calls)
        self._notes = broken
        if visible:
            # A reply after tool results continues the same message the person reads: keep a break.
            follows = bool(messages) and messages[-1].get("role") == "tool"
            yield TextDelta("\n\n" + visible if follows else visible)
        yield from calls
        if (total := _summed(usages)) is not None:
            yield total

    def plain(self, messages: list[dict[str, Any]]) -> Iterator[TextDelta | Usage]:
        """One call with no tools and nothing carried from or to another call (a reply's outline and its
        parts, needs/threads.py): its words whole, then its usage. Safe beside a running `complete`."""
        reply = self._once(messages, [], [])
        if reply.text:
            yield TextDelta(reply.text)
        if reply.usage is not None:
            yield reply.usage

    def probe(self) -> Probe:
        started = time.monotonic()
        try:
            self._once([{"role": "user", "content": "Reply with the single word: ok"}], [], [])
        except EngineError as e:
            return {"ok": False, "error": e.reason}
        return {"ok": True, "model": self.model, "latency_ms": int((time.monotonic() - started) * 1000)}
