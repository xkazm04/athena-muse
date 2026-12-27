"""What tests share lives in the kits. A test file that another one imports counts as its helper, so a
change to any test in it runs the other whole (scripts/reach.py)."""

from __future__ import annotations

import ast
from pathlib import Path

HERE = Path(__file__).parent
#: Still imported from a test file. This list only gets shorter: move what is shared to a kit instead.
LEFT = {"test_hermetic", "test_needs", "test_settings"}


def imported(file: Path) -> set[str]:
    found: set[str] = set()
    for node in ast.walk(ast.parse(file.read_text(encoding="utf-8"))):
        if isinstance(node, ast.ImportFrom) and node.module:
            found.add(node.module)
        elif isinstance(node, ast.Import):
            found |= {a.name for a in node.names}
    return found


def test_no_test_file_is_another_ones_helper() -> None:
    files = {p.stem: imported(p) for p in HERE.glob("*.py")}
    between = {name: sorted(m for m in names if m.startswith("test_")) for name, names in files.items()}
    assert {name: m for name, m in between.items() if set(m) - LEFT} == {}
    assert {m for found in between.values() for m in found} == LEFT, (
        "take off the list what is imported no more"
    )


def test_a_fixture_that_applies_itself_is_named_by_every_file_that_uses_its_kit() -> None:
    """`autouse` holds only in the file that imports the fixture: one left out would silently not apply."""
    for kit in HERE.glob("*_kit.py"):
        own = {
            n.name
            for n in ast.parse(kit.read_text(encoding="utf-8")).body
            if isinstance(n, ast.FunctionDef) and any("autouse" in ast.unparse(d) for d in n.decorator_list)
        }
        for file in HERE.glob("test_*.py") if own else ():
            for node in ast.parse(file.read_text(encoding="utf-8")).body:
                if isinstance(node, ast.ImportFrom) and node.module == kit.stem:
                    assert own <= {a.name for a in node.names}, f"{file.name} takes {kit.stem} without {own}"


def test_the_conftest_brings_no_kit() -> None:
    """A kit reaches a test only through the test file's own imports, where scripts/reach.py looks."""
    assert {m for m in imported(HERE / "conftest.py") if m.endswith("_kit")} == set()
