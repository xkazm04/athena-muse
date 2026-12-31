"""One program of a run and everything it starts, ended in one step.

On Windows the program starts suspended, is put in a job and only then runs, so nothing it starts is
outside the job; the job also ends when its last handle closes, so a daemon that is killed takes the run
with it. Elsewhere it leads a process group of its own (a daemon that is killed leaves it running).

`watched` ends the tree on a Stop, at a deadline, and once the program itself has ended, since what it
left running would hold its output open for ever.

A program in the `background` gives way, with all it starts, to what the person does (on Windows). Setting
cores aside for the person was tried instead and made their programs wait longer (docs/concepts/swarms).
All of these together may be held to a share of the processors (`Ceiling`, ADR 0217), on Windows alone.

A program started with `keep` has both its streams read into one, of which only the last bytes are held,
so it may print without end."""

from __future__ import annotations

import contextlib
import ctypes
import functools
import logging
import os
import signal
import subprocess
import sys
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from athena import clock
from athena.engine import cli

log = logging.getLogger(__name__)

WATCH_S = 0.1
#: How long after the program ended what it left running may still write before the tree is ended.
LINGER_S = 2.0
_CHUNK = 65536
_KILL_ON_JOB_CLOSE = 0x00002000
_PROCESS_MEMORY = 0x00000100
_PRIORITY_CLASS = 0x00000020
_BELOW_NORMAL = 0x00004000
_EXTENDED_LIMITS = 9  # JobObjectExtendedLimitInformation
_PROCESS_IDS = 3  # JobObjectBasicProcessIdList
_CPU_RATE = 15  # JobObjectCpuRateControlInformation
_RATE_ON, _RATE_HARD = 0x1, 0x4
_MAY_ASK = 0x1000  # PROCESS_QUERY_LIMITED_INFORMATION
#: The most processes of one program whose memory is added up.
_IDS_MAX = 4096


class _Basic(ctypes.Structure):
    _fields_ = (
        ("PerProcessUserTimeLimit", ctypes.c_int64),
        ("PerJobUserTimeLimit", ctypes.c_int64),
        ("LimitFlags", ctypes.c_uint32),
        ("MinimumWorkingSetSize", ctypes.c_size_t),
        ("MaximumWorkingSetSize", ctypes.c_size_t),
        ("ActiveProcessLimit", ctypes.c_uint32),
        ("Affinity", ctypes.c_size_t),
        ("PriorityClass", ctypes.c_uint32),
        ("SchedulingClass", ctypes.c_uint32),
    )


class _Extended(ctypes.Structure):
    _fields_ = (
        ("BasicLimitInformation", _Basic),
        ("IoInfo", ctypes.c_uint64 * 6),
        ("ProcessMemoryLimit", ctypes.c_size_t),
        ("JobMemoryLimit", ctypes.c_size_t),
        ("PeakProcessMemoryUsed", ctypes.c_size_t),
        ("PeakJobMemoryUsed", ctypes.c_size_t),
    )


class _Rate(ctypes.Structure):
    _fields_ = (("ControlFlags", ctypes.c_uint32), ("CpuRate", ctypes.c_uint32))


class _Ids(ctypes.Structure):
    _fields_ = (
        ("NumberOfAssignedProcesses", ctypes.c_uint32),
        ("NumberOfProcessIdsInList", ctypes.c_uint32),
        ("ProcessIdList", ctypes.c_size_t * _IDS_MAX),
    )


class _Memory(ctypes.Structure):
    """PROCESS_MEMORY_COUNTERS_EX2; a Windows without its last two fields fills the rest."""

    _fields_ = (
        ("cb", ctypes.c_uint32),
        ("PageFaultCount", ctypes.c_uint32),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("Quota", ctypes.c_size_t * 4),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
        ("PrivateUsage", ctypes.c_size_t),
        ("PrivateWorkingSetSize", ctypes.c_size_t),
        ("SharedCommitUsage", ctypes.c_uint64),
    )


@functools.cache
def _kernel32() -> Any:
    """The calls on jobs and processes, their arguments said once. Only on Windows."""
    if sys.platform != "win32":
        raise OSError("jobs are Windows' own")
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    handle, number = ctypes.c_void_p, ctypes.c_uint32
    k.CreateJobObjectW.restype = handle
    k.CreateJobObjectW.argtypes = [handle, ctypes.c_wchar_p]
    k.AssignProcessToJobObject.argtypes = [handle, handle]
    k.SetInformationJobObject.argtypes = [handle, ctypes.c_int, handle, number]
    k.QueryInformationJobObject.argtypes = [handle, ctypes.c_int, handle, number, handle]
    k.OpenProcess.restype = handle
    k.OpenProcess.argtypes = [number, ctypes.c_int, number]
    k.K32GetProcessMemoryInfo.argtypes = [handle, handle, number]
    k.CloseHandle.argtypes = [handle]
    return k


def _set_rate(job: int, pct: float) -> bool:
    """Holds a job to `pct` of the processors, or of its outer job's share; 100 lifts it."""
    rate = _Rate(_RATE_ON | _RATE_HARD, max(1, round(pct * 100))) if pct < 100 else _Rate(0, 0)
    return bool(_kernel32().SetInformationJobObject(job, _CPU_RATE, ctypes.byref(rate), ctypes.sizeof(rate)))


def _members(job: int) -> list[int]:
    """The processes in a job and in those inside it, the first `_IDS_MAX`."""
    held = _Ids()
    _kernel32().QueryInformationJobObject(
        job, _PROCESS_IDS, ctypes.byref(held), ctypes.sizeof(held), None
    )  # refused when there are more, and the list is filled all the same
    return list(held.ProcessIdList[: held.NumberOfProcessIdsInList])


def _process_bytes(pid: int) -> int:
    """What one process has in memory for itself alone; 0 when it ended meanwhile."""
    k = _kernel32()
    process = k.OpenProcess(_MAY_ASK, 0, pid)
    if not process:
        return 0
    try:
        held = _Memory()
        for size in (ctypes.sizeof(_Memory), _Memory.PrivateWorkingSetSize.offset):
            held.cb = size
            if k.K32GetProcessMemoryInfo(process, ctypes.byref(held), size):
                return int(held.PrivateWorkingSetSize or held.WorkingSetSize)
        return 0
    finally:
        k.CloseHandle(process)


class Ceiling:
    """The programs in the background, and the share of the processors all of them may have together.

    Below 100 a program is put in one common job with a hard rate before it gets its own, so whatever it
    starts counts too. A job cannot be put around a program that runs already, so those started at 100 get a
    part of the share each when it is lowered, by how many work, until they have ended. At 100 nothing is
    put in a common job. Elsewhere than on Windows nothing is held."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._programs: dict[Program, bool] = {}  # whether it stands in the common job
        self._job: int | None = None
        self._pct = 100.0
        self._told = False

    def working(self) -> list[Program]:
        with self._lock:
            return list(self._programs)

    def set(self, pct: float) -> None:
        """At once, for what runs too."""
        with self._lock:
            if pct == self._pct:
                return
            self._pct = pct
            self._share()

    def take(self, proc: subprocess.Popen[Any]) -> bool:
        """Puts a program that has not taken a step in the common job; False when none is wanted."""
        if sys.platform != "win32":
            return False
        with self._lock:
            if self._pct >= 100:
                return False
            k = _kernel32()
            if self._job is None:
                self._job = k.CreateJobObjectW(None, None) or None
                if self._job is None or not _set_rate(self._job, self._pct):
                    self._tell("Windows did not take the limit on the processors")
            process = int(proc._handle)  # type: ignore[attr-defined]
            return self._job is not None and bool(k.AssignProcessToJobObject(self._job, process))

    def add(self, program: Program, inside: bool) -> None:
        with self._lock:
            self._programs[program] = inside
            self._share()

    def drop(self, program: Program) -> None:
        with self._lock:
            if self._programs.pop(program, None) is not None:
                self._share()

    def _share(self) -> None:
        """Gives everybody their part. The lock is held."""
        if sys.platform != "win32":
            if self._pct < 100:
                self._tell("a limit on the processors is held on Windows only: here it does nothing")
            return
        loose = [program for program, inside in self._programs.items() if not inside]
        inside = len(self._programs) - len(loose)
        part = self._pct / max(1, len(self._programs)) if self._pct < 100 else 100.0
        for program in loose:
            program._hold_to(part)
        if self._job is None:
            return
        if self._pct >= 100 and not inside:
            _kernel32().CloseHandle(self._job)
            self._job = None
            return
        if not _set_rate(self._job, part * inside if loose and inside and self._pct < 100 else self._pct):
            self._tell("Windows did not take the limit on the processors")

    def _tell(self, words: str) -> None:
        if not self._told:
            self._told = True
            log.warning("%s", words)


#: One for this process: whatever works here for an agent shares it.
ceiling = Ceiling()


class Program:
    """A started program: its stdout line by line, and one way to end all of it."""

    def __init__(
        self,
        argv: list[str] | str,
        *,
        cwd: Path,
        env: dict[str, str],
        stdin: str | None = None,
        errors: Path | None = None,
        output: bool = True,
        shell: bool = False,
        keep: int = 0,
        memory: int = 0,
        background: bool = False,
        agent: str | None = None,
    ) -> None:
        """`errors` receives stderr (dropped when None); `output` False drops stdout too. `keep` instead
        holds that many of the last bytes of both, for `printed`. `memory`: the bytes each of its processes
        may have, on Windows; elsewhere the program sets its own limit. `background`: it
        and all it starts give way to other programs, and count under the `ceiling`. `agent`: which coding
        agent it is; None for any other program. Raises OSError when it could not be started."""
        flags = 0
        if sys.platform == "win32":
            flags = subprocess.CREATE_NO_WINDOW | cli.CREATE_SUSPENDED
        sink = errors.open("wb") if errors is not None else None
        try:
            self._proc = subprocess.Popen(
                argv,
                cwd=cwd,
                env=env,
                stdin=subprocess.PIPE if stdin is not None else subprocess.DEVNULL,
                stdout=subprocess.PIPE if output or keep else subprocess.DEVNULL,
                stderr=subprocess.STDOUT if keep else sink if sink is not None else subprocess.DEVNULL,
                text=not keep,
                encoding=None if keep else "utf-8",
                errors=None if keep else "replace",
                shell=shell,
                creationflags=flags,
                start_new_session=sys.platform != "win32",
            )
        finally:
            if sink is not None:
                sink.close()  # the child has its own handle
        self.cwd, self.agent = cwd, agent
        self._rate = 100.0  # what its own job is held to
        self._job: cli._Job | None = None
        self._lock = threading.Lock()
        self._kept = bytearray()
        self._reader: threading.Thread | None = None
        if sys.platform == "win32":
            self._hold(memory, background)
        elif background:
            ceiling.add(self, False)
        if stdin is not None:
            # On its own thread: a program that does not read would otherwise hold the run before it is
            # watched.
            threading.Thread(target=self._say, args=(stdin,), name="run-stdin", daemon=True).start()
        if keep:
            # read as it comes, so a full pipe never holds the program
            self._reader = threading.Thread(target=self._drain, args=(keep,), name="run-output", daemon=True)
            self._reader.start()

    def _drain(self, keep: int) -> None:
        assert self._proc.stdout is not None
        with contextlib.suppress(OSError, ValueError):
            while chunk := self._proc.stdout.read1(_CHUNK):  # type: ignore[attr-defined]
                self._kept += chunk
                del self._kept[:-keep]

    def printed(self) -> bytes:
        """The last bytes it printed, once it was closed."""
        if self._reader is not None:
            self._reader.join(LINGER_S)
        return bytes(self._kept)

    def _say(self, words: str) -> None:
        assert self._proc.stdin is not None
        with contextlib.suppress(OSError, ValueError):  # it ended already: its output says why
            self._proc.stdin.write(words)
            self._proc.stdin.close()

    def _hold(self, memory: int, background: bool) -> None:
        """Puts the suspended process in a job that dies with its handle, then lets it run."""
        if sys.platform != "win32":
            return
        inside = background and ceiling.take(self._proc)  # the outer job first: Windows nests no other way
        self._job = cli._Job(self._proc)
        limits = _Extended()
        held = limits.BasicLimitInformation
        held.LimitFlags = _KILL_ON_JOB_CLOSE | (_PROCESS_MEMORY if memory else 0)
        limits.ProcessMemoryLimit = memory
        if background:
            held.LimitFlags |= _PRIORITY_CLASS
            held.PriorityClass = _BELOW_NORMAL
        if self._job._handle is not None:
            _kernel32().SetInformationJobObject(
                self._job._handle, _EXTENDED_LIMITS, ctypes.byref(limits), ctypes.sizeof(limits)
            )
        if background:
            ceiling.add(self, inside)
        if not cli.let_run(self._proc):
            self.close()
            raise OSError("the program could not be let run")

    def _hold_to(self, pct: float) -> None:
        """Its own share of the processors, when it does not stand in the common job."""
        with self._lock:
            if pct == self._rate or self._job is None or self._job._handle is None:
                return
            if _set_rate(self._job._handle, pct):
                self._rate = pct

    def in_memory(self) -> int | None:
        """The bytes it and all it started have in memory now, each counted for what it shares with nobody;
        None where that cannot be read."""
        if sys.platform != "win32":
            return None
        with self._lock:
            if self._job is None or self._job._handle is None:
                return None
            members = _members(self._job._handle)
        return sum(map(_process_bytes, members))

    @property
    def pid(self) -> int:
        return self._proc.pid

    def ended(self) -> bool:
        return self._proc.poll() is not None

    def lines(self) -> Iterator[str]:
        assert self._proc.stdout is not None
        with contextlib.suppress(OSError, ValueError):  # ended under us: what came is all there is
            for line in self._proc.stdout:
                yield line.rstrip("\n")

    def wait(self) -> int:
        return self._proc.wait()

    def kill(self) -> None:
        """Ends the program and everything it started. May be called again, from any thread."""
        with self._lock:
            if self._job is not None and self._job.end():
                return
            if sys.platform != "win32":
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.killpg(self._proc.pid, signal.SIGKILL)
                return
            if self._proc.poll() is None:
                subprocess.run(
                    ["taskkill", "/PID", str(self._proc.pid), "/T", "/F"], capture_output=True, check=False
                )
                with contextlib.suppress(OSError):
                    self._proc.kill()

    def close(self) -> None:
        """Ends what is left and lets go of the pipes and the job."""
        self.kill()
        ceiling.drop(self)
        with contextlib.suppress(subprocess.TimeoutExpired):
            self._proc.wait(timeout=10)
        pipes = [self._proc.stdin, self._proc.stdout]
        if self._reader is not None:
            self._reader.join(LINGER_S)
            if self._reader.is_alive():
                pipes.pop()  # something outside the tree holds it open: closing would wait for that
        for pipe in pipes:
            if pipe is not None:
                with contextlib.suppress(OSError, ValueError):
                    pipe.close()
        with self._lock:
            if self._job is not None:
                self._job.close()
                self._job = None


class Watch:
    """What ended a watched program: None while it ran to its own end."""

    why: str | None = None  # "stopped" or "timeout"


@contextmanager
def watched(program: Program, stop: threading.Event, deadline: float | None) -> Iterator[Watch]:
    """Ends `program`'s tree when `stop` is set, at `deadline` (a `clock.awake_s()` moment, so the time the
    computer sleeps is not counted) and shortly after the program itself ended. Closes it on the way out."""
    watch = Watch()
    done = threading.Event()

    def look() -> None:
        gone: float | None = None
        while not done.wait(WATCH_S):
            now = clock.awake_s()
            if stop.is_set():
                watch.why = "stopped"
            elif deadline is not None and now >= deadline:
                watch.why = "timeout"
            elif program.ended():
                gone = gone or now
                if now - gone < LINGER_S:
                    continue
            else:
                continue
            program.kill()
            return

    thread = threading.Thread(target=look, name="run-watch", daemon=True)
    thread.start()
    try:
        yield watch
    finally:
        done.set()
        thread.join()
        program.close()
        if watch.why is None and stop.is_set():
            watch.why = "stopped"  # it was ended from the outside before this looked
