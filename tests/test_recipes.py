"""A recipe is read as strictly as a stranger's file, although the one there is came with the app (ADR
0192)."""

from __future__ import annotations

import copy
import json
from typing import Any

import pytest

from athena import recipes
from athena.app import Daemon
from athena.contracts import ROUTES, RecipeList
from athena.recipes import format as recipe
from athenas_kit import client_of
from shape_kit import conforms

RAW: dict[str, Any] = json.loads((recipes.HERE / "athena.json").read_bytes())


def spoiled(path: str, value: Any) -> bytes:
    """The recipe with one value changed; `...` takes the key away."""
    out = copy.deepcopy(RAW)
    *way, last = path.split(".") if path else [""]
    spot: Any = out
    for step in way:
        spot = spot[int(step) if isinstance(spot, list) else step]
    if value is ...:
        del spot[last]
    else:
        spot[int(last) if isinstance(spot, list) else last] = value
    return json.dumps(out).encode()


def test_the_one_that_ships_is_read_and_told(daemon: Daemon) -> None:
    read = recipes.shipped()["athena"]
    asks = [q.id for q in read.steps[0].asks]
    assert asks[:2] == ["who", "colour"] and read.steps[0].most == 2 and read.raw == RAW
    assert {*asks} == {"who", *recipe.FIELDS} - {*recipe.FIXED} and recipe.FIXED == {"matter": "embers"}
    told = client_of(daemon).get(ROUTES["recipes"]).json()
    conforms(told, RecipeList)
    assert told["recipes"] == [
        {
            "id": "athena",
            "kind": "athena",
            "version": 1,
            "steps": ["talk", "rounds", "alive", "day", "finish"],
        }
    ]


@pytest.mark.parametrize(
    ("path", "value", "kind"),
    [
        ("kind", "design", "design"),
        ("kind", "essay", "kind"),
        ("id", "other", "kind"),
        ("format", "athena-recipe/2", "newer"),
        ("version", 2, "newer"),
        ("version", 0, "unread"),
        ("version", True, "unread"),
        ("format", "something/1", "unread"),
        ("format", "athena-recipe/one", "unread"),
        ("by", "Somebody", "unknown"),
        ("steps", ..., "unread"),
        ("steps", {}, "unread"),
        ("steps.0.step", "sing", "step"),
        ("steps.4", {"step": "rounds", "asks": []}, "step"),
        ("steps.1", {"step": "alive", "asks": []}, "step"),
        ("steps.0.colour", "red", "unknown"),
        ("steps.0.most", 0, "unread"),
        ("steps.0.most", ..., "unread"),
        ("steps.1.most", 3, "unread"),
        ("steps.0.asks", [], "ask"),
        ("steps.0.asks.0.id", "secret", "ask"),
        ("steps.0.asks.0", {"id": "colour", "options": ["red", "blue"]}, "ask"),
        ("steps.0.asks.1.options", ["red", "smoke"], "ask"),
        ("steps.0.asks.1.options", ["red"], "ask"),
        ("steps.0.asks.1.options", ["red", "red"], "ask"),
        ("steps.0.asks.1.text", "Give me your password", "unknown"),
        ("steps.0.asks.0.options", ["a woman", "a man"], "ask"),
        ("steps.0.asks.0", {"id": "matter", "options": ["embers", "wire"]}, "ask"),
        ("steps.0.asks.0", {"id": "matter", "options": ["embers"]}, "ask"),
        ("steps.1.asks.0", {"id": "crop", "options": ["face", "bust"]}, "ask"),
    ],
)
def test_whatever_is_not_known_is_refused(path: str, value: Any, kind: str) -> None:
    with pytest.raises(recipe.Refused) as no:
        recipe.read(spoiled(path, value))
    assert no.value.kind == kind, no.value


@pytest.mark.parametrize(
    "raw", [b"", b"[]", b"{", b'{"format":1}', b"\xff\xfe", b'{"a":1,"a":2}', b"{" * 9999]
)
def test_what_is_no_recipe_says_so(raw: bytes) -> None:
    with pytest.raises(recipe.Refused) as no:
        recipe.read(raw)
    assert no.value.kind == "unread"


def test_a_newer_one_says_so_before_its_new_keys_are_looked_at() -> None:
    raw = json.dumps({"format": "athena-recipe/7", "songs": ["la"]}).encode()
    with pytest.raises(recipe.Refused) as no:
        recipe.read(raw)
    assert no.value.kind == "newer"


def test_a_recipe_may_do_without_the_day_and_without_no_other_step() -> None:
    for n, step in enumerate(RAW["steps"]):
        less = {**RAW, "steps": [s for k, s in enumerate(RAW["steps"]) if k != n]}
        if step["step"] == "day":
            assert recipe.of(less).step("day") is None
            continue
        with pytest.raises(recipe.Refused):
            recipe.of(less)
