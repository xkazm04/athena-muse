"""A recipe as a file (`athena-recipe/1`): the steps something is made in and, for each, what Athena asks, in
which order and with which options (ADR 0192).

It is read as strictly as if a stranger had written it: a key, a step, a question or an option nobody here
knows refuses the whole, and so does a kind there is no maker for. It holds no sentence: what a question and
its options say are codes (`codes/makings.py`), found by their names, so a file can never bring words of its
own to the person or to a model."""

from __future__ import annotations

import typing
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from typing import Any, cast

from athena.athenas.refused import Refused as NotRead
from athena.athenas.strict import json_of
from athena.codes import said
from athena.contracts import (
    RECIPE_FORMAT,
    AthenaColour,
    AthenaCrop,
    AthenaEyes,
    AthenaFace,
    AthenaHeart,
    AthenaMatter,
    AthenaPose,
    MakingField,
    Recipe,
    RecipeId,
    RecipeKind,
    RecipeStep,
)
from athena.errors import ApiError

BYTES_MAX = 64 * 1024
MOST_MAX = 10  # questions she puts before she offers to draw
#: A project's own page: known by name so that its refusal can say more than that nobody knows it.
RESERVED_KIND = "design"
#: Each recipe there is with its newest version here. A file that says more was made by a newer Athena.
VERSIONS: dict[str, int] = {"athena": 1}

STEPS: tuple[str, ...] = typing.get_args(RecipeStep)
#: What is decided one by one, each with every value it takes.
FIELDS: dict[str, tuple[str, ...]] = {
    "matter": typing.get_args(AthenaMatter),
    "colour": typing.get_args(AthenaColour),
    "pose": typing.get_args(AthenaPose),
    "crop": typing.get_args(AthenaCrop),
    "face": typing.get_args(AthenaFace),
    "eyes": typing.get_args(AthenaEyes),
    "heart": typing.get_args(AthenaHeart),
}
assert tuple(FIELDS) == typing.get_args(MakingField)
#: What there is one value of: decided from the start, never asked about and never open.
FIXED: dict[str, str] = {field: values[0] for field, values in FIELDS.items() if len(values) == 1}
#: Two answers that never stand together: a head alone has no chest for a light to glow in.
NEVER_BOTH: dict[str, str] = {"crop": "face", "heart": "chest"}
#: What each step may ask. A question named for a field offers its values; the others want words or a press.
QUESTIONS: dict[str, frozenset[str]] = {
    "talk": frozenset({*FIELDS, "who"}),
    "rounds": frozenset({"round"}),
    "alive": frozenset(),
    "day": frozenset({"day"}),
    "finish": frozenset({"name"}),
}
#: A recipe may leave out the day, and nothing else.
_NEEDED = tuple(s for s in STEPS if s != "day")
OPTIONS_MIN = 2


def against(field: str, value: str | None, made: Mapping[str, str]) -> str | None:
    """The field whose answer in `made` cannot stand beside this one; None when they go together."""
    if NEVER_BOTH.get(field, "") != value:
        return None
    other = next(f for f in NEVER_BOTH if f != field)
    return other if made.get(other) == NEVER_BOTH[other] else None


class Refused(ApiError):
    """The file is no recipe this Athena can follow. `kind` is the end of its code."""

    def __init__(self, kind: str) -> None:
        super().__init__("bad_request", said(f"makings.recipe.{kind}"))
        self.kind = kind


@dataclass(frozen=True)
class Question:
    id: str
    options: tuple[str, ...] = ()

    @property
    def field(self) -> MakingField | None:
        return cast("MakingField", self.id) if self.id in FIELDS else None


@dataclass(frozen=True)
class Step:
    step: RecipeStep
    asks: tuple[Question, ...]
    most: int = 0  # of the talk: so many of the first she asks by herself, then she offers to draw


@dataclass(frozen=True)
class Read:
    """A recipe that held. `raw` is what was read, for a making to keep the one it began with."""

    id: RecipeId
    kind: RecipeKind
    version: int
    steps: tuple[Step, ...]
    raw: dict[str, Any]

    @property
    def wire(self) -> Recipe:
        return {
            "id": self.id,
            "kind": self.kind,
            "version": self.version,
            "steps": [s.step for s in self.steps],
        }

    def step(self, name: str) -> Step | None:
        return next((s for s in self.steps if s.step == name), None)

    def question(self, id: str) -> Question | None:
        return next((q for s in self.steps for q in s.asks if q.id == id), None)


def read(raw: bytes) -> Read:
    """The recipe in a file, or `Refused` with the sentence that says why not."""
    try:
        value = json_of(raw, BYTES_MAX)
    except NotRead:
        raise Refused("unread") from None
    return of(value)


def of(value: dict[str, Any]) -> Read:
    name, _, number = str(value.get("format", "")).partition("/")
    known, _, ours = RECIPE_FORMAT.partition("/")
    if name != known or not number.isdecimal():
        raise Refused("unread")
    if number != ours:  # said before anything else: a newer one may hold keys nobody here knows
        raise Refused("newer" if int(number[:9]) > int(ours) else "unread")
    _keys(value, ("format", "id", "kind", "version", "steps"))
    if value["kind"] == RESERVED_KIND:
        raise Refused("design")
    if value["kind"] not in typing.get_args(RecipeKind) or value["id"] not in VERSIONS:
        raise Refused("kind")
    version = value["version"]
    if type(version) is not int or version < 1:
        raise Refused("unread")
    if version > VERSIONS[value["id"]]:
        raise Refused("newer")
    return Read(value["id"], value["kind"], version, _steps(value["steps"]), value)


def _keys(value: Any, needs: Collection[str], may: Collection[str] = ()) -> None:
    if not isinstance(value, dict) or not set(needs) <= set(value):
        raise Refused("unread")
    if not set(value) <= {*needs, *may}:
        raise Refused("unknown")


def _steps(value: Any) -> tuple[Step, ...]:
    if not isinstance(value, list):
        raise Refused("unread")
    out = tuple(_step(s) for s in value)
    names = [s.step for s in out]
    if names != [s for s in STEPS if s in names] or not set(_NEEDED) <= set(names):
        raise Refused("step")  # one twice, one missing, or in an order nobody can follow
    asked = [q.id for s in out for q in s.asks]
    if len(set(asked)) != len(asked):
        raise Refused("ask")
    return out


def _step(value: Any) -> Step:
    _keys(value, ("step", "asks"), ("most",))
    name, most = value["step"], value.get("most", 0)
    if name not in STEPS:
        raise Refused("step")
    if not isinstance(value["asks"], list):
        raise Refused("unread")
    if ("most" in value) != (name == "talk") or type(most) is not int:
        raise Refused("unread")
    if name == "talk" and not 1 <= most <= MOST_MAX:
        raise Refused("unread")
    asks = tuple(_question(name, q) for q in value["asks"])
    if name == "talk" and not asks:
        raise Refused("ask")
    return Step(name, asks, most)


def _question(step: str, value: Any) -> Question:
    _keys(value, ("id",), ("options",))
    id = value["id"]
    if not isinstance(id, str) or id not in QUESTIONS[step]:
        raise Refused("ask")
    if ("options" in value) != (id in FIELDS):
        raise Refused("ask")
    options = value.get("options", [])
    if not isinstance(options, list) or not all(isinstance(o, str) for o in options):
        raise Refused("unread")
    if id in FIELDS and (
        len(options) < OPTIONS_MIN or len(set(options)) != len(options) or not set(options) <= {*FIELDS[id]}
    ):
        raise Refused("ask")
    return Question(id, tuple(options))
