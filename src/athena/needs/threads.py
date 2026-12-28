"""A need's reply in three threads (ADR NEXT-e, needs.md): her words, the page's outline, and its parts.

Measured on Sonnet (22 Dec 2026): in one run she shaped the need, drew every part with its lines, then
wrote, so her first words came last (18.7 s on the family trip, the page at 23.5 s). Here the turn is
three threads started together, merged into the one stream the window reads:

- **talk** (a): the need's run as before (`_agent` or `_rounds`), offered neither `show_blocks` nor
  `record_put`, told to answer in a few sentences first, then `shape_need`. Her asks and offer go out
  as soon as `shape_need` lands; a later call replaces them.
- **outline** (b): one call with no tools (`reply_outline_model`) that answers JSON only: the slots of
  the page (a table, a checklist or a timeline, at most OUTLINE_SLOTS_MAX) and the page's character.
  The daemon mints each slot's id from its title, so a part redrawn under the same title keeps its
  place and a line kept with the same words keeps its tick. Sent as `outline` at once.
- **parts** (c): per slot, one call with no tools (`reply_build_model`), at most `reply_parts_at_once`
  at a time, answering the lines `needs/parts.py` keeps; each arrives as a `blocks` event whose block id
  is the slot's, or as the slot's `failed`.

With `reply_talk_waits` the talk starts once the outline is in, told its slots, so it may name them.
The outline may name the reply's `mode` (COMPOSITION.md 1; ADR NEXT-m), carried on the `outline` event and
its part while `questions_first` is on, on the need's first turn only: `questions` for a need that is a
project at first glance. Then no part is built until an answer comes (its slots stand as outlines), and
the talk, told the same at the same time, says in two sentences what she understood and asks the questions
that set its scope (each a `scope` ask). Omitted, the reply is answered first. Once the parts are in, a fourth
thread draws the page's overview (COMPOSITION.md 5) while `overview_thread` is on and a checklist or a
table was filled: `needs.overview.draw`, its one call held and counted like a part's, its spec shown as a
part of kind `overview`, id `overview`, kept with the turn as the parts are.
The single run stays (`able`): threads off, an engine that cannot make a call without tools, or a turn
that would read outside material the parts could not see (a link in the person's words, the need's
apps or sites). An engine error in the talk is the turn's error; in the outline it means no parts; in a
part, that slot's `failed`. A Stop (the stream closed) ends every thread's process. Every call is held
against the same per-turn budget, and the turn's cost is all of them.

Records written by parts built at once are safe: the store is one connection under one lock, each
line is appended in its own transaction, and each part writes only the items of its own list (keyed
`<list>/<text>`). The one read-then-write, adding the `item` kind, is done once before any part starts."""

from __future__ import annotations

import contextvars
import copy
import functools
import hashlib
import json
import logging
import queue
import re
import threading
import typing
from collections.abc import Callable, Generator, Iterator
from typing import TYPE_CHECKING, Any, cast

from athena import language, regions, told
from athena.codes import said
from athena.contracts import (
    CHARACTER_PRESETS,
    CHARACTER_WHY_MAX,
    HUE_MAX,
    LINES_MAX,
    OUTLINE_HOLDS_MAX,
    OUTLINE_SLOTS_MAX,
    VARIANTS,
    Block,
    Card,
    EngineId,
    OutlineMode,
    OutlineSlot,
    OverviewSpec,
    Palette,
    ShownBlocks,
    SlotWeight,
)
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.cli import CLI_TIMEOUT_S, STOPPED, CallLimits, call_limits
from athena.errors import ApiError
from athena.needs import offer as offers
from athena.needs import overview as need_overview
from athena.needs import part_prompts
from athena.needs import parts as need_parts
from athena.needs import turn as need_turn
from athena.report import chat as report_parts
from athena.spaces import AXES
from athena.spend import SpendRefused
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine
    from athena.spend import Budget

log = logging.getLogger(__name__)

#: What the talk's run hands back, as `_agent` and `_rounds` do; None after it streamed an error.
Rounds = tuple[list[str], list[Card], float | None] | None
#: The talk: the need's run as today, over these messages and tools.
Talk = Callable[[list[dict[str, Any]], list[dict[str, Any]]], Generator[dict[str, Any], None, Rounds]]
#: One call with no tools: the engine's answer, as `Engine.complete` streams it.
Plain = Callable[[list[dict[str, Any]]], Iterator[TextDelta | ToolCall | Usage]]

#: The kinds a slot may be: the parts that bring their own lines (needs/parts.py).
KINDS = ("table", "checklist", "timeline")
#: The tools the talk is not offered: the parts are built beside her words.
NOT_TALK = frozenset({"show_blocks", "record_put"})
#: An engine's own smaller model, for `reply_outline_model` / `reply_build_model` "small". An engine
#: not named here has none, and the call runs on the turn's own model.
SMALL: dict[EngineId, str] = {
    "claude_code": "haiku",
    "claude_api": "claude-haiku-5-5",
    "scripted": "scripted",
}
#: Engines whose `complete` with no tools is already one stateless call with no tools.
COMPLETES_PLAIN: frozenset[EngineId] = frozenset({"muse", "claude_api", "openai_api", "local"})
#: Outside material the parts could not see: an address in the person's words.
LINK = re.compile(r"(https?://|www\.)\S+", re.I)
#: A slot's id: the daemon's, from its title.
SLOT_PREFIX = "slot-"
#: The kinds of part the fourth thread draws the overview from (COMPOSITION.md 5).
OVERVIEW_FROM = ("checklist", "table")
_PALETTES: tuple[str, ...] = typing.get_args(Palette)
#: How much a slot may matter (ADR NEXT-n); a second primary is read as supporting.
WEIGHTS: tuple[str, ...] = typing.get_args(SlotWeight)
_DIGIT = re.compile(r"\d")


# --- when the reply is threaded ------------------------------------------------------------------------


def plain_of(engine: Engine) -> Plain | None:
    """How this engine makes one call with no tools, or None when it cannot: a CLI engine's own `plain`
    (stateless, no op lines), an API engine's `complete` with no tools. The scripted engine has its own."""
    own = getattr(engine, "plain", None)
    if callable(own):
        return cast("Plain", own)
    if engine.id in COMPLETES_PLAIN:
        return lambda messages: engine.complete(messages, [])
    return None


def able(daemon: Daemon, engine: Engine, text: str, space_id: str) -> bool:
    """Whether this need's turn is answered in three threads; else the single run, as before. Threads are
    on (`reply_threads`); the engine can make a call with no tools (the scripted engine only where it holds
    a captured play of the words); and nothing outside would be read that the parts could not see: no
    address in the person's words, and no app or site of the need's own."""
    if not Params(daemon.settings).on("reply_threads") or plain_of(engine) is None:
        return False
    plays = getattr(engine, "threads_for", None)
    if callable(plays) and not plays(_first_said(daemon, space_id) or text):
        return False
    if LINK.search(text):
        return False
    space = daemon.spaces.get(space_id)
    return not space["apps"] and not daemon.sites.list(space_id)


def _first_said(daemon: Daemon, space_id: str) -> str:
    """The person's first words in the need: what it was begun with."""
    return next((t["text"] for t in daemon.conversation.said(space_id, 20) if t["role"] == "person"), "")


def first_turn(daemon: Daemon, space_id: str) -> bool:
    """Whether her reply is the need's first: no reply of hers stands before it (a stopped one is none)."""
    return not any(
        t["role"] == "athena" and "stopped" not in t for t in daemon.conversation.list(space_id, 20)
    )


def worth_before(daemon: Daemon, space_id: str) -> str | None:
    """What the need values when keeping it plans a sale (`offer.WORTH`), as her replies before asked it."""
    for t in daemon.conversation.list(space_id):
        for p in t.get("parts") or []:
            if p["kind"] == "shape" and any(a["id"] == offers.KEEP_SELL_ID for a in p["asks"]):
                return "flat"
    return None


def _model(engine: Engine, choice: Any) -> Engine:
    """The engine a call runs on: the turn's own, or a copy on its smaller model when one is chosen and it
    has one (a choice it cannot follow is logged and runs on the turn's own)."""
    if choice != "small":
        return engine
    small = SMALL.get(engine.id)
    if small is None:
        log.info("reply threads: %s has no smaller model; the call runs on %s", engine.id, engine.model)
        return engine
    if small == engine.model:
        return engine
    other = copy.copy(engine)
    other.model = small
    return other


# --- what each call is told ------------------------------------------------------------------------------


def _presets() -> str:
    lines = []
    for name, preset in CHARACTER_PRESETS.items():
        axes = preset["axes"]
        lines.append(f"- {name}: {', '.join(str(axes[a]) for a in AXES)} (hue {preset['hue']})")  # type: ignore[literal-required]
    return "\n".join(lines)


OUTLINE_FRAME = (
    "You plan the page that stands beside Athena's answer to a person's need. Another writer answers in "
    "words at the same time; you only say which parts the page holds, and how it looks. Answer with one "
    "JSON object and nothing else:\n"
    '{"slots": [{"kind": "...", "title": "...", "holds": "...", "lines": 8, "variant": "...", '
    '"weight": "..."}], '
    '"character": {"preset": "...", "hue": 200, "why": "..."}}\n\n'
    "## Slots\n"
    "A slot is only for what the person would sort, tick, compare or come back to:\n"
    "- table: rows compared in columns (a budget, options side by side, stock and when to reorder)\n"
    "- checklist: things to do, bring, book or check\n"
    "- timeline: steps by date or in order\n"
    "None for a plain question, a definition, a sum, a translation, a rewrite or anything a few sentences "
    f'answer: then "slots": []. At most {OUTLINE_SLOTS_MAX}, the most useful first, never two that '
    "would hold the same lines. Most pages need one or two; a third only for what neither holds. A "
    "checklist whose lines carry their costs is the budget already (the page adds them up and draws "
    "them), so never add a table of the same money beside it; a route's steps are its map, so never add a "
    "table of the same stops or days beside it: no line is shown twice. Each slot:\n"
    "- kind: table, checklist or timeline\n"
    "- title: a few words, no digits; it names the part\n"
    f"- holds: what it will show, at most {OUTLINE_HOLDS_MAX} characters; the person reads it while the part "
    "is built\n"
    f"- lines: how many lines it will hold, 1 to {LINES_MAX}\n"
    "- variant, only when one fits: a table as ledger (money in and out) or cards (options to compare); a "
    "checklist as steps (done in order) or groups (things by kind); a timeline as route (legs of a "
    "journey), schedule (a day by the hour) or milestones (dated deadlines)\n"
    "- weight: primary for the one part that answers the need (at most one), supporting for what helps "
    "act on it, aside for what is only good to know. When the answer is words (what is known, a draft, a "
    "rule to follow), the words beside the page are its primary: give no slot primary, and the page "
    "leads with them. When the need has a deadline, the steps dated toward it are the primary. The page "
    "gives the primary the most room and decides every part's size and place itself, by what it holds\n"
    "No slot whose rows or columns stay empty until the person sends their material (a tally sheet to "
    "fill in, a template): give the steps to get it instead, the first move first, as the primary\n\n"
    "## Character\n"
    "With no slots, leave the character out: a page of words keeps the look it has. "
    "How the page looks: start from the preset that fits the need's nature, and name an axis only where "
    "this need differs from its preset. Presets, with their warmth, voice, density, shape, material, tempo "
    "and hue:\n{presets}\n"
    "Axes: warmth warm/neutral/cool; voice sans/serif/round/mono; density airy/even/compact; shape "
    "soft/even/crisp; material glass/paper/velvet/grid; tempo calm/even/brisk. hue: 0 to "
    f"{HUE_MAX}, the page's accent. why: one sentence the person reads on why the page looks this way, at "
    f"most {CHARACTER_WHY_MAX} characters."
)

OUTLINE_MODE = (
    "## How the reply starts\n"
    'Add "mode": "questions" to the object when the need is a project at first glance: an event months '
    "ahead that they host (a wedding, a big party), a move, a renovation, a course of study. Plan its "
    "slots as usual: they are drawn once the person has answered the questions that set its scope. "
    "Anything else leaves mode out and is answered first, its questions beside the answer: a trip or a "
    "holiday however far ahead, and what something is worth, even when they mean to sell it."
)
OUTLINE_WORTH = (
    "## What something is worth\n"
    "When they ask what something is worth (a flat, a house, a car), give the page a table slot titled "
    "“What sets its price” in their language: what moves its price, with similar listings beside it. For "
    'a flat or an apartment add "worth": "flat" to the object.'
)

REDRAW = (
    "## The page now\n{parts}\n"
    "The person has answered something since. Keep the title of each part still wanted, word for word: a "
    "line they ticked keeps its tick. Drop a part their answer makes useless, and add one only for what it "
    "brings."
)
LOOK_NOW = "## Its look now\n{look}\nKeep it unless their answer changes what the need is."

BUILD_FRAME = (
    "You fill one part of the page beside Athena's answer to a person's need. Another writer answers in "
    "words, and the other parts are built beside yours. Answer with one JSON object and nothing else.\n\n"
    "## The part\n{part}\n\n"
    "## Its lines\n{lines}\n"
    f"At most {LINES_MAX} lines, each short. Fill it from the person's words; where something is missing, "
    'use what is usual: the page marks what was assumed. Add "source": "you" only when every figure in '
    "it is in the person's own words. Money is in one currency on the whole page: the one the person "
    "used, else the one of the place the need is in; every part says it the same way. No markdown, no "
    "title, no comment."
)
# The lines each kind answers and what each variant asks of them: needs/part_prompts.py.
OTHERS = "## The other parts of this page (never repeat their lines)\n{others}"
LINES_NOW = "## Its lines now\nKeep a line's words when it still holds, so the person's tick stays:\n{lines}"

TALK_FRAME = (
    "## This is a need, not a project\n"
    "The person asked this from Athena's home. Answer it now, on this page. Never hold the answer back to "
    "ask something first, and never ask for a signature to answer.\n"
    "The page beside your words is drawn at the same time, from the same question: its tables, checklists "
    "and timelines are built there by others. So never write a table, a checklist, a list of steps or a "
    "schedule in your words, and never repeat what such a part holds.\n"
    "Write your answer first, and short: a few sentences on what matters most and what to do first. Let "
    "the depth follow the question: a fact gets a sentence that opens with it, the figure, the time or the "
    "word they asked for first and the why after it (“About 40 minutes by train: …”, never a sentence "
    "that reaches it halfway), and words alone is a fine answer. The figures of the page's lines (a "
    "quantity, a price, a reorder point, a date) are said there, never in your words, so the two never "
    "disagree: name what drives them, and leave them to the page. When the person has nothing yet to "
    "work from, your first sentence says what to do first. When "
    "something the answer needs is missing (their file, their figures, a detail of their situation), answer "
    "anyway from what is usual, and say in a sentence what you assumed and what of theirs would replace "
    "it. Never answer only with what you would need.\n"
    "After your answer, call shape_need once: the few things that would change the answer, each with the "
    "options a careful planner would give, and how often and how long this need matters. Write nothing "
    "after it. A plain question (a fact, a sum, a "
    "definition, a translation, a rewrite) is answered in words and calls nothing.\n"
    "Nothing from this need is remembered. Asked to remember something, say it stays with this need, and "
    "that keeping the need makes it a project."
)
TALK_QUESTIONS = (
    "## A project at first glance\n"
    "When this need is a project at first glance (an event months ahead that they host, such as a "
    "wedding; a move, a renovation, a course of study; never a trip or a holiday, nor what something is "
    "worth), do not answer it yet, whatever the section above says: its page is drawn once the "
    "person has answered what sets its scope. Write two short sentences, what you understood and that you "
    "will ask a few things first. Then call shape_need with the questions that set its scope (kind "
    "scope), the most important first: what you would otherwise have to assume about when, where, who, "
    "how many, how much and what matters most to them. Draw the full picture before you assume. Anything "
    "else is answered first, as above."
)
TALK_WORTH = (
    "## What something is worth\n"
    "When they ask what something is worth (a flat, a house, a car): if its basic facts are missing (for a "
    "flat its size, its rooms and where it is), say in a sentence that you need them, and ask them with "
    "shape_need (kind scope). With them, give no figure or range of your own for what it is worth: the "
    "page's dashboard works out the one estimate it shows, from the asking prices of similar listings it "
    "reads. Say what it rests on and what of theirs would move it, and point them to it."
)
TALK_FIGURE = (
    "## The page's figure\nThe page shows {what}, worked out again from the lines this turn draws. When "
    "you speak of that quantity, point to the page's figure by what it is; never give a figure or range "
    "for it yourself, not even the one it showed before."
)
TALK_SLOTS = (
    "## The parts beside your words\n{slots}\nYou may point the person to them by name; never repeat "
    "their lines."
)


def quoted(daemon: Daemon, space_id: str) -> str:
    """The need's conversation, oldest first, a line per turn: what each call reads of it. Only the
    person's words and hers: a turn in threads reads nothing from outside (`able`)."""
    turns = daemon.conversation.said(space_id, 20)
    lines = []
    for t in turns:
        who = {"person": "Person", "athena": "Athena"}.get(t["role"])
        if who is not None and t["text"].strip():
            lines.append(f"{who}: {t['text'].strip()}")
    return "\n\n".join(lines)


def _page_now(daemon: Daemon, space_id: str) -> tuple[list[str], dict[str, Any] | None]:
    """The parts on the need's page now, one line each, and the look it wears (None: none chosen)."""
    out: list[str] = []
    for turn in reversed(daemon.conversation.list(space_id)):
        if turn["role"] != "athena" or turn.get("stopped"):
            continue
        parts = turn.get("parts") or []
        outlines = [p for p in parts if p["kind"] == "outline"]
        if outlines:
            out = [f"- {s['kind']} “{s['title']}”: {s['holds']}" for s in outlines[-1]["slots"]]
        else:
            out = [
                f"- {b['kind']} “{b['title']}”"
                for p in parts
                if p["kind"] == "blocks"
                for b in p["shown"]["blocks"]
            ]
        if out:
            break
    space = daemon.spaces.get(space_id)
    return out, cast("dict[str, Any] | None", space.get("character"))


def outline_messages(
    daemon: Daemon, space_id: str, answers: dict[str, str], *, ask_first: bool = False
) -> list[dict[str, Any]]:
    """The outline's call. `ask_first`: it may name the mode (questions first, on a need's first turn)."""
    system = OUTLINE_FRAME.replace("{presets}", _presets()) + "\n\n" + OUTLINE_WORTH
    if ask_first:
        system += "\n\n" + OUTLINE_MODE
    if (words := language.json_lines(language.of(daemon.settings))) is not None:
        system += "\n\n" + words
    system += "\n\n" + told.today()
    asked = ["## The need, as said so far\n" + quoted(daemon, space_id)]
    if answers and (picked := need_turn.answered(daemon, space_id, answers)):
        asked.append("## They just answered\n" + "\n".join(picked))
    page, look = _page_now(daemon, space_id)
    if page and answers:
        asked.append(REDRAW.format(parts="\n".join(page)))
    if look is not None and answers:
        axes = ", ".join(f"{a} {look[a]}" for a in AXES)
        asked.append(LOOK_NOW.format(look=f"{look['preset']}: {axes}, hue {look['hue']}"))
    asked.append("Plan the page for the person's last words.")
    return [{"role": "system", "content": system}, {"role": "user", "content": "\n\n".join(asked)}]


def _slot_line(slot: OutlineSlot) -> str:
    how = f", drawn as {slot['variant']}" if slot.get("variant") else ""
    lines = f", about {slot['lines']} lines" if slot.get("lines") else ""
    return f"A {slot['kind']} titled “{slot['title']}”: {slot['holds']}{lines}{how}."


def build_messages(
    daemon: Daemon, space_id: str, slot: OutlineSlot, others: list[OutlineSlot]
) -> list[dict[str, Any]]:
    lines = part_prompts.lines_for(slot)
    system = BUILD_FRAME.replace("{part}", _slot_line(slot)).replace("{lines}", lines)
    if (words := language.json_lines(language.of(daemon.settings))) is not None:
        system += "\n\n" + words
    system += "\n\n" + told.today()
    asked = ["## The need, as said so far\n" + quoted(daemon, space_id)]
    if others:
        asked.append(OTHERS.format(others="\n".join(f"- {_slot_line(o)}" for o in others)))
    kept = [
        i["body"] for i in daemon.records.every(space_id, "item") if i["body"].get("list") == slot["title"]
    ]
    if kept:
        kept.sort(key=lambda b: float(b.get("order") or 0))
        asked.append(LINES_NOW.format(lines="\n".join(f"- {b['text']}" for b in kept[:LINES_MAX])))
    asked.append(f"Fill the {slot['kind']} “{slot['title']}” now.")
    return [{"role": "system", "content": system}, {"role": "user", "content": "\n\n".join(asked)}]


def talk_frame(
    system: str,
    slots: list[OutlineSlot] | None,
    *,
    ask_first: bool = False,
    drawn: OverviewSpec | None = None,
) -> str:
    """Her instructions for the talk: the single run's frame for a need replaced by the talk's, what to do
    with a project at first glance (`ask_first`, as the outline is told), the slots when she waited for
    them, and what the page's figure is when its overview was drawn, so one quantity has one figure (UI
    night: her "8.5 to 10.5 million" beside the page's estimate). Never its number: the talk runs while the
    parts are drawn again, so the number it read is the last turn's (played: her "EUR 66.70" beside the
    redrawn "€67.40")."""
    frame = TALK_FRAME + "\n\n" + TALK_WORTH + ("\n\n" + TALK_QUESTIONS if ask_first else "")
    out = system.replace(need_turn.FRAME, frame, 1)
    if slots:
        out += "\n\n" + TALK_SLOTS.format(slots="\n".join(f"- “{s['title']}”: {s['holds']}" for s in slots))
    if drawn is not None and (what := page_quantity(drawn)) is not None:
        out += "\n\n" + TALK_FIGURE.format(what=what)
    return out


def page_quantity(spec: OverviewSpec) -> str | None:
    """What the figure an overview shows as its head is: a dashboard's estimate, or the total of the lines;
    None when it shows none."""
    if any(x["id"] == need_overview.ESTIMATE and "price" in x for x in spec["tiles"]):
        return "the estimate from asking prices read"
    if "total" in spec:
        return "the total of the page's lines"
    return None


# --- reading what a call answered ------------------------------------------------------------------------


def json_of(text: str) -> dict[str, Any] | None:
    """The one JSON object an answer holds, fences and words around it left out; None when it holds none."""
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        found = json.loads(text[start : end + 1])
    except ValueError:
        return None
    return found if isinstance(found, dict) else None


def slot_id(title: str) -> str:
    """A slot's id, stable by its title: drawn again under the same words, it is the same part."""
    key = " ".join(title.casefold().split())
    return SLOT_PREFIX + hashlib.sha1(key.encode("utf-8")).hexdigest()[:10]


def slots_of(raw: Any) -> tuple[list[OutlineSlot], list[str]]:
    """The slots an outline names, checked strictly, and why each other was dropped (for the log)."""
    if not isinstance(raw, list):
        return [], ["its slots are not a list"] if raw is not None else []
    out: list[OutlineSlot] = []
    dropped: list[str] = []
    for n, item in enumerate(raw, 1):
        if len(out) >= OUTLINE_SLOTS_MAX:
            dropped.append(f"slot {n}: a page holds at most {OUTLINE_SLOTS_MAX}")
            continue
        if not isinstance(item, dict):
            dropped.append(f"slot {n}: not an object")
            continue
        kind, title, holds = item.get("kind"), item.get("title"), item.get("holds")
        if kind not in KINDS:
            dropped.append(f"slot {n}: the kind {str(kind)[:20]!r} is not one the build fills")
            continue
        if not isinstance(title, str) or not title.strip() or _DIGIT.search(title) or len(title) > 60:
            dropped.append(f"slot {n}: its title is not a few words without digits")
            continue
        if not isinstance(holds, str) or not holds.strip():
            dropped.append(f"slot {n}: it does not say what it holds")
            continue
        title = " ".join(title.split())
        sid = slot_id(title)
        if any(s["id"] == sid for s in out):
            dropped.append(f"slot {n}: another slot has the title “{title}”")
            continue
        slot: OutlineSlot = {"id": sid, "kind": kind, "title": title, "holds": " ".join(holds.split())}
        if len(slot["holds"]) > OUTLINE_HOLDS_MAX:
            slot["holds"] = slot["holds"][: OUTLINE_HOLDS_MAX - 1].rstrip() + "…"
        lines = item.get("lines")
        if isinstance(lines, int | float) and not isinstance(lines, bool):
            slot["lines"] = max(1, min(LINES_MAX, int(lines)))
        weight = item.get("weight")
        if weight in WEIGHTS and (weight != "primary" or not any(s.get("weight") == "primary" for s in out)):
            slot["weight"] = weight
        variant = item.get("variant")
        if isinstance(variant, str) and variant in VARIANTS.get(kind, ()):
            slot["variant"] = variant
        elif variant not in (None, "", "plain"):
            dropped.append(f"slot {n}: a {kind} is not drawn as {str(variant)[:20]!r}; drawn plain")
        out.append(slot)
    return out, dropped


def mode_of(raw: Any, questions_first: bool) -> OutlineMode:
    """How the reply starts, as the outline names it (COMPOSITION.md 1): questions only while
    `questions_first` is on; anything else is answered first."""
    return "questions" if questions_first and raw == "questions" else "answer"


def character_of(raw: Any) -> dict[str, Any] | None:
    """The look an outline names, as `spaces.set_character` takes it: its preset's axes and palette,
    changed only where it named another value, its hue or the preset's, and its why. None when it names
    no preset."""
    if not isinstance(raw, dict) or raw.get("preset") not in CHARACTER_PRESETS:
        return None
    preset = CHARACTER_PRESETS[raw["preset"]]
    out: dict[str, Any] = {"preset": raw["preset"], **preset["axes"]}
    for axis, values in AXES.items():
        if raw.get(axis) in values:
            out[axis] = raw[axis]
    if raw.get("palette") in _PALETTES:
        out["palette"] = raw["palette"]
    elif "palette" in preset:  # COMPOSITION.md 7: the celebration turns light
        out["palette"] = preset["palette"]
    hue = raw.get("hue")
    ok = isinstance(hue, int) and not isinstance(hue, bool) and 0 <= hue <= HUE_MAX
    out["hue"] = hue if ok else preset["hue"]
    why = raw.get("why")
    if isinstance(why, str) and why.strip():
        line = " ".join(why.split())
        out["why"] = line if len(line) <= CHARACTER_WHY_MAX else line[: CHARACTER_WHY_MAX - 1].rstrip() + "…"
    return out


# --- the threads -----------------------------------------------------------------------------------------


class _Failed(Exception):
    def __init__(self, code: str, **values: Any) -> None:
        self.said = said(code, **values)
        super().__init__(self.said.text)


def _answer(
    daemon: Daemon,
    engine: Engine,
    plain: Plain,
    space_id: str,
    messages: list[dict[str, Any]],
    budget: Budget,
    tag: str,
) -> tuple[str, float | None]:
    """One call with no tools, held against the turn's budget; its words and what it cost."""
    words: list[str] = []
    with daemon.spend.held(engine, space_id, messages, [], budget, surface="turn", tag=tag) as hold:
        for item in hold.watch(plain(messages)):
            if isinstance(item, TextDelta):
                words.append(item.text)
    return "".join(words), hold.cost_usd


def _plain_for(engine: Engine) -> Plain:
    plain = plain_of(engine)
    assert plain is not None  # `able` said so for the turn's engine, and a copy keeps its class
    return plain


def run(
    daemon: Daemon,
    engine: Engine,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
    space_id: str,
    budget: Budget,
    drawn: need_turn.Drawn,
    talk: Talk,
    answers: dict[str, str],
) -> Generator[dict[str, Any], None, Rounds]:
    """The three threads, and the overview's once the parts are in, merged into one stream; answers what
    the talk's run answers, with the cost of every call of the turn. Closing it (a Stop) ends every
    thread's process."""
    params = Params(daemon.settings)
    waits = params.on("reply_talk_waits")
    ask_first = params.on("questions_first") and not answers and first_turn(daemon, space_id)
    drawn.worth = worth_before(daemon, space_id)
    overview_on = params.on("overview_thread")
    at_once = max(1, int(params.number("reply_parts_at_once")))
    planner = _model(engine, params.get("reply_outline_model"))
    builder = _model(engine, params.get("reply_build_model"))
    inbox: queue.Queue[tuple[str, Any]] = queue.Queue()
    stop = threading.Event()
    limits = CallLimits(CLI_TIMEOUT_S, stop)
    talk_tools = [t for t in tools if t.get("function", {}).get("name") not in NOT_TALK]
    costs: list[float] = []
    lock = threading.Lock()
    filled: dict[str, dict[str, Any]] = {}  # by slot id: the `blocks` event its part was shown in

    def counted(cost: float | None) -> None:
        if cost is not None:
            with lock:
                costs.append(cost)

    def start(name: str, work: Callable[[], None]) -> None:
        inside = contextvars.copy_context()

        def limited() -> None:
            with call_limits(limits):
                work()

        threading.Thread(target=inside.run, args=(limited,), name=f"athena-{name}", daemon=True).start()

    def outline() -> None:
        try:
            asked = outline_messages(daemon, space_id, answers, ask_first=ask_first)
            text, cost = _answer(daemon, planner, _plain_for(planner), space_id, asked, budget, "outline")
            counted(cost)
            inbox.put(("outline", text))
        except (EngineError, SpendRefused) as e:
            inbox.put(("outline_failed", e.reason))
        except Exception as e:  # a crash in the plan must still let the turn end
            log.exception("reply threads: the outline crashed")
            inbox.put(("outline_failed", type(e).__name__))

    def build(slot: OutlineSlot, others: list[OutlineSlot], gate: threading.Semaphore) -> None:
        try:
            with gate:
                if stop.is_set():
                    raise _Failed("needs.slot.stopped")
                inbox.put(("event", {"type": "slot", "id": slot["id"], "state": "building"}))
                built = _built(slot, others)
                with lock:
                    filled[slot["id"]] = built
                inbox.put(("event", built))
        except _Failed as f:
            inbox.put(("event", _slot_failed(slot, f.said)))
        except Exception as e:
            log.exception("reply threads: building %s crashed", slot["id"])
            inbox.put(("event", _slot_failed(slot, said("needs.slot.engine", why=type(e).__name__))))
        finally:
            inbox.put(("part_end", slot["id"]))

    def _built(slot: OutlineSlot, others: list[OutlineSlot]) -> dict[str, Any]:
        asked = build_messages(daemon, space_id, slot, others)
        try:
            text, cost = _answer(daemon, builder, _plain_for(builder), space_id, asked, budget, "part")
        except (EngineError, SpendRefused) as e:
            if stop.is_set() or e.reason == STOPPED:
                raise _Failed("needs.slot.stopped") from e
            raise _Failed("needs.slot.engine", why=e.reason) from e
        counted(cost)
        lines = json_of(text)
        if lines is None:
            log.info("reply threads: %s answered no JSON: %s", slot["id"], text[:200])
            raise _Failed("needs.slot.unread")
        part: dict[str, Any] = {"kind": slot["kind"], "title": slot["title"]}
        part |= {k: v for k, v in lines.items() if k in need_parts.CARRIES[slot["kind"]] or k == "columns"}
        if lines.get("source") == "you":
            part["source"] = "you"
        if slot.get("variant"):
            part["variant"] = slot["variant"]
        tied = need_parts.keep(daemon, space_id, part, drawn.read)
        if isinstance(tied, str):
            raise _Failed("needs.slot.refused", why=tied)
        done = report_parts.act(daemon, space_id, {"blocks": [tied]}, ids=[slot["id"]])
        if done.refused or not done.events:
            raise _Failed("needs.slot.refused", why=done.result.split("\n\n")[0][:200])
        return dict(done.events[0])

    def overview_call(asked: list[dict[str, Any]]) -> str:
        """The overview's one call, held against the turn's budget and counted like a part's."""
        if stop.is_set():
            raise EngineError(STOPPED)
        text, cost = _answer(daemon, builder, _plain_for(builder), space_id, asked, budget, "overview")
        counted(cost)
        return text

    def draw_overview(planned: list[OutlineSlot], mode: OutlineMode) -> None:
        try:
            with lock:
                shown = [filled[s["id"]]["shown"] for s in planned if s["id"] in filled]
            context: need_overview.OverviewContext = {
                "need": quoted(daemon, space_id),
                "slots": planned,
                "mode": mode,
                "blocks": [b for one in shown for b in one["blocks"]],
                "values": {k: v for one in shown for k, v in one["values"].items()},
                "call": overview_call,
            }
            spec = need_overview.draw(daemon, builder, space_id, context)
            if spec is not None and not stop.is_set():
                inbox.put(("event", overview_event(daemon, space_id, spec)))
        except (EngineError, SpendRefused) as e:
            log.info("reply threads: no overview (%s)", e.reason)
        except Exception:  # a crash in the overview must still let the turn end
            log.exception("reply threads: the overview crashed")
        finally:
            inbox.put(("overview_end", None))

    def talking(slots: list[OutlineSlot] | None) -> None:
        told = [dict(m) for m in messages]
        drawn = need_overview.latest(daemon, space_id)
        system = str(told[0].get("content") or "")
        told[0]["content"] = talk_frame(system, slots, ask_first=ask_first, drawn=drawn)
        words = talk(told, talk_tools)
        try:
            while True:
                if stop.is_set():
                    words.close()
                    inbox.put(("talk_end", None))
                    return
                try:
                    event = next(words)
                except StopIteration as done:
                    inbox.put(("talk_end", done.value))
                    return
                inbox.put(("event", event))
        except Exception as e:
            log.exception("reply threads: the talk crashed")
            reason = f"the engine stopped ({type(e).__name__})"
            inbox.put(("event", {"type": "error", "error": "engine_unavailable", "reason": reason}))
            inbox.put(("talk_end", None))

    # One read-then-write, before the parts: the need keeps `item` records (needs/parts.py).
    kinds = daemon.records.kinds(space_id)
    if "item" not in kinds:
        daemon.records.set_kinds(space_id, {"kinds": [*kinds, "item"]})
    drawn.on_set = lambda: inbox.put(("shaped", None))
    start("outline", outline)
    if not waits:
        start("talk", lambda: talking(None))
    outline_done, talk_done, building, drawing = False, False, 0, 0
    planned: list[OutlineSlot] = []  # the outline as sent
    mode: OutlineMode = "answer"
    overview_started = False
    talked: Rounds = None
    spoke: list[str] = []  # the talk's words, as sent
    before: str | None = None  # her words when shape_need landed; None until it did
    after: list[dict[str, Any]] = []  # her words after it, held while they could be her answer again
    try:
        while not (outline_done and talk_done and building == 0 and drawing == 0):
            kind, item = inbox.get()
            if kind == "outline" or kind == "outline_failed":
                outline_done = True
                slots: list[OutlineSlot] = []
                if kind == "outline":
                    found = json_of(item)
                    if found is None:
                        log.info("reply threads: the outline answered no JSON: %s", str(item)[:200])
                    else:
                        slots, dropped = slots_of(found.get("slots"))
                        for why in dropped:
                            log.info("reply threads: outline %s", why)
                        event: dict[str, Any] = {"type": "outline", "slots": slots}
                        # a page of words keeps its look: measured on Sonnet, it chose one for "17 times 23"
                        look = _wear(daemon, space_id, found.get("character")) if slots else None
                        if look is not None:
                            event["character"] = look
                        mode = mode_of(found.get("mode"), ask_first)
                        drawn.worth = offers.worth_of(found.get("worth")) or drawn.worth
                        if mode == "questions":  # omitted: answered first
                            event["mode"] = mode
                        yield event
                else:
                    log.info("reply threads: no outline (%s), so no parts this turn", item)
                planned = slots
                drawn.mode = mode
                yield from drawn.send()  # asks that landed first are scope questions now, if it waits
                gate = threading.Semaphore(at_once)
                for slot in slots if mode == "answer" else ():  # questions first: built after an answer
                    building += 1
                    others = [o for o in slots if o["id"] != slot["id"]]
                    start("part", functools.partial(build, slot, others, gate))
                if waits:
                    start("talk", functools.partial(talking, slots))
            elif kind == "part_end":
                building -= 1
                if building == 0 and overview_on and not overview_started:
                    with lock:
                        drawn_from = [s for s in planned if s["kind"] in OVERVIEW_FROM and s["id"] in filled]
                    if drawn_from:  # drawn from the checklist's data: a part of it must be in
                        overview_started = True
                        drawing += 1
                        start("overview", functools.partial(draw_overview, planned, mode))
            elif kind == "overview_end":
                drawing -= 1
            elif kind == "talk_end":
                talk_done = True
                talked = item
                if item is None:  # it streamed its error: the turn's error, and the other threads end
                    stop.set()
                    return None
                later = "".join(str(e.get("delta", "")) for e in after)
                if after and repeats(later, before or "", params.number("reply_repeat_share")):
                    log.info("reply threads: her words after shape_need repeat her answer; not shown")
                else:
                    spoke.extend(str(e.get("delta", "")) for e in after)
                    yield from after
            elif kind == "shaped":
                if before is None:
                    before = "".join(spoke)
                yield from drawn.send()
            elif item.get("type") == "text" and before is not None and before.strip():
                after.append(item)  # measured on Sonnet: she may write the same answer again once it lands
            else:
                if item.get("type") == "text":
                    spoke.append(str(item.get("delta", "")))
                yield item
    finally:
        stop.set()
        drawn.on_set = None
    if talked is None:
        return None
    _, cards, cost = talked
    total = [c for c in (cost, *costs) if c is not None]
    return ["".join(spoke)], cards, round(sum(total), 8) if total else None


_WORD = re.compile(r"\w+")


def repeats(later: str, earlier: str, share: float) -> bool:
    """Whether words she wrote after `shape_need` say her answer again: at least `share` of them are words
    of what she said before it (measured on Sonnet, 23 Dec 2026: the answer again, reworded)."""
    words = _WORD.findall(later.casefold())
    seen = set(_WORD.findall(earlier.casefold()))
    return bool(words) and sum(w in seen for w in words) / len(words) >= share


def _wear(daemon: Daemon, space_id: str, raw: Any) -> dict[str, Any] | None:
    """The look the outline chose, stored as Athena's on the need; None when it named none, it did not
    check, or the person's own is kept (never over theirs)."""
    look = character_of(raw)
    if look is None:
        return None
    try:
        stored = daemon.spaces.set_character(space_id, look)
    except ApiError as e:
        log.info("reply threads: the outline's character was refused: %s", e.reason)
        return None
    if stored is None or "character" not in stored:
        return None
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return cast("dict[str, Any]", stored["character"])


def overview_event(daemon: Daemon, space_id: str, spec: OverviewSpec) -> dict[str, Any]:
    """The overview as a part of the page: a `blocks` event as a part's is, so the turn keeps it with the
    parts, of kind `overview` and id `overview`, full width, its value the spec. It is the daemon's own
    thread's, never offered to a model, so it does not pass the report's door: `draw` answers a spec it
    checked."""
    block: Block = {
        "id": need_overview.PART_ID,
        "kind": "overview",
        "title": spec["title"],
        "span": 12,
        "config": {},
    }
    shown: ShownBlocks = {
        "blocks": [block],
        "values": {block["id"]: {"overview": spec}},
        "dropped": 0,
        "reasons": [],
    }
    return {
        "type": "blocks",
        "shown": shown,
        "region": "records",
        "region_rev": regions.rev_of(daemon.store, space_id),
    }


def _slot_failed(slot: OutlineSlot, why: Any) -> dict[str, Any]:
    return {"type": "slot", "id": slot["id"], "state": "failed", "reason": why.text, "reason_code": why.code}
