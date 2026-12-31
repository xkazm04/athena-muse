"""The share of the processors that all agents' programs have together (`athena.runs.process.Ceiling`, ADR
0217), with real programs that keep a quarter of the processors busy for two seconds."""

from __future__ import annotations

import os
import sys
import time
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest

from athena.runs import box, process
from athena.runs.agents import Codex, run_env
from athena.runs.process import Program, ceiling

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="a job is Windows' own")

CORES = os.cpu_count() or 1
#: Each of its children counts for so many seconds, and says how much of a processor it had.
_BUSY = """
import subprocess, sys
one = ("import time\\nend = time.monotonic() + float(%r)\\nwhile time.monotonic() < end: pass\\n"
       "print(time.process_time(), flush=True)") % sys.argv[2]
many = [subprocess.Popen([sys.executable, "-I", "-c", one]) for _ in range(int(sys.argv[1]))]
[p.wait() for p in many]
"""
#: Says who it is and stays.
_STAYS = "import os, time; print('pid', os.getpid(), flush=True); time.sleep(60)"
#: Starts another asking for it to stand outside the job (CREATE_BREAKAWAY_FROM_JOB), and stays.
_LEAVES = """
import subprocess, sys, time
try:
    one = subprocess.Popen([sys.executable, "-I", "-c", "import time; time.sleep(60)"],
                           creationflags=0x01000000)
    print("left", one.pid, flush=True)
except OSError as e:
    print("refused", e.winerror, flush=True)
time.sleep(60)
"""

Starts = Callable[..., Program]


@pytest.fixture
def starts(tmp_path: Path) -> Iterator[Starts]:
    made: list[Program] = []

    def start(*args: str, **how: object) -> Program:
        given = {"cwd": tmp_path, "env": run_env(), "keep": 4096, "background": True} | how
        made.append(Program([sys.executable, "-I", *args], **given))  # type: ignore[arg-type]
        return made[-1]

    yield start
    for one in made:
        one.close()
    ceiling.set(100)
    assert ceiling._job is None and not ceiling.working()


def busy(starts: Starts, seconds: float = 2.0) -> list[Program]:
    """Two programs whose children would keep a quarter of the processors busy."""
    each = max(1, CORES // 8)
    return [starts("-c", _BUSY, str(each), str(seconds)) for _ in range(2)]


def had(programs: list[Program], seconds: float = 2.0) -> float:
    """What they had together, in percent of the computer."""
    for one in programs:
        one.wait()
    return sum(float(n) for one in programs for n in one.printed().split()) / seconds / CORES * 100


def says(program: Program) -> int:
    for _ in range(600):
        words = bytes(program._kept).split()
        if len(words) == 2:
            return int(words[1])
        time.sleep(0.05)
    raise AssertionError("it did not start")


def test_all_of_them_together_have_no_more_than_was_given(starts: Starts) -> None:
    ceiling.set(10)
    assert had(busy(starts)) < 13


def test_a_limit_set_later_holds_what_works_already(starts: Starts) -> None:
    programs = busy(starts)
    assert ceiling._job is None  # at 100 there is no job of this kind
    ceiling.set(10)
    programs += busy(starts)  # and shares it with what begins after it
    assert had(programs) < 14


def test_a_limit_that_is_lifted_holds_nothing_more(starts: Starts) -> None:
    def rate(job: int | None) -> tuple[int, int]:
        held = process._Rate()
        asked = (job, process._CPU_RATE, process.ctypes.byref(held), process.ctypes.sizeof(held), None)
        assert process._kernel32().QueryInformationJobObject(*asked)
        return held.ControlFlags, held.CpuRate

    before = starts("-c", _STAYS)
    ceiling.set(40)
    after = starts("-c", _STAYS)
    assert before._job is not None and after._job is not None
    # the one that worked already has its half by itself, the other in the common job
    assert rate(before._job._handle) == rate(ceiling._job) == (5, 2000) and rate(after._job._handle)[0] == 0
    before.close()
    assert rate(ceiling._job) == (5, 4000)
    ceiling.set(100)
    assert rate(ceiling._job)[0] == 0  # it goes with the last program in it
    after.close()
    assert ceiling._job is None


def test_whatever_a_program_starts_is_inside_and_cannot_ask_to_leave(starts: Starts) -> None:
    ceiling.set(50)
    child = "import subprocess, sys; subprocess.run([sys.executable, '-I', '-c', sys.argv[1]])"
    parent = starts("-c", child, _STAYS)
    pid = says(parent)
    assert ceiling._job is not None and {pid, parent.pid} <= set(process._members(ceiling._job))
    # Windows refuses (error 5), or lets it out of a job of Python's own and no further
    assert says(starts("-c", _LEAVES)) in {5, *process._members(ceiling._job)}
    held = parent.in_memory()
    assert held is not None and 4 << 20 < held < 400 << 20


def test_a_program_that_is_no_agents_is_not_held(starts: Starts) -> None:
    ceiling.set(50)
    other = starts("-c", _STAYS, background=False)
    pid = says(other)
    assert ceiling.working() == [] and (ceiling._job is None or pid not in process._members(ceiling._job))


FOUND = Codex().find() if sys.platform == "win32" else None


@pytest.mark.skipif(FOUND is None or box.native(FOUND) is None, reason="no Codex on this Windows")
def test_what_codex_starts_in_its_sandbox_is_inside(tmp_path: Path) -> None:
    """Codex starts its sandbox by a way of its own; no model is called."""
    codex = box.native(FOUND or [])
    slot = box.claim(tmp_path, tmp_path)
    assert codex is not None and slot is not None
    place, copy = box.Place(tmp_path, slot, slot / "repo", slot / "repo" / ".git"), slot / "copy"
    for folder in (place.git, copy, place.tmp):
        folder.mkdir(parents=True, exist_ok=True)
    asked = box.Box(tmp_path).asked(place, copy, run_env())
    inside = [box._python(), "-I", "-c", _STAYS]
    ceiling.set(50)
    program = Program(
        box.argv(codex, box.settings(asked.rules, network=False), inside),
        cwd=copy,
        env=asked.env,
        keep=4096,
        background=True,
    )
    try:
        pid = says(program)
        assert ceiling._job is not None and pid in process._members(ceiling._job)
        assert process._process_bytes(pid) > 1 << 20  # and what it has in memory can be read
    finally:
        program.close()
        ceiling.set(100)
