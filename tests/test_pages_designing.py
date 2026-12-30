"""The texts Athena designs by: what they name is there, and the page they show keeps to what they say."""

from __future__ import annotations

import json
import re
from pathlib import Path

import athena.pages
from athena.pages import theme, wish, write

PAGES = Path(athena.pages.__file__).parent
LOOK = PAGES / "looks" / "scene"


def text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def example() -> str:
    return text(LOOK / "example.html")


def test_everything_that_is_named_is_there() -> None:
    for home, name in (
        (PAGES, "DESIGNING.md"),
        (LOOK, "LOOK.md"),
        (LOOK, "DRAWING.md"),
        (PAGES, "MENDING.md"),
    ):
        for file in set(re.findall(r"`([\w/]+\.(?:md|css|html|json|js))`", text(home / name))):
            assert (home / file).is_file() or (PAGES / file).is_file(), f"{name} names {file}"


def test_no_text_has_a_place_left_to_fill() -> None:
    for file in (PAGES / "DESIGNING.md", PAGES / "MENDING.md", LOOK / "LOOK.md", LOOK / "DRAWING.md"):
        assert not re.search(r"%[A-Z]+%", text(file)), file.name


def test_what_holds_for_every_page_takes_no_scene_for_granted() -> None:
    """There will be other looks: only the look with a scene speaks of its line, its board and its classes."""
    said = text(PAGES / "DESIGNING.md")
    for word in (".board", ".trail", ".fact", "lit line", "the bird"):
        assert word not in said, word


def test_the_example_calls_only_what_a_page_can_call() -> None:
    told = text(PAGES / "CALLS.md") + text(PAGES / "DESIGNING.md")
    for name in set(re.findall(r"\bathena\.(\w+)", example())):
        assert re.search(rf"\bathena\.{name}\b", told), name


def test_the_example_uses_only_variables_that_are_there() -> None:
    there = set(re.findall(r"(--[\w-]+)\"?\s*:", text(LOOK / "look.css") + example()))
    there |= set(re.findall(r"--[a-z][\w-]*", text(PAGES / "CALLS.md")))
    assert set(re.findall(r"var\((--[\w-]+)", example())) <= there


def test_no_type_under_the_floor_and_nothing_made_from_text() -> None:
    for code in (example(), text(LOOK / "look.css")):
        sizes = [float(n) for n in re.findall(r"font-?[sS]ize:\s*\"?(?:clamp\()?([\d.]+)px", code)]
        assert all(size >= 15 for size in sizes)
        assert "innerHTML" not in code and "http" not in code


def test_every_word_of_hers_says_what_it_rests_on() -> None:
    for name, said in json.loads(text(LOOK / "example.json")).items():
        assert said.get("name") or said.get("line"), name
        assert said["rests_on"] and all(":" in one for one in said["rests_on"]), name


def test_the_look_is_told_with_the_faces_there_are_and_two_that_can_be_worn() -> None:
    said = text(PAGES / "THEME.md")
    told = said[said.index("- `faces`") : said.index("- `weight`")]
    assert set(re.findall(r"`([A-Z][\w ]+)`", told)) == set(theme.FACES)
    _, *two = (
        json.loads(b) if "..." not in b else None for b in re.findall(r"```json\n(.*?)\n```", said, re.S)
    )
    assert len(two) == 2 and all(write.worn(one) for one in two)


def test_larger_letters_know_the_sizes_a_page_has() -> None:
    """The line that makes them larger is made of the frame's sizes and of the two the scene's sheet adds."""
    scene, frame = text(LOOK / "look.css"), text(PAGES / "frame" / "look.css")
    for name, size in wish._SCENE_TYPE.items():
        assert f"--{name}:{size.replace(', ', ',')}" in scene
    for name, px in theme._TYPE.items():
        assert f"--{name}: {px}px" in frame
    assert "--t-say: clamp(34px, 5.4vh, 46px)" in frame and "--hand: 46px" in frame
