"""scripts/gates.mjs: every test is dealt once, by its last time, and a failure is never green."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import shard  # noqa: E402

SCRIPT = ROOT / "scripts" / "gates.mjs"


def node(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["node", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")


def call(expression: str) -> Any:
    """What `expression` gives, with the script's own functions at hand."""
    source = f"import {{ deal, narrowed, outsideOf, readingTests }} from {json.dumps(SCRIPT.as_uri())};"
    done = node("--input-type=module", "-e", f"{source} console.log(JSON.stringify({expression}))")
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def deal(files: list[str], times: dict[str, dict[str, float]], n: int, only: Any = None) -> Any:
    return call(f"deal({json.dumps(files)}, {json.dumps(times)}, {n}, {json.dumps(only or {})})")


def runs(shards: Any, file: str, test: str) -> int:
    """How many shards run one test, as each of them decides it."""
    asked = [s["parts"].get(file) for s in shards if file in s["files"]]
    return sum(shard.mine(part, test) for part in asked)


def test_every_test_file_is_dealt() -> None:
    done = node(str(SCRIPT), "--plan", "--shards", "5")
    dealt = {f for shard in json.loads(done.stdout) for f in shard["files"]}
    assert dealt == {f"tests/{p.name}" for p in (ROOT / "tests").glob("test_*.py")}


def test_help_says_how_it_is_used_and_runs_nothing() -> None:
    done = node(str(SCRIPT), "--help")
    said = done.stdout.splitlines()
    assert (done.returncode, done.stderr) == (0, "")
    assert all(line.startswith("node scripts/gates.mjs") for line in said)
    assert all(
        any(option in line for line in said)
        for option in ("--only", "--shards", "--rust", "--changed", "--plan")
    )


def test_an_option_it_does_not_know_ends_it_with_one_sentence() -> None:
    for slip in (["--shard", "4"], ["--shards", "4", "mypy"], ["--only=mypy"]):
        done = node(str(SCRIPT), *slip)
        assert (done.returncode, done.stdout) == (2, "")
        assert len(done.stderr.splitlines()) == 1 and "no such option" in done.stderr


def test_the_longest_file_stands_alone_and_the_rest_share() -> None:
    times = {"a": {"t": 60}, "b": {"t": 20}, "c": {"t": 20}, "d": {"t": 20}}
    assert [s["files"] for s in deal(["a", "b", "c", "d"], times, 2)] == [["a"], ["b", "c", "d"]]


def test_a_file_never_timed_counts_as_the_average() -> None:
    shards = deal(["new", "long", "short"], {"long": {"t": 30}, "short": {"t": 10}}, 2)
    assert [(s["files"], s["seconds"]) for s in shards] == [(["long"], 30), (["new", "short"], 30)]


def test_there_are_never_more_shards_than_there_is_work_for() -> None:
    assert len(deal(["a", "b"], {}, 8)) == 2


def test_a_file_that_would_hold_up_a_shard_is_dealt_test_by_test() -> None:
    long = {f"test_{i}": 10.0 for i in range(20)}
    shards = deal(["long", "short"], {"long": long, "short": {"test_a": 40}}, 4)
    assert max(s["seconds"] for s in shards) <= 60
    assert all(runs(shards, "long", name) == 1 for name in long)
    assert runs(shards, "long", "test_nobody_timed_yet") == 1  # new, or with a new name
    assert runs(shards, "short", "test_nobody_timed_yet") == 1


def test_of_a_file_picked_in_part_only_that_part_and_what_is_new_runs() -> None:
    times = {"a": {"test_1": 20.0, "test_2": 20.0, "test_3": 20.0}}
    only = {"a": {"take": ["test_1", "test_2"], "known": ["test_1", "test_2", "test_3"]}}
    for n in (1, 3):
        shards = deal(["a"], times, n, only)
        assert [runs(shards, "a", t) for t in ("test_1", "test_2", "test_3", "test_new")] == [1, 1, 0, 1]
        assert sum(s["seconds"] for s in shards) == 40


def test_a_gate_that_does_not_exist_is_refused_rather_than_green() -> None:
    done = node(str(SCRIPT), "--only", "docs,nothing")
    assert done.returncode == 2 and "no such gate: nothing" in done.stderr


def test_a_change_runs_the_gates_of_its_own_side_and_what_failed_the_last_time() -> None:
    def narrowed(*changed: str, failed: tuple[str, ...] = ()) -> Any:
        said = {"tests": {"tests/test_a.py": "it changed"}, "all": "", "changed": changed, "gates": failed}
        reading = {"apps/desktop/src/reads.test.ts": ["src/athena/pages", "apps/desktop/src-tauri/src/a.rs"]}
        return call(f"narrowed({json.dumps(said)}, {json.dumps(reading)})")

    python = narrowed("src/athena/a.py")
    assert (python["gates"], python["vitest"]) == (["docs", "ruff", "format", "mypy"], [])
    desktop = narrowed("apps/desktop/src/a.ts")
    assert desktop["gates"] == ["docs", "typecheck", "lint"]
    assert desktop["vitest"] == ["apps/desktop/src/a.ts", "apps/desktop/src/reads.test.ts"]
    assert narrowed("apps/desktop/package.json")["vitest"] is None  # the whole suite
    assert narrowed("docs/a.md")["gates"] == ["docs"]
    again = narrowed("docs/a.md", failed=("mypy", "vitest"))
    assert (again["gates"], again["vitest"]) == (["docs", "mypy"], None)
    # a test of the desktop that reads the daemon's or the shell's files runs when those change
    reads = ["apps/desktop/src/reads.test.ts"]
    assert narrowed("src/athena/pages/frame/bridge.js")["vitest"] == reads
    assert narrowed("apps/desktop/src-tauri/src/a.rs")["vitest"] == reads
    assert narrowed("src/athena/pages_of.py", "apps/desktop/src-tauri/src/b.rs")["vitest"] == []


def test_what_a_desktop_test_reads_outside_is_known_from_its_code() -> None:
    code = "read('../../src/athena'); at(\"src-tauri/src/a.rs\"); import '../../lib/api'; `docs/${name}`"
    assert call(f"outsideOf({json.dumps(code)})") == ["src/athena", "apps/desktop/src-tauri/src/a.rs"]
    named = {path for paths in call("readingTests()").values() for path in paths}
    assert {"src/athena", "src/athena/pages/frame/bridge.js"} <= named
    assert not [path for path in named if not (ROOT / path).exists()]
