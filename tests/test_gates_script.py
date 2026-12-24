"""scripts/gates.mjs: every test file is dealt once, by its last time, and a failure is never green."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "gates.mjs"


def node(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["node", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")


def call(expression: str) -> Any:
    """What `expression` gives, with the script's own functions at hand."""
    source = f"import {{ deal, narrowed, timesOf }} from {json.dumps(SCRIPT.as_uri())};"
    done = node("--input-type=module", "-e", f"{source} console.log(JSON.stringify({expression}))")
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_every_test_file_is_dealt_exactly_once() -> None:
    done = node(str(SCRIPT), "--plan", "--shards", "5")
    dealt = [f for shard in json.loads(done.stdout) for f in shard["files"]]
    assert sorted(dealt) == sorted(f"tests/{p.name}" for p in (ROOT / "tests").glob("test_*.py"))


def test_the_longest_file_stands_alone_and_the_rest_share() -> None:
    times = {"a": 60, "b": 20, "c": 20, "d": 20}
    shards = call(f"deal(['a', 'b', 'c', 'd'], {json.dumps(times)}, 2)")
    assert [s["files"] for s in shards] == [["a"], ["b", "c", "d"]]


def test_a_file_never_timed_counts_as_the_average() -> None:
    shards = call("deal(['new', 'long', 'short'], {long: 30, short: 10}, 2)")
    assert shards == [{"files": ["long"], "seconds": 30}, {"files": ["new", "short"], "seconds": 30}]


def test_there_are_never_more_shards_than_files() -> None:
    assert len(call("deal(['a', 'b'], {}, 8)")) == 2


def test_a_reports_times_are_added_up_by_file() -> None:
    xml = (
        '<testsuite><testcase classname="tests.test_a" name="x" time="1.5"/>'
        '<testcase classname="tests.test_a.TestIt" name="y" time="0.5"/>'
        '<testcase classname="tests.test_b" name="z" time="2"><failure message="no">x</failure>'
        "</testcase></testsuite>"
    )
    seconds = {"tests/test_a.py": 2, "tests/test_b.py": 2}
    assert call(f"timesOf({json.dumps(xml)})") == {
        "seconds": seconds,
        "tests": 3,
        "failed": ["tests/test_b.py"],
    }


def test_a_gate_that_does_not_exist_is_refused_rather_than_green() -> None:
    done = node(str(SCRIPT), "--only", "docs,nothing")
    assert done.returncode == 2 and "no such gate: nothing" in done.stderr


def test_a_change_runs_the_gates_of_its_own_side_and_what_failed_the_last_time() -> None:
    def narrowed(*changed: str, failed: tuple[str, ...] = ()) -> Any:
        said = {"tests": {"tests/test_a.py": "it changed"}, "all": "", "changed": changed, "failed": failed}
        return call(f"narrowed({json.dumps(said)}, ['apps/desktop/src/reads.test.ts'])")

    python = narrowed("src/athena/a.py")
    assert (python["gates"], python["vitest"]) == (["docs", "ruff", "format", "mypy"], [])
    desktop = narrowed("apps/desktop/src/a.ts")
    assert desktop["gates"] == ["docs", "typecheck", "lint"]
    assert desktop["vitest"] == ["apps/desktop/src/a.ts", "apps/desktop/src/reads.test.ts"]
    assert narrowed("apps/desktop/package.json")["vitest"] is None  # the whole suite
    assert narrowed("docs/a.md")["gates"] == ["docs"]
    again = narrowed("docs/a.md", failed=("mypy", "vitest"))
    assert (again["gates"], again["vitest"]) == (["docs", "mypy"], None)
