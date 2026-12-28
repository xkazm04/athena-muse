"""The bridge, the walls and the checks in a real browser (tests/pages/*.test.mjs), where this computer has one."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("name", ["bridge", "walls", "checks"])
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
    done = subprocess.run(
        [node, "--test", f"tests/pages/{name}.test.mjs"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=300,
    )
    assert done.returncode == 0, done.stdout[-6000:] + done.stderr[-2000:]
