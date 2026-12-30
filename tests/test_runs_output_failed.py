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
