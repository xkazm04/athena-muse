"""The bridge, the walls and the checks in a real browser (tests/pages/*.test.mjs), if there is one here."""

from __future__ import annotations

import queue
import shutil
import subprocess
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
#: So long nothing at all may happen: each test says when it is done, and its own end comes first. How long
#: all of them take says only how busy the computer is, so that is not looked at.
STILL_S = 900.0


def told(args: list[str]) -> tuple[int, str]:
    """Runs it to its end, however long that takes while something still happens, and what it said."""
    run = subprocess.Popen(
        args, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8"
    )
    lines: queue.Queue[str | None] = queue.Queue()

    def read() -> None:
        assert run.stdout is not None
        for line in run.stdout:
            lines.put(line)
        lines.put(None)

    threading.Thread(target=read, daemon=True).start()
    said: list[str] = []
    try:
        while (line := lines.get(timeout=STILL_S)) is not None:
            said.append(line)
    except queue.Empty:
        run.kill()
        said.append(f"nothing happened for {STILL_S:.0f} seconds")
        return 1, "".join(said)
    return run.wait(), "".join(said)


@pytest.mark.parametrize("name", ["bridge", "walls", "checks", "table", "front"])
def test_in_a_browser(name: str) -> None:
    node = shutil.which("node")
    if not node:
        pytest.skip("no node on this computer")
    found = subprocess.run(
        [node, "-e", "import('./scripts/stage.mjs').then((m) => m.browserPath())"],
        cwd=ROOT,
        capture_output=True,
    )
    if found.returncode:
        pytest.skip("no Edge or Chrome on this computer")
    code, said = told([node, "--test", f"tests/pages/{name}.test.mjs"])
    assert code == 0, said[-8000:]
