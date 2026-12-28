"""The texts Athena designs by: their companions are there, and the examples keep to what the texts say."""

from __future__ import annotations

import re
from pathlib import Path

import athena.pages

PAGES = Path(athena.pages.__file__).parent


def text(name: str) -> str:
    return (PAGES / name).read_text(encoding="utf-8")


def examples() -> list[str]:
    return re.findall(r"```html\n(.*?)```", text("EXAMPLES.md"), re.S)


def test_every_companion_that_is_named_is_there() -> None:
    named = set(re.findall(r"`([A-Z]+\.md)`", text("DESIGNING.md")))
    assert named == {"USING.md", "EXAMPLES.md", "CALLS.md", "LOOKING.md", "MENDING.md"}
    assert all((PAGES / name).is_file() for name in named)


def test_the_examples_call_only_what_a_page_can_call() -> None:
    assert len(examples()) == 3
    for code in examples():
        for name in set(re.findall(r"\bathena\.(\w+)", code)):
            assert re.search(rf"\bathena\.{name}\b", text("CALLS.md")), name


def test_the_examples_use_only_variables_of_the_look_or_their_own() -> None:
    told = set(re.findall(r"--[a-z][\w-]*", text("CALLS.md") + text("DESIGNING.md")))
    for code in examples():
        own = set(re.findall(r"(--[\w-]+)\"?\s*:", code))
        assert set(re.findall(r"var\((--[\w-]+)", code)) <= told | own


def test_no_example_sets_type_under_the_floor_or_a_colour_as_a_number() -> None:
    for code in examples():
        sizes = [float(n) for n in re.findall(r"font-?[sS]ize:\s*\"?([\d.]+)px", code)]
        assert all(size >= 15 for size in sizes)
        assert set(re.findall(r"#[0-9a-fA-F]{3,8}\b", code)) <= {"#fff"}  # the white of a sheet of paper
        assert "innerHTML" not in code and "http" not in code
