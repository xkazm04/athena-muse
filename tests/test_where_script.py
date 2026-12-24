"""scripts/where.mjs: a definition whole and alone, a route with both its ends, words by the map."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "where.mjs"


def where(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["node", str(SCRIPT), *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8"
    )


def call(expression: str) -> Any:
    source = f"import {{ extent, rank }} from {json.dumps(SCRIPT.as_uri())};"
    done = subprocess.run(
        ["node", "--input-type=module", "-e", f"{source} console.log(JSON.stringify({expression}))"],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_a_definition_ends_where_it_ends() -> None:
    python = [
        "# why",
        "@dataclass",
        "def one(",
        "    a: int,",
        ") -> int:",
        '    """(open"""',
        "",
        "    return a",
        "",
        "def two():",
    ]
    assert call(f"extent('a.py', {json.dumps(python)}, 2)") == [0, 7]
    ts = [
        "const a = 1;",
        "/** A thing. */",
        "export interface Thing {",
        "  a: string; // {",
        "}",
        "type B = 1;",
    ]
    assert call(f"extent('a.ts', {json.dumps(ts)}, 2)") == [1, 4]


def test_a_name_gives_its_text_and_its_generated_twin() -> None:
    said = where("SinceAnswer").stdout
    assert "class SinceAnswer(" in said and "src/athena/contracts/projects.py:" in said
    assert "contract.ts:" in said and "generated: change the Python side" in said


def test_a_route_gives_what_answers_and_what_calls_it_without_its_first_slash_too() -> None:
    for asked in ("/spaces/{id}/since", "spaces/{space}/since"):
        said = where(asked).stdout
        assert "src/athena/standing/routes.py:" in said and "apps/desktop/src/lib/api.ts:" in said


def test_a_rare_word_counts_for_more_than_a_common_one() -> None:
    def part(name: str, *keywords: str) -> dict[str, Any]:
        return {"id": name, "keywords": keywords, "description": "", "file_paths": []}

    parts = [part("one", "work"), part("two", "work"), part("three", "routine")]
    assert [c["id"] for _, c in call(f"rank(['work', 'routines'], {json.dumps(parts)})")] == [
        "three",
        "one",
        "two",
    ]


def test_nothing_found_is_said_and_is_a_failure() -> None:
    done = where("zz" + "qqzz")
    assert done.returncode == 1 and "nothing called" in done.stdout
