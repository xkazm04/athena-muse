"""What stands beside a need's answer (LIFECYCLE.md §2, §3; COMPOSITION.md 2, 3), from what the model said:
the questions that would shape it, each with the options a careful planner would give, and the offer to
keep it, asked as the decision panel's closing question. Pure: nothing here reads the daemon; the caps
come from the settings `asks_max` and `options_max`, which the caller reads."""

from __future__ import annotations

import hashlib
import math
import typing
from typing import Any, NamedTuple

from athena.codes import said
from athena.contracts import (
    ASK_TEXT_MAX,
    OPTION_LABEL_MAX,
    OPTION_NOTE_MAX,
    AskKind,
    KeepLife,
    NeedLife,
    OfferPart,
    OptionApproach,
    ShapeAsk,
    ShapeOption,
)

#: The options one question holds, at least: a question of one option asks nothing.
OPTIONS_MIN = 2
#: The approaches an option may stand for (OptionApproach), and the kinds of question the model asks; keep
#: is the daemon's own, the closing question made from the offer.
APPROACHES: tuple[str, ...] = typing.get_args(OptionApproach)
MODEL_KINDS: tuple[AskKind, ...] = ("scope", "detail")
#: An ask's id is the daemon's, from its words (as a slot's is from its title): the model's own may hold a
#: slash, which the route of a question's thread cannot carry.
ASK_PREFIX = "ask-"
#: What a picture of an option shows, as the model words it for a generator, at most.
PICTURE_PROMPT_MAX = 200
#: The closing question's id, and its words for the model and the tests (the window says its own).
KEEP_ID = "keep"
KEEP_ASK = "Shall I keep this as a project?"
#: Each life a keep option stands for, in a line on what it means (the window says these in its own words).
KEEP_LIVES: dict[KeepLife, tuple[str, str]] = {
    "static": (
        "Keep it as a project",
        "What you know, an overview and schedules that fetch; it waits for you.",
    ),
    "open": ("Keep it open-ended", "I work on it between your visits, goal by goal."),
    "none": ("Not now", "It stays a need and goes on its own after its days."),
}
#: What a need's outline may say it values (`worth`), when keeping it plans a sale: a flat alone so far.
WORTH = ("flat",)
#: The closing question for a flat whose worth was asked (the owner's flat sale; the overview package's
#: words): keeping it plans the sale, watches its prices, or the estimate was enough.
KEEP_SELL_ID = "keep-sell"
KEEP_SELL_ASK = "Shall I keep this as a project to sell your flat?"
KEEP_SELL_WHY = (
    "I'd keep the listings I read, build the steps to sell with their costs, and watch the prices."
)
KEEP_SELL: tuple[tuple[str, str, KeepLife, str], ...] = (
    ("sell", "Yes, plan the sale", "static", "Steps to sell, the price dashboard, deadlines"),
    ("watch", "Keep watching the prices", "open", "The dashboard read again now and then"),
    ("no", "No, the estimate is enough", "none", ""),
)

RECURRENCE = ("one_off", "recurring", "ongoing")
HORIZON = ("hours", "weeks", "months")


class Shaped(NamedTuple):
    """The asks that hold up, and what a picture of each visual option would show, by (ask id, option id)."""

    asks: list[ShapeAsk]
    pictures: dict[tuple[str, str], str]


def _words(raw: Any, cap: int) -> str:
    text = " ".join(raw.split()) if isinstance(raw, str) else ""
    return text if len(text) <= cap else text[: cap - 1].rstrip() + "…"


def ask_id(words: str) -> str:
    """An ask's id, stable by its words: asked again in the same words, it is the same question."""
    key = " ".join(words.casefold().split())
    return ASK_PREFIX + hashlib.sha1(key.encode("utf-8")).hexdigest()[:10]


def same_words(a: str, b: str) -> bool:
    return " ".join(a.casefold().split()) == " ".join(b.casefold().split())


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


def worth_of(raw: Any) -> str | None:
    """What the outline says the need values, when it is one keeping would plan a sale of; None else."""
    return raw if raw in WORTH else None


def keep_ask(made: OfferPart | None, *, worth: str | None = None) -> ShapeAsk | None:
    """The decision panel's closing question (COMPOSITION.md 3): for a flat whose worth was asked, whether
    to plan its sale; else from the offer, her suggestion first, the other life next, then not keeping it,
    each with a line on what it means. None with no offer."""
    if worth == "flat":
        sale: list[ShapeOption] = [
            {"id": key, "label": label, "life": life, **({"note": note} if note else {})}  # type: ignore[typeddict-item]
            for key, label, life, note in KEEP_SELL
        ]
        return {
            "id": KEEP_SELL_ID,
            "kind": "keep",
            "ask": KEEP_SELL_ASK,
            "why": KEEP_SELL_WHY,
            "options": sale,
        }
    if made is None:
        return None
    first: KeepLife = "open" if made["life"] == "open" else "static"
    order: tuple[KeepLife, ...] = (first, "static" if first == "open" else "open", "none")
    options: list[ShapeOption] = [
        {"id": life, "label": KEEP_LIVES[life][0], "note": KEEP_LIVES[life][1], "life": life}
        for life in order
    ]
    return {"id": KEEP_ID, "kind": "keep", "ask": KEEP_ASK, "why": made["why"], "options": options}


def _ident(raw: Any, fallback: str, taken: set[str]) -> str:
    ident = _words(raw, OPTION_LABEL_MAX) or fallback
    while ident in taken:
        ident = f"{ident}_"
    taken.add(ident)
    return ident


def _cost(raw: Any) -> float | None:
    if isinstance(raw, bool) or not isinstance(raw, int | float):
        return None
    value = float(raw)
    return value if math.isfinite(value) and value >= 0 else None


def _currency(raw: Any) -> str | None:
    code = raw.strip().upper() if isinstance(raw, str) else ""
    return code if len(code) == 3 and code.isalpha() and code.isascii() else None


def options_of(raw: Any, cap: int) -> tuple[list[ShapeOption], dict[str, str]]:
    """The options that hold up, at most `cap`, each with its note, approach and cost when given; and what a
    picture of each visual one shows, by option id."""
    options: list[ShapeOption] = []
    pictures: dict[str, str] = {}
    values: set[str] = set()
    for o in raw if isinstance(raw, list) else []:
        if len(options) == cap:
            break
        label = _words(o.get("label"), OPTION_LABEL_MAX) if isinstance(o, dict) else ""
        if not label:
            continue
        option: ShapeOption = {"id": _ident(o.get("id"), f"o{len(options) + 1}", values), "label": label}
        if note := _words(o.get("note"), OPTION_NOTE_MAX):
            option["note"] = note
        if o.get("approach") in APPROACHES:
            option["approach"] = o["approach"]
        cost = _cost(o.get("cost"))
        currency = _currency(o.get("currency"))
        if cost is not None and currency is not None:  # a cost says its currency, or it is no figure
            option["cost"], option["currency"] = cost, currency
        if prompt := _words(o.get("picture"), PICTURE_PROMPT_MAX):
            pictures[option["id"]] = prompt
        options.append(option)
    return options, pictures


def asks(raw: Any, *, asks_max: int, options_max: int) -> Shaped:
    """The asks that hold up, at most `asks_max`: each a question with `OPTIONS_MIN` to `options_max`
    options, its id the daemon's from its words; the same question twice is asked once."""
    out: list[ShapeAsk] = []
    pictures: dict[tuple[str, str], str] = {}
    for item in raw if isinstance(raw, list) else []:
        if len(out) == asks_max:
            break
        if not isinstance(item, dict):
            continue
        question = _words(item.get("ask"), ASK_TEXT_MAX)
        options, drawn = options_of(item.get("options"), options_max)
        if not question or len(options) < OPTIONS_MIN:
            continue
        ident = ask_id(question)
        if any(a["id"] == ident for a in out):
            continue
        ask: ShapeAsk = {"id": ident, "ask": question, "options": options}
        if why := _words(item.get("why"), ASK_TEXT_MAX):
            ask["why"] = why
        if item.get("kind") in MODEL_KINDS:
            ask["kind"] = item["kind"]
        out.append(ask)
        pictures |= {(ident, option): prompt for option, prompt in drawn.items()}
    return Shaped(out, pictures)
