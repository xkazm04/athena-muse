"""Work in the background gives way to the person's own programs (`athena.runs.process.Program`)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

from athena.runs.agents import run_env
from athena.runs.process import Program

_SAYS = """
import ctypes, json, subprocess, sys
k = ctypes.WinDLL("kernel32"); k.GetCurrentProcess.restype = ctypes.c_void_p
print(json.dumps(k.GetPriorityClass(ctypes.c_void_p(k.GetCurrentProcess()))), flush=True)
if len(sys.argv) == 1:
    subprocess.run([sys.executable, __file__, "child"], check=True)
"""


@pytest.mark.skipif(sys.platform != "win32", reason="a job is Windows' own")
def test_a_program_in_the_background_gives_way_with_all_it_starts(tmp_path: Path) -> None:
    says = tmp_path / "says.py"
    says.write_text(_SAYS, encoding="utf-8")

    def told(background: bool) -> list[int]:
        program = Program(
            [sys.executable, str(says)], cwd=tmp_path, env=run_env(), keep=4096, background=background
        )
        try:
            assert program.wait() == 0
            return [json.loads(line) for line in program.printed().decode().splitlines()]
        finally:
            program.close()

    below = 0x4000
    assert told(True) == [below, below]
    assert below not in told(False)
