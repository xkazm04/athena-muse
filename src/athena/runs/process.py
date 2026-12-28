"""One program of a run and everything it starts, ended in one step.

On Windows the program starts suspended, is put in a job and only then runs, so nothing it starts is
outside the job; the job also ends when its last handle closes, so a daemon that is killed takes the run
with it. Elsewhere it leads a process group of its own (a daemon that is killed leaves it running).

`watched` ends the tree on a Stop, at a deadline, and once the program itself has ended, since what it
left running would hold its output open for ever.

A program in the `background` gives way, with all it starts, to what the person does (on Windows). Setting
cores aside for the person was tried instead and made their programs wait longer (docs/concepts/swarms).

A program started with `keep` has both its streams read into one, of which only the last bytes are held,
so it may print without end."""

from __future__ import annotations

import contextlib
import ctypes
import os
import signal
import subprocess
import sys
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from athena import clock
from athena.engine import cli

WATCH_S = 0.1
#: How long after the program ended what it left running may still write before the tree is ended.
LINGER_S = 2.0
_CHUNK = 65536
_CREATE_SUSPENDED = 0x00000004
_KILL_ON_JOB_CLOSE = 0x00002000
_PROCESS_MEMORY = 0x00000100
_PRIORITY_CLASS = 0x00000020
_BELOW_NORMAL = 0x00004000
_EXTENDED_LIMITS = 9  # JobObjectExtendedLimitInformation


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
    ) -> None:
        """`errors` receives stderr (dropped when None); `output` False drops stdout too. `keep` instead
        holds that many of the last bytes of both, for `printed`. `memory`: the bytes each of its processes
        may have, on Windows; elsewhere the program sets its own limit. `background`: it
        and all it starts give way to other programs. Raises OSError when it could not be started."""
        flags = 0
        if sys.platform == "win32":
            flags = subprocess.CREATE_NO_WINDOW | _CREATE_SUSPENDED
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
        self._job: cli._Job | None = None
        self._lock = threading.Lock()
        self._kept = bytearray()
        self._reader: threading.Thread | None = None
        if sys.platform == "win32":
            self._hold(memory, background)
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
        self._job = cli._Job(self._proc)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.SetInformationJobObject.argtypes = [
            ctypes.c_void_p,
            ctypes.c_int,
            ctypes.c_void_p,
            ctypes.c_uint32,
        ]
        limits = _Extended()
        held = limits.BasicLimitInformation
        held.LimitFlags = _KILL_ON_JOB_CLOSE | (_PROCESS_MEMORY if memory else 0)
        limits.ProcessMemoryLimit = memory
        if background:
            held.LimitFlags |= _PRIORITY_CLASS
            held.PriorityClass = _BELOW_NORMAL
        if self._job._handle is not None:
            kernel32.SetInformationJobObject(
                self._job._handle, _EXTENDED_LIMITS, ctypes.byref(limits), ctypes.sizeof(limits)
            )
        ntdll = ctypes.WinDLL("ntdll")
        ntdll.NtResumeProcess.argtypes = [ctypes.c_void_p]
        if ntdll.NtResumeProcess(int(self._proc._handle)) != 0:  # type: ignore[attr-defined]
            self.kill()
            raise OSError("the program could not be let run")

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
