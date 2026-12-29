"""Recipes: how something is made step by step with Athena, as data (ADR 0192). The one there is,
`athena.json`, lies beside this file and is read by the rules of `format.py` like any other."""

from __future__ import annotations

from functools import cache
from pathlib import Path

from athena.recipes.format import VERSIONS, Read, read

HERE = Path(__file__).parent


@cache
def shipped() -> dict[str, Read]:
    """The recipes that came with the app, by their id."""
    return {id: read((HERE / f"{id}.json").read_bytes()) for id in VERSIONS}
