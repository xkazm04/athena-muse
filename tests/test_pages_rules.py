"""The rules file of a page of her own: its own cases under node, and what the page it is written into and the
daemon that ships it need of it."""

from __future__ import annotations

import re
import shutil
import subprocess
from importlib import resources
from pathlib import Path

import pytest

SUITE = Path(__file__).resolve().parent / "pages" / "rules.test.mjs"
NODE = shutil.which("node")
RULES = resources.files("athena").joinpath("pages", "frame", "rules.js").read_text(encoding="utf-8")


@pytest.mark.skipif(NODE is None, reason="node is not installed")
def test_the_rules_hold_on_their_cases_and_on_every_kept_project() -> None:
    assert NODE is not None
    done = subprocess.run(
        [NODE, "--test", "--test-reporter=tap", str(SUITE)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=120,
        check=False,
    )
    assert done.returncode == 0, done.stdout + done.stderr
    assert "# fail 0" in done.stdout


def test_the_file_can_stand_inside_a_page_and_gives_what_the_bridge_reads() -> None:
    assert "</script" not in RULES.lower()  # it is written into a script of the page
    [given] = re.findall(r"g\.athenaRules = \{([^}]*)\}", RULES)
    assert {"figures", "shown", "days", "next", "passed", "stands"} <= {n.strip() for n in given.split(",")}


def test_the_rules_read_no_clock_and_touch_nothing_outside() -> None:
    code = "\n".join(line for line in RULES.splitlines() if not line.lstrip().startswith("//"))
    for outside in ("Date.now", "new Date()", "document", "window", "fetch(", "localStorage", "Math.random"):
        assert outside not in code, outside
