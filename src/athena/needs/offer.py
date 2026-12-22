"""What stands beside a need's answer (LIFECYCLE.md §2, §3), from what the model said: at most three asks
that would shape it, and at most one offer to keep it. Pure: nothing here reads the daemon."""

from __future__ import annotations

from typing import Any

from athena.codes import said
from athena.contracts import (
    ASK_TEXT_MAX,
    OPTION_LABEL_MAX,
    NeedLife,
    OfferPart,
    ShapeAsk,
    ShapeOption,
)

#: Asks beside one answer, at most (the design's three), and the options one holds.
ASKS_MAX = 3
OPTIONS_MIN = 2
OPTIONS_MAX = 5

RECURRENCE = ("one_off", "recurring", "ongoing")
HORIZON = ("hours", "weeks", "months")


def _words(raw: Any, cap: int) -> str:
    text = " ".join(raw.split()) if isinstance(raw, str) else ""
    return text if len(text) <= cap else text[: cap - 1].rstrip() + "…"


def default_life(recurrence: Any, horizon: Any) -> NeedLife | None:
    """The offer when the model gives none: a one-off of hours, none; an ongoing need of months,
    open-ended; anything else the person will come back to, static. None too when it is not said how
    often or how long."""
    if recurrence not in RECURRENCE or horizon not in HORIZON:
        return None
    if recurrence == "one_off" and horizon == "hours":
        return None
    return "open" if recurrence == "ongoing" and horizon == "months" else "static"


def offer(args: dict[str, Any]) -> OfferPart | None:
    """The one offer: the model's own judgement when it gives one (`none` for no offer), else the default
    reading of how often the need comes back and how long it lasts."""
    given = args.get("offer")
    given = given if isinstance(given, dict) else {}
    life = given.get("life")
    if life == "none":
        return None
    why = _words(given.get("why"), ASK_TEXT_MAX) if life in ("static", "open") else ""
    if life not in ("static", "open"):
        recurrence = str(args.get("recurrence", "")).replace("-", "_")
        life = default_life(recurrence, args.get("horizon"))
    if life is None:
        return None
    if why:  # the model's words have no code
        return {"kind": "offer", "life": life, "why": why}
    default = said(f"needs.why.{life}")
    return {"kind": "offer", "life": life, "why": default.text, "why_code": default.code}


def _ident(raw: Any, fallback: str, taken: set[str]) -> str:
    ident = _words(raw, OPTION_LABEL_MAX) or fallback
    while ident in taken:
        ident = f"{ident}_"
    taken.add(ident)
    return ident


def asks(raw: Any) -> list[ShapeAsk]:
    """The asks that hold up: each a question with two or more options, at most ASKS_MAX."""
    out: list[ShapeAsk] = []
    ids: set[str] = set()
    for item in raw if isinstance(raw, list) else []:
        if len(out) == ASKS_MAX:
            break
        if not isinstance(item, dict):
            continue
        question = _words(item.get("ask"), ASK_TEXT_MAX)
        options: list[ShapeOption] = []
        values: set[str] = set()
        offered = item.get("options")
        for o in offered if isinstance(offered, list) else []:
            label = _words(o.get("label"), OPTION_LABEL_MAX) if isinstance(o, dict) else ""
            if label and len(options) < OPTIONS_MAX:
                options.append({"id": _ident(o.get("id"), f"o{len(options) + 1}", values), "label": label})
        if not question or len(options) < OPTIONS_MIN:
            continue
        ask: ShapeAsk = {
            "id": _ident(item.get("id"), f"a{len(out) + 1}", ids),
            "ask": question,
            "options": options,
        }
        if why := _words(item.get("why"), ASK_TEXT_MAX):
            ask["why"] = why
        out.append(ask)
    return out
