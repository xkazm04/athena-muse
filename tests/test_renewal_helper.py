"""The helper is started so that it outlives her, and its own tests run too (`scripts/renew.mjs`)."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from pathlib import Path

import pytest

from athena.renewal.order import Desk, lives
from athena.renewal.part import BEGINS

ROOT = Path(__file__).resolve().parents[1]
#: A helper that only says that it is there, and until when.
STANDS = """
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const folder = process.argv[2];
writeFileSync(join(folder, "lock"), JSON.stringify({ pid: process.pid, parent: process.ppid }));
setInterval(() => existsSync(join(folder, "enough")) && process.exit(0), 50);
setTimeout(() => process.exit(0), 60000);
"""


def node() -> str:
    found = shutil.which("node")
    if found is None:
        pytest.skip("node is not here")
    return found


def test_the_steps_of_the_helper_and_every_crash_between_them() -> None:
    script = str(ROOT / "scripts" / "renew.test.mjs")
    done = subprocess.run(
        [node(), "--test", script], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=300
    )
    assert done.returncode == 0, done.stdout[-4000:]


def test_the_helper_is_nobodys_child(tmp_path: Path) -> None:
    """The shell ends the service with every program below it, and this one has to go on."""
    repo = tmp_path / "repo"
    (repo / "scripts").mkdir(parents=True)
    (repo / "scripts" / "renew.mjs").write_text(STANDS, encoding="utf-8")
    desk = Desk(tmp_path)
    desk.write(repo, "a", "b", "light")
    assert not desk.working()
    assert desk.launch(node()) and desk.working()
    lock = json.loads(desk.file("lock").read_text(encoding="utf-8"))
    try:
        assert lives(lock["pid"]) and lock["parent"] != os.getpid() and not lives(lock["parent"])
        old = time.time() - 61
        os.utime(desk.file("lock"), (old, old))
        assert not desk.working(), "nobody has heard of it for a minute"
    finally:
        desk.file("enough").touch()
    for _ in range(200):
        if not lives(lock["pid"]):
            break
        time.sleep(0.05)
    assert not lives(lock["pid"])


def test_a_helper_that_does_not_start_is_no_helper(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("athena.renewal.order.THERE_S", 1.0)
    desk = Desk(tmp_path)
    desk.at.mkdir()
    desk.file("order.json").write_text(
        '{"id": "r", "from": "a", "to": "b", "step": "ending"}', encoding="utf-8"
    )
    desk.file("renew.mjs").write_text("process.exit(1);", encoding="utf-8")
    assert not desk.launch(node())
    desk.drop()
    assert desk.read() is None


def test_both_sides_give_up_after_the_same_number() -> None:
    script = (ROOT / "scripts" / "renew.mjs").read_text(encoding="utf-8")
    assert f"const BEGINS = {BEGINS};" in script and "const STALE = 60 * S;" in script
