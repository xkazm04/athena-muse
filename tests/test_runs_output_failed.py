"""What a failing test command says of itself, on what the programs printed on 28 December 2026 (pytest 9.1,
Python 3.12's unittest, Node 24.22, Vitest, cargo; the paths in it shortened)."""

from __future__ import annotations

from pathlib import Path

import pytest

from athena.runs import output

PRINTED = Path(__file__).parent / "fixtures" / "test_words"


@pytest.mark.parametrize(
    ("name", "failed"),
    [
        ("pytest_fail", 1),
        ("pytest_import", 0),
        ("pytest_pass", 0),
        ("unittest_fail", 1),
        ("unittest_import", 0),
        ("node_fail", 1),
        ("node_import", 0),
        ("vitest_fail", 1),
        ("vitest_import", 0),
        ("cargo_fail", 1),
    ],
)
def test_a_file_that_does_not_load_is_no_test_that_failed(name: str, failed: int) -> None:
    raw = (PRINTED / f"{name}.txt").read_bytes()
    assert output.failed_tests(output.tail(raw, 40)) == failed


@pytest.mark.parametrize(
    ("name", "named"),
    [
        ("pytest_fail", ["test_fail.py::test_a"]),
        ("node_fail", ["a", "failing tests:"]),
        ("vitest_fail", ["src/zz/fail.test.ts > a"]),
        ("cargo_fail", ["a"]),
        ("unittest_fail", ["test_a (test_fail.T.test_a)"]),
        ("pytest_pass", None),
    ],
)
def test_what_failed_is_told_by_name(name: str, named: list[str] | None) -> None:
    assert output.failures((PRINTED / f"{name}.txt").read_bytes()) == named


@pytest.mark.parametrize("path", sorted(PRINTED.glob("*.txt")), ids=lambda path: path.stem)
def test_only_a_command_that_looks_elsewhere_found_none(path: Path) -> None:
    assert output.found_none(path.read_bytes()) is (path.stem == "vitest_elsewhere")


def test_a_name_is_the_same_wherever_it_stands_and_however_long_it_took() -> None:
    was = b"src/a.ts(12,3): error TS2307: no b\n FAIL  x.test.ts > slow 1204ms\n"
    now = b"src/a.ts(14,9): error TS2307: no b\n FAIL  x.test.ts > slow 88ms\nsrc/c.ts(1,1): error TS1: no\n"
    assert output.anew(output.failures(now), output.failures(was)) == ["src/c.ts(: error TS1: no"]


def test_names_that_are_not_all_of_them_count_for_nothing() -> None:
    assert output.failures(b"FAILED a.py::one - no\n3 failed, 1 passed in 0.04s\n") is None
    many = "".join(f"FAILED a.py::t{n} - no\n" for n in range(output.NAMES_MAX + 1))
    assert output.failures(many.encode()) is None
    assert output.anew(["a"], None) == output.anew(None, ["a"]) == []
