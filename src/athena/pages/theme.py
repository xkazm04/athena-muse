"""The look a project wears on its page: a few choices of its own (`PageTheme`), and out of them every name
the page's code knows (`frame/look.css`, told in CALLS.md), for day and for night.

A page never writes a colour, a face or a corner of its own; it uses names. So a look is a complete set of
values for these names and nothing else: no layout, no words, no name that only one look has.

**Kept are the choices, never what was worked out of them** (`rules` says by which arithmetic they were
made): a name that is added later is then there for every look there is.

**What cannot be read does not come out of here.** Every colour that words are written in is moved lighter
or darker, its hue kept, until it stands 4.5 to 1 (`WORDS`) on each ground they stand on; `read` refuses a
choice for which that cannot be done, with the reason in words she can mend it by.

**What lies under everything is quiet.** Nobody works for a day on a strong colour from edge to edge: ground
and panel lose colour until they hold no more than `QUIET`, their hue and lightness kept (`quiet`). What tells
one project from another is its accent, its faces, its corners and how the panel lies on the ground."""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any, cast, get_args

from athena.contracts import PageTheme, ThemeCorners, ThemeFace

#: The arithmetic below. Another number whenever the same choices would come out as other colours.
RULES = 1
#: So far words stand from what is behind them, running words, and marks that are no words.
WORDS, INK, MARKS = 4.5, 7.0, 3.0
#: The most colour (OKLab chroma) a ground and a panel hold, a little more than the three pages the owner took
#: do. Measured there, ground / the strongest surface on it: music 0.005 / 0.005 by day and 0.008 / 0.011 at
#: night, letters 0.003 / 0.020 and 0.030 / 0.043, bakery 0.012 / 0.012 and 0.025 / 0.033.
QUIET = {"day": {"ground": 0.016, "panel": 0.022}, "night": {"ground": 0.034, "panel": 0.044}}
SIZE_MIN, SIZE_MAX = 1.0, 1.25
#: family -> (file in frame/fonts, the weights that lie there; one entry with a range is one file for all)
FACES: dict[str, tuple[str, tuple[str, ...]]] = {
    "Archivo": ("archivo", ("100 900",)),
    "Archivo Narrow": ("archivo-narrow", ("400 700",)),
    "Barlow": ("barlow", ("400", "600", "700")),
    "Barlow Condensed": ("barlow-condensed", ("400", "600", "700")),
    "Bricolage Grotesque": ("bricolage-grotesque", ("200 800",)),
    "Figtree": ("figtree", ("300 900",)),
    "Fraunces": ("fraunces", ("100 900",)),
    "Geist": ("geist", ("100 900",)),
    "Geist Mono": ("geist-mono", ("100 900",)),
    "Hanken Grotesk": ("hanken-grotesk", ("100 900",)),
    "IBM Plex Mono": ("ibm-plex-mono", ("400", "600", "700")),
    "IBM Plex Sans": ("ibm-plex-sans", ("100 700",)),
    "Instrument Serif": ("instrument-serif", ("400",)),
    "Newsreader": ("newsreader", ("200 800",)),
    "Source Serif 4": ("source-serif-4", ("200 900",)),
    "Work Sans": ("work-sans", ("100 900",)),
    "Zilla Slab": ("zilla-slab", ("400", "600", "700")),
}
_SERIFS = {"Fraunces", "Instrument Serif", "Newsreader", "Source Serif 4", "Zilla Slab"}
_MONO = {"Geist Mono", "IBM Plex Mono"}
#: corners: of a surface, of a field, of a mark, of what is pressed
_CORNERS: dict[str, tuple[str, str, str, str]] = {
    "square": ("3px", "2px", "2px", "3px"),
    "soft": ("14px", "9px", "6px", "10px"),
    "round": ("24px", "14px", "8px", "999px"),
}
#: The sorts of things, by the names a page knows, and what they are when a look says nothing (hue, chroma).
_SORTS: dict[str, tuple[float, float]] = {
    "sky": (245, 0.11),
    "amber": (68, 0.12),
    "rose": (10, 0.13),
    "mint": (158, 0.11),
    "violet": (292, 0.12),
    "sand": (85, 0.05),
}
#: Danger is red and what is well is green in every look; only how light they are is fitted.
_STATES: dict[str, tuple[float, float]] = {"good": (155, 0.14), "warn": (75, 0.13), "bad": (24, 0.18)}
_TYPE = {"t-title": 27, "t-lead": 21, "t-read": 17, "t-note": 15}

Lab = tuple[float, float, float]


# --- colours ---------------------------------------------------------------------------------------------


def _rgb(hexed: str) -> tuple[float, float, float]:
    return (int(hexed[1:3], 16) / 255, int(hexed[3:5], 16) / 255, int(hexed[5:7], 16) / 255)


def _linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else float(((c + 0.055) / 1.055) ** 2.4)


def _curved(c: float) -> float:
    return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def contrast(a: str, b: str) -> float:
    """How far two colours stand from each other, as WCAG counts it: 1 to 21."""

    def light(x: str) -> float:
        r, g, b_ = (_linear(c) for c in _rgb(x))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b_

    hi, lo = sorted((light(a), light(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def _lab(hexed: str) -> Lab:
    """OKLab: lightness 0 to 1, and two axes of colour."""
    r, g, b = (_linear(c) for c in _rgb(hexed))
    x = math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    y = math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    z = math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return (
        0.2104542553 * x + 0.7936177850 * y - 0.0040720468 * z,
        1.9779984951 * x - 2.4285922050 * y + 0.4505937099 * z,
        0.0259040371 * x + 0.7827717662 * y - 0.8086757660 * z,
    )


def _hexed(lab: Lab) -> str:
    """The colour on a screen; one that no screen shows loses colour until one does, never its lightness."""
    light, a, b = min(1.0, max(0.0, lab[0])), lab[1], lab[2]
    for step in range(41):
        k = 1 - step / 40
        x, y, z = (
            (light + p * a * k + q * b * k) ** 3
            for p, q in (
                (0.3963377774, 0.2158037573),
                (-0.1055613458, -0.0638541728),
                (-0.0894841775, -1.2914855480),
            )
        )
        rgb = (
            4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
            -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
            -0.0041960863 * x - 0.7034186147 * y + 1.7076147010 * z,
        )
        if all(-0.0005 <= c <= 1.0005 for c in rgb):
            break
    return "#" + "".join(f"{round(255 * _curved(min(1.0, max(0.0, c)))):02x}" for c in rgb)


def _mix(a: str, b: str, part: float) -> str:
    """`a` with `part` of `b` in it."""
    one, two = _lab(a), _lab(b)
    return _hexed(cast(Lab, tuple(p * (1 - part) + q * part for p, q in zip(one, two, strict=True))))


def _of(light: float, hue: float, chroma: float) -> str:
    return _hexed((light, chroma * math.cos(math.radians(hue)), chroma * math.sin(math.radians(hue))))


def _dark(ground: str) -> bool:
    return _lab(ground)[0] < 0.5


def _fit(colour: str, grounds: Sequence[str], least: float) -> str | None:
    """The nearest colour of the same hue that stands `least` from every ground, away from them first."""
    light, a, b = _lab(colour)
    up = _dark(grounds[0])
    for way in (1, -1) if up else (-1, 1):
        for step in range(0, 101):
            at = light + way * step / 100
            if not 0 <= at <= 1:
                break
            tried = _hexed((at, a, b))
            if min(contrast(tried, g) for g in grounds) >= least:
                return tried
    return None


def _calm(colour: str, most: float) -> str:
    """The colour with no more chroma than `most`, as light as it was and of the same hue."""
    light, a, b = _lab(colour)
    held = math.hypot(a, b)
    # half a step of a screen's colour is let pass, so that what came out of here stays as it is
    return colour if held <= most + 0.002 else _hexed((light, a * most / held, b * most / held))


def quiet(theme: PageTheme) -> PageTheme:
    """The look with its grounds and panels as quiet as they are worn; the rest as it was chosen."""
    out: dict[str, Any] = {**theme}
    for name, most in QUIET.items():
        light: Any = out[name]
        out[name] = {**light, **{k: _calm(light[k], m) for k, m in most.items() if light.get(k)}}
    return cast(PageTheme, out)


# --- the choices ------------------------------------------------------------------------------------------

_HEX = re.compile(r"#[0-9a-fA-F]{6}")


class Unfit(ValueError):
    """A look that cannot be worn; the reason is written for whoever chose it."""


def _light(given: Any, name: str) -> dict[str, Any]:
    if not isinstance(given, Mapping):
        raise Unfit(f"{name}: is missing")
    out: dict[str, Any] = {}
    for key in ("ground", "ink", "accent", "waits"):
        if not (isinstance(given.get(key), str) and _HEX.fullmatch(given[key])):
            raise Unfit(f"{name}.{key}: a colour like #1c2523 is needed")
        out[key] = given[key].lower()
    if (panel := given.get("panel")) is not None:
        if not (isinstance(panel, str) and _HEX.fullmatch(panel)):
            raise Unfit(f"{name}.panel: a colour like #1c2523 is needed")
        out["panel"] = panel.lower()
    if (sorts := given.get("sorts")) is not None:
        if not (
            isinstance(sorts, list)
            and len(sorts) <= len(_SORTS)
            and all(isinstance(s, str) and _HEX.fullmatch(s) for s in sorts)
        ):
            raise Unfit(f"{name}.sorts: at most six colours like #1c2523")
        out["sorts"] = [s.lower() for s in sorts]
    light = _lab(out["ground"])[0]
    if name == "day" and light < 0.72:
        raise Unfit("day.ground: too dark for the day")
    if name == "night" and light > 0.42:
        raise Unfit("night.ground: too light for the night")
    return out


def read(given: Any) -> PageTheme:
    """What somebody chose, held to its shape and tried for both lights. Raises `Unfit` with the reason."""
    if not isinstance(given, Mapping):
        raise Unfit("a look is an object")
    name = given.get("name")
    if not (isinstance(name, str) and 0 < len(name.strip()) <= 40):
        raise Unfit("name: one to forty letters")
    faces = given.get("faces")
    if not isinstance(faces, Mapping):
        raise Unfit("faces: is missing")
    for use in ("say", "read", "figure"):
        if faces.get(use) not in FACES:
            raise Unfit(f"faces.{use}: one of {', '.join(FACES)}")
    if (corners := given.get("corners", "soft")) not in _CORNERS:
        raise Unfit(f"corners: one of {', '.join(_CORNERS)}")
    size, weight = given.get("size", 1.0), given.get("weight", 600)
    if isinstance(size, bool) or not isinstance(size, int | float) or not SIZE_MIN <= size <= SIZE_MAX:
        raise Unfit(f"size: a number from {SIZE_MIN} to {SIZE_MAX}")
    if isinstance(weight, bool) or not isinstance(weight, int) or not 400 <= weight <= 800:
        raise Unfit("weight: a whole number from 400 to 800")
    out = {
        "name": name.strip(),
        "faces": {use: faces[use] for use in ("say", "read", "figure")},
        "corners": corners,
        "weight": weight,
        "size": float(size),
        "day": _light(given.get("day"), "day"),
        "night": _light(given.get("night"), "night"),
        "rules": RULES,
    }
    theme = cast(PageTheme, out)
    for look in ("light", "dark"):
        bind(theme, look)
    return theme


# --- every name -------------------------------------------------------------------------------------------


def _family(name: str) -> str:
    last = (
        "ui-monospace, Consolas, monospace"
        if name in _MONO
        else "Georgia, serif"
        if name in _SERIFS
        else "system-ui, sans-serif"
    )
    return f'"{name}", "Noto Kufi Arabic", {last}'


def files(theme: PageTheme) -> dict[str, tuple[str, tuple[str, ...]]]:
    """The faces this look needs, beside those every page has."""
    faces, there = theme["faces"], ("Geist", "Geist Mono", "Instrument Serif")
    return {f: FACES[f] for f in (faces["say"], faces["read"], faces["figure"]) if f not in there}


def bind(theme: PageTheme, look: str) -> dict[str, str]:
    """Every name with its value, for `look` "light" or "dark". The same names whatever the look is."""
    light = quiet(theme)["day" if look == "light" else "night"]
    where = "day" if look == "light" else "night"
    ground, dark = light["ground"], _dark(light["ground"])
    panel = light.get("panel") or _mix(ground, "#ffffff", 0.07 if dark else 0.62)
    if _dark(panel) != dark:
        raise Unfit(f"{where}.panel: as light or as dark as the ground, or no ink can be read on both")

    def held(colour: str, least: float, name: str, on: Sequence[str]) -> str:
        fitted = _fit(colour, on, least)
        if fitted is None:
            raise Unfit(f"{where}.{name}: nothing of this hue can be read on this ground and panel")
        return fitted

    plain = [ground, panel]
    ink = held(light["ink"], INK, "ink", plain)
    # what is raised a little stands on the panel too, and words stand on it
    raised = _mix(panel, ink, 0.09)
    grounds = [*plain, raised]
    ink = held(ink, INK - 1, "ink", grounds)
    accent = held(light["accent"], WORDS, "accent", grounds)
    waits = held(light["waits"], WORDS, "waits", grounds)
    on_accent = max((ground, ink, "#ffffff", "#0b0b0c"), key=lambda c: contrast(c, accent))
    if contrast(on_accent, accent) < WORDS:
        raise Unfit(f"{where}.accent: no words can be read on it")
    at = 0.8 if dark else 0.46
    states = {k: held(_of(at, *v), WORDS, k, grounds) for k, v in _STATES.items()}
    own = light.get("sorts", [])
    sorts = {
        k: held(own[i] if i < len(own) else _of(at, *v), WORDS, f"sorts[{i}]", grounds)
        for i, (k, v) in enumerate(_SORTS.items())
    }
    ink_2 = held(_mix(ink, ground, 0.27), WORDS, "ink", grounds)
    size, corners = theme["size"], _CORNERS[theme["corners"]]
    return {
        "ground": ground,
        "ground-2": _mix(ground, ink, 0.045),
        "surface": _mix(ground, panel, 0.6),
        "raised": raised,
        "well": _mix(ground, ink, 0.06),
        "pop": panel,
        "panel": panel,
        "panel-solid": panel,
        "ink": ink,
        "ink-2": ink_2,
        "ink-3": held(_mix(ink, ground, 0.33), WORDS, "ink", grounds),
        "faint": held(_mix(ink, ground, 0.5), MARKS, "ink", plain),
        "rule": _mix(ground, ink, 0.1),
        "rule-2": _mix(ground, ink, 0.17),
        "rule-3": _mix(ground, ink, 0.29),
        "accent": accent,
        "accent-2": sorts["violet"],
        "cool": accent,
        "glow": _mix(ground, accent, 0.22),
        "on-accent": on_accent,
        "you": waits,
        **states,
        **sorts,
        "light-1": "transparent",
        "light-2": "transparent",
        "face": _family(theme["faces"]["read"]),
        "face-say": _family(theme["faces"]["say"]),
        "face-figure": _family(theme["faces"]["figure"]),
        "w-say": str(theme["weight"]),
        "t-say": f"clamp({34 * size:.4g}px, {5.4 * size:.4g}vh, {46 * size:.4g}px)",
        **{k: f"{v * size:.4g}px" for k, v in _TYPE.items()},
        "hand": f"{46 * size:.4g}px",
        "r": corners[0],
        "r-s": corners[1],
        "r-xs": corners[2],
        "r-hand": corners[3],
    }


assert set(get_args(ThemeFace)) == set(FACES) and set(get_args(ThemeCorners)) == set(_CORNERS)
