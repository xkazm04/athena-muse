"""A project's own look (`pages/theme.py`): every name for both lights, nothing that cannot be read, and
in the page all of it stands in the place of the window's colours."""

from __future__ import annotations

import colorsys
import random
import re
from importlib import resources
from typing import Any

import pytest

from athena.pages import compose, kept, theme

DAY = {"ground": "#f0f0ec", "panel": "#faf9f5", "ink": "#19191d", "accent": "#ad2c0f", "waits": "#5842bc"}
NIGHT = {"ground": "#19191d", "panel": "#28282e", "ink": "#f6f5f0", "accent": "#ff7959", "waits": "#b9abff"}
LABEL: dict[str, Any] = {
    "name": "Record label",
    "faces": {"say": "Archivo", "read": "Archivo", "figure": "IBM Plex Mono"},
    "corners": "square",
    "weight": 700,
    "size": 1.0,
    "day": DAY,
    "night": NIGHT,
}
WORDS = ("ink", "ink-2", "ink-3", "accent", "you", *theme._STATES, *theme._SORTS)


def test_both_lights_bind_the_same_names_and_these_are_the_frames() -> None:
    worn = theme.read(LABEL)
    day, night = theme.bind(worn, "light"), theme.bind(worn, "dark")
    assert day.keys() == night.keys()
    sheet = resources.files("athena").joinpath("pages", "frame", "look.css").read_text(encoding="utf-8")
    named = set(re.findall(r"--([a-z0-9-]+):", sheet[: sheet.index("@layer look")]))
    # what is left to the frame: distances, movement, and what it makes of the names above by itself
    left = {
        "mono",
        "serif",
        "s-1",
        "s-2",
        "s-3",
        "s-4",
        "s-5",
        "ease",
        "shadow",
        "lift",
        "raise",
        "raise-2",
        "edge",
    }
    assert named - day.keys() == left
    assert day.keys() <= named
    assert all(compose._WORN.fullmatch(v) for k, v in day.items() if not k.startswith("face"))


def test_nothing_that_somebody_chooses_comes_out_unreadable() -> None:
    dice = random.Random(7)

    def one(low: float, high: float) -> str:
        rgb = colorsys.hls_to_rgb(dice.random(), dice.uniform(low, high), dice.random())
        return "#" + "".join(f"{round(255 * c):02x}" for c in rgb)

    for _ in range(150):
        day = {"ground": one(0.88, 1), "ink": one(0, 1), "accent": one(0, 1), "waits": one(0, 1)}
        night = {"ground": one(0, 0.12), "ink": one(0, 1), "accent": one(0, 1), "waits": one(0, 1)}
        try:
            worn = theme.read({**LABEL, "day": day, "night": night})
        except theme.Unfit as why:
            assert re.match(r"(day|night)\.\w+", str(why))
            continue
        for look in ("light", "dark"):
            got = theme.bind(worn, look)
            for word in WORDS:
                for ground in ("ground", "panel", "raised"):
                    assert theme.contrast(got[word], got[ground]) >= theme.WORDS, (word, ground, day, night)
            assert theme.contrast(got["on-accent"], got["accent"]) >= theme.WORDS


@pytest.mark.parametrize(
    ("change", "says"),
    [
        ({"name": ""}, "name"),
        ({"faces": {"say": "Comic Sans", "read": "Archivo", "figure": "Archivo"}}, "faces.say"),
        ({"corners": "wavy"}, "corners"),
        ({"size": 0.8}, "size"),
        ({"size": True}, "size"),
        ({"weight": 900}, "weight"),
        ({"day": {**DAY, "ground": "#101010"}}, "day.ground"),
        ({"night": {**NIGHT, "ground": "#fafafa"}}, "night.ground"),
        ({"day": {**DAY, "accent": "red;}"}}, "day.accent"),
        ({"day": {**DAY, "panel": "#000000"}}, "day.panel"),
        ({"night": None}, "night"),
    ],
)
def test_a_choice_that_does_not_fit_says_which(change: dict[str, Any], says: str) -> None:
    with pytest.raises(theme.Unfit, match=re.escape(says)):
        theme.read({**LABEL, **change})


def _page(worn: Any, look: str = "dark") -> str:
    c = kept.case()
    given = compose.given(c["own"], c["promise"], c["records"])
    dress = {"ground": "rgb(1, 2, 3)", "calm": "1"}
    return compose.page(
        kept.html(), c["own"], given, day=c["day"], look=look, began="", dress=dress, theme=worn
    )[0].decode()


def test_the_page_wears_it_whole_and_keeps_the_wish_that_nothing_moves() -> None:
    own, without = _page(theme.read(LABEL)), _page(None)
    assert "--ground:#19191d" in own and "rgb(1, 2, 3)" not in own
    assert "data-own" in own.split("<head>")[0] and "data-calm" in own.split("<head>")[0]
    assert 'font-family:"Archivo"' in own and 'font-family:"IBM Plex Mono"' in own
    assert 'font-family:"Archivo"' not in without and "rgb(1, 2, 3)" in without
    assert "data-own" not in without.split("<head>")[0]


def test_every_face_lies_in_the_app_with_its_licence() -> None:
    at = resources.files("athena").joinpath("pages", "frame", "fonts")
    for file, weights in theme.FACES.values():
        assert "SIL Open Font License" in at.joinpath(f"{file}-LICENSE.txt").read_text(
            encoding="utf-8"
        ).replace("OPEN FONT LICENSE", "Open Font License")
        for weight in weights:
            kind = "wght" if " " in weight else weight
            for part in ("latin", "latin-ext"):
                assert at.joinpath(f"{file}-{part}-{kind}-normal.woff2").is_file(), file
