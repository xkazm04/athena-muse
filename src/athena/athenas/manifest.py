"""What is said about her (`manifest.json`), taken value by value into a new object of our own.

The rules are those the trial of the matters was built on (`docs/concepts/athenas/moulds/package.js`, format
`athena-mould/1`), tightened: every key is either known or refuses the whole, at every depth, and the
picture's size is said and compared. What `checked` answers is what is written to the disk and given out;
nobody else's bytes are.
"""

from __future__ import annotations

import json
import re
import typing
from collections.abc import Callable
from typing import Any, cast

from athena.athenas.refused import Refused
from athena.athenas.strict import json_of, keys_of, number_of, numbers_of, one_of, text_of, whole_of
from athena.contracts import (
    ATHENA_BY_MAX,
    ATHENA_FORMAT,
    ATHENA_LINE_MAX,
    ATHENA_NAME_MAX,
    HUE_MAX,
    AthenaColour,
    AthenaCrop,
    AthenaEye,
    AthenaEyes,
    AthenaFace,
    AthenaHeart,
    AthenaMade,
    AthenaManifest,
    AthenaMatter,
    AthenaMouth,
    AthenaPlaces,
    AthenaPose,
    RecipeId,
)

ID = re.compile(r"x-[0-9a-f]{12}")
TEXT_MAX = 64 * 1024  # bytes of a manifest; a real one is about two thousand
SEED_MAX = 2**31 - 1
VERSION_MAX = 1000  # of a recipe
MATTERS: tuple[str, ...] = typing.get_args(AthenaMatter)
#: Her body's first script, and how the parts of a program are named: small letters, in at most two folders.
BODY = "being.js"
_CODE = re.compile(r"(?:[a-z0-9][a-z0-9_-]{0,39}/){0,2}[a-z0-9][a-z0-9_-]{0,39}\.js")
#: Names Windows gives to devices, whatever stands behind the dot.
_DEVICES = re.compile(r"(?:con|prn|aux|nul|com\d|lpt\d)")
_LICENCE = re.compile(r"[A-Za-z0-9][A-Za-z0-9.+-]{0,39}")

_NEEDS = ("format", "id", "name", "line", "seed", "day", "width", "height", "places")
_MAY = ("hues", "matter", "made", "by", "licence", "code")
_MADE: dict[str, tuple[str, ...]] = {
    "matter": MATTERS,
    "colour": typing.get_args(AthenaColour),
    "pose": typing.get_args(AthenaPose),
    "crop": typing.get_args(AthenaCrop),
    "face": typing.get_args(AthenaFace),
    "eyes": typing.get_args(AthenaEyes),
    "heart": typing.get_args(AthenaHeart),
}
#: How far above and below her picture a place may lie: the picture is cut to where she is lit, and a crown or
#: a heart that is not can lie just outside.
_OVER = 0.1


def is_id(value: object) -> bool:
    return isinstance(value, str) and ID.fullmatch(value) is not None


def checked(raw: bytes, width: int, height: int, *, named: bool = True) -> AthenaManifest:
    """The manifest in `raw` for a picture of this size. `named` off lets one through that has no name yet:
    an Athena still being made."""
    said = json_of(raw, TEXT_MAX)
    if said.get("format") != ATHENA_FORMAT:
        known = str(said.get("format", "")).startswith(ATHENA_FORMAT.partition("/")[0] + "/")
        raise Refused("newer" if known else "nothing")
    keys_of(said, _NEEDS, _MAY)
    if not is_id(said["id"]):
        raise Refused("id")
    name = text_of(said["name"], ATHENA_NAME_MAX)
    if named and not name:
        raise Refused("nameless")
    if type(said["day"]) is not bool:
        raise Refused("unread")
    if (whole_of(said["width"], 1, 1_000_000), whole_of(said["height"], 1, 1_000_000)) != (width, height):
        raise Refused("picture_other")
    out: AthenaManifest = {
        "format": ATHENA_FORMAT,
        "id": said["id"],
        "name": name,
        "line": text_of(said["line"], ATHENA_LINE_MAX),
        "seed": whole_of(said["seed"], 0, SEED_MAX),
        "day": said["day"],
        "width": width,
        "height": height,
        "places": _places(said["places"], width, height),
    }
    if "hues" in said:
        hues = said["hues"]
        if not isinstance(hues, list) or len(hues) != 3:
            raise Refused("hues")
        out["hues"] = [whole_of(h, 0, HUE_MAX, "hues") for h in hues]
    if "matter" in said:
        out["matter"] = cast("AthenaMatter", one_of(said["matter"], MATTERS, "matter"))
    if "code" in said:
        out["code"] = code_of(said["code"])
    if ("matter" in out) == ("code" in out):  # what draws her: a matter of ours, or a body of her own
        raise Refused("two_matters" if "matter" in out else "missing")
    if "made" in said:
        out["made"] = made_of(said["made"])
        if out.get("matter", out["made"]["matter"]) != out["made"]["matter"]:
            raise Refused("two_matters")
    if "by" in said and (by := text_of(said["by"], ATHENA_BY_MAX)):
        out["by"] = by
    if "licence" in said:
        out["licence"] = licence_of(said["licence"])
    return out


def written(manifest: AthenaManifest) -> bytes:
    """The one way a manifest is written: the same values give the same bytes."""
    return (json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True) + "\n").encode("utf-8")


def licence_of(value: Any) -> str:
    if not isinstance(value, str) or not _LICENCE.fullmatch(value):
        raise Refused("licence")
    return value


def made_of(value: Any) -> AthenaMade:
    """How she was made: each answer out of its list."""
    said = keys_of(value, ("recipe", "version", *_MADE))
    one_of(said["recipe"], typing.get_args(RecipeId), "made")
    out: dict[str, Any] = {
        "recipe": said["recipe"],
        "version": whole_of(said["version"], 1, VERSION_MAX, "made"),
    }
    for key, allowed in _MADE.items():
        out[key] = one_of(said[key], allowed, "made")
    return cast("AthenaMade", out)


def code_of(value: Any) -> list[str]:
    """The names of her program's parts, her body first. That they may run is decided in `trust.py`."""
    if not isinstance(value, list) or not value or value[0] != BODY:
        raise Refused("code_name")
    for name in value:
        if not isinstance(name, str) or not _CODE.fullmatch(name):
            raise Refused("code_name")
        if any(_DEVICES.fullmatch(p.partition(".")[0]) for p in name.split("/")):
            raise Refused("code_name")
    folders = {"/".join(n.split("/")[:i]) for n in value for i in range(1, n.count("/") + 1)}
    if len(set(value)) != len(value) or folders & set(value):
        raise Refused("code_name")
    return list(value)


# --- where things are in her picture -------------------------------------------------------------------


def _places(value: Any, w: int, h: int) -> AthenaPlaces:
    said = keys_of(value, ("eyes", "mouth", "chin", "crown", "heart"))
    low, high = -h * _OVER, h * (1 + _OVER)

    def row(v: Any) -> list[float]:
        return numbers_of(v, 9, low, high)

    def span(v: Any) -> list[float]:
        ends = numbers_of(v, 2, 0, w)
        if ends[1] - ends[0] < w * 0.015:
            raise Refused("face")
        return ends

    def place(v: Any) -> list[float]:
        if not isinstance(v, list) or len(v) != 2:
            raise Refused("number")
        return [number_of(v[0], 0, w), number_of(v[1], low, high)]

    eyes = said["eyes"]
    if not isinstance(eyes, list) or len(eyes) != 2:
        raise Refused("face")
    out: AthenaPlaces = {
        "eyes": [_eye(e, w, span, row, place) for e in eyes],
        "mouth": _mouth(said["mouth"], h, span, row, low, high),
        "chin": place(said["chin"]),
        "crown": place(said["crown"]),
        "heart": place(said["heart"]),
    }
    left, right = out["eyes"][0]["iris"], out["eyes"][1]["iris"]
    line, mouth = (left[1] + right[1]) / 2, out["mouth"]
    if (
        left[0] >= right[0]
        or out["crown"][1] >= line
        or out["chin"][1] - line < h * 0.06
        or mouth["end"] <= mouth["seam"][4]
    ):
        raise Refused("face")
    return out


_Row = Callable[[Any], list[float]]


def _eye(value: Any, w: int, span: _Row, row: _Row, place: _Row) -> AthenaEye:
    said = keys_of(value, ("x", "crease", "rim", "shut", "iris"))
    iris = said["iris"]
    if not isinstance(iris, list) or len(iris) != 3:
        raise Refused("number")
    return {
        "x": span(said["x"]),
        "crease": row(said["crease"]),
        "rim": row(said["rim"]),
        "shut": row(said["shut"]),
        "iris": [*place(iris[:2]), number_of(iris[2], 2, w * 0.2)],
    }


def _mouth(value: Any, h: int, span: _Row, row: _Row, low: float, high: float) -> AthenaMouth:
    said = keys_of(value, ("x", "seam", "open", "top", "bottom", "fall", "end", "height"))
    return {
        "x": span(said["x"]),
        "seam": row(said["seam"]),
        "open": span(said["open"]),
        "top": row(said["top"]),
        "bottom": row(said["bottom"]),
        "fall": numbers_of(said["fall"], 9, 0, h * 0.3),
        "end": number_of(said["end"], low, high),
        "height": number_of(said["height"], 1, h * 0.3),
    }
