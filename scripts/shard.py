"""One shard of the Python tests, as a pytest plugin that `scripts/gates.mjs` loads (`-p shard`).

`ATHENA_SHARD` names a JSON file: `{"said": <where to answer>, "parts": {<test file>: {take, known, rest}}}`.
A file with no part there runs whole. Of one that has a part, a test runs when it is in `take`, or when it is
not `known` and this shard has the `rest`: so a test that is new or has a new name always runs, once.

The answer is `{"seconds": {<file>: {<test>: s}}, "failed": {<file>: [<test>]}}`; a file that could not be read
failed as a whole, which is the test named "".
"""

from __future__ import annotations

import json
import os
from collections import defaultdict
from pathlib import Path
from typing import Any

SPEC: dict[str, Any] = {}
SECONDS: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
FAILED: dict[str, set[str]] = defaultdict(set)


def place(nodeid: str) -> tuple[str, str]:
    """A test's file and its name in it, parameters included."""
    file, _, name = nodeid.partition("::")
    return file, name


def mine(part: dict[str, Any] | None, name: str) -> bool:
    if part is None:
        return True
    return name in part["take"] or (part["rest"] and name not in part["known"])


def pytest_configure() -> None:
    if spec := os.environ.get("ATHENA_SHARD"):
        SPEC.update(json.loads(Path(spec).read_text(encoding="utf-8")))
        SPEC["parts"] = {
            f: {**p, "take": set(p["take"]), "known": set(p["known"])} for f, p in SPEC["parts"].items()
        }


def pytest_collection_modifyitems(config: Any, items: list[Any]) -> None:
    if not SPEC:
        return
    keep, leave = [], []
    for item in items:
        file, name = place(item.nodeid)
        (keep if mine(SPEC["parts"].get(file), name) else leave).append(item)
    if leave:
        config.hook.pytest_deselected(items=leave)
        items[:] = keep


def pytest_collectreport(report: Any) -> None:
    if report.failed:
        FAILED[place(report.nodeid)[0]].add("")


def pytest_runtest_logreport(report: Any) -> None:
    file, name = place(report.nodeid)
    SECONDS[file][name] += report.duration
    if report.failed:
        FAILED[file].add(name)


def pytest_sessionfinish() -> None:
    if SPEC:
        seconds = {f: {t: round(s, 3) for t, s in tests.items()} for f, tests in SECONDS.items()}
        said = {"seconds": seconds, "failed": {f: sorted(tests) for f, tests in FAILED.items()}}
        Path(SPEC["said"]).write_text(json.dumps(said), encoding="utf-8")
