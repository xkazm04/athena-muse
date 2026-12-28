"""A turn in a need (LIFECYCLE.md §2, §3; COMPOSITION.md 1, 2): the tools it is offered, what she is told,
and the questions she sets for the decision panel.

The asks and the offer are held for the turn while it runs, from her own rounds and from her MCP lease
alike, and sent once, as `shape` and `offer`, before `done`; in a reply in threads (`needs/threads.py`)
they are sent as soon as `shape_need` lands, and again only when a later call changes them. The `shape`
event holds the panel's questions in its order: those answered before, folded (`resolved`, the option
picked); then those still open, at most `asks_max`, each of at most `options_max` options a careful
planner would give, each a scope question while the page waits for its scope (`mode` questions). A
question's own thread (needs/asks.py) is kept as her reply that begins with a `THREAD` tool line; the
questions it changed stand in it. What the turn read from outside is held with them, so a record that
says it was read can be checked against it."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from athena.browser.actions import Dispatched
from athena.contracts import (
    ASK_TEXT_MAX,
    ASKS_CEILING,
    OPTION_NOTE_MAX,
    ActionName,
    OfferPart,
    OutlineMode,
    ShapeAsk,
    Turn,
    TurnPart,
)
from athena.needs import offer as offers
from athena.needs import records as need_records
from athena.store import Store, readable
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

NAMES: frozenset[str] = frozenset({"shape_need"})
#: A question's own thread (needs/asks.py): her reply to the person's words about one question is kept as a
#: turn that begins with a tool line of this name, labelled with the question's words.
THREAD: ActionName = "ask"


def shape_need(asks_max: int, options_max: int) -> dict[str, Any]:
    """The tool, its caps the settings' (`asks_max`, `options_max`)."""
    option = {
        "type": "object",
        "properties": {
            "id": {"type": "string"},
            "label": {"type": "string"},
            "note": {
                "type": "string",
                "description": f"What choosing it means for them, at most {OPTION_NOTE_MAX} characters",
            },
            "approach": {
                "type": "string",
                "enum": list(offers.APPROACHES),
                "description": "usual: the practice for their place or culture; economic: the one that "
                "costs least; special: the one that stands out",
            },
            "cost": {"type": "number", "description": "What it would cost, only where the choice has a cost"},
            "currency": {"type": "string", "description": "ISO 4217, beside cost"},
            "picture": {
                "type": "string",
                "description": "Only where the choice is seen (a cake, a dress, a venue's style): what a "
                "picture of this option shows, in a few words",
            },
        },
        "required": ["id", "label"],
    }
    return {
        "type": "function",
        "function": {
            "name": "shape_need",
            "description": "Set the questions that would shape your answer, and say how long this need "
            "matters. Call it once, where your instructions say.",
            "parameters": {
                "type": "object",
                "properties": {
                    "asks": {
                        "type": "array",
                        "maxItems": asks_max,
                        "description": "When the page waits for the person, the questions that set the "
                        "need's scope, the most important first; otherwise only what would change the "
                        "answer; none for a plain question.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string"},
                                "ask": {
                                    "type": "string",
                                    "description": f"At most {ASK_TEXT_MAX} characters",
                                },
                                "why": {"type": "string", "description": "What the reply would change"},
                                "kind": {
                                    "type": "string",
                                    "enum": list(offers.MODEL_KINDS),
                                    "description": "scope: it sets what the need covers (when, where, how "
                                    "many, how much); detail: it refines one part",
                                },
                                "options": {
                                    "type": "array",
                                    "minItems": offers.OPTIONS_MIN,
                                    "maxItems": options_max,
                                    "description": "The options a careful planner would give: always the "
                                    "usual practice for their place or culture, and an economic variant "
                                    "where the choice has a cost.",
                                    "items": option,
                                },
                            },
                            "required": ["id", "ask", "options"],
                        },
                    },
                    "recurrence": {
                        "type": "string",
                        "enum": list(offers.RECURRENCE),
                        "description": "one_off: done once, however long it takes (a sale, a trip, a "
                        "wedding, a claim, a hire). recurring: the same need comes back on a rhythm (each "
                        "week's dinners, reordering stock, a monthly report). ongoing: work that is never "
                        "finished and keeps growing (software, research, a business).",
                    },
                    "horizon": {
                        "type": "string",
                        "enum": list(offers.HORIZON),
                        "description": "How long the person will come back to it: hours when today's "
                        "answer is the end of it.",
                    },
                    "offer": {
                        "type": "object",
                        "description": "Only when your judgement differs from the usual: nothing for a "
                        "one-off of hours, open for an ongoing need of months, static for anything else. "
                        "Static is a project that waits for the person: what they know, an overview, and "
                        "schedules that fetch. Open is for work you do on your own between visits, goal by "
                        "goal, with their coding agents.",
                        "properties": {
                            "life": {"type": "string", "enum": ["static", "open", "none"]},
                            "why": {"type": "string", "description": "One sentence the person reads"},
                        },
                        "required": ["life"],
                    },
                },
                "required": ["recurrence", "horizon"],
            },
        },
    }


def caps(daemon: Daemon) -> tuple[int, int]:
    """The questions the panel holds open at once, and the options one offers: `asks_max`, `options_max`."""
    params = Params(daemon.settings)
    return int(params.number("asks_max")), int(params.number("options_max"))


def shape_need_tool(daemon: Daemon) -> dict[str, Any]:
    return shape_need(*caps(daemon))


FRAME = (
    "## This is a need, not a project\n"
    "The person asked this from Athena's home. Answer it now, on this page. Never hold the answer back to "
    "ask something first, and never ask for a signature to answer. Let the depth follow the question: a "
    "short one gets a short answer in words, and words alone is a fine answer. When something the answer "
    "needs is missing (their file, their figures, a detail of their situation), answer anyway: a first pass "
    "from what is usual, what you assumed in a few words, and what of theirs would replace it. Never answer "
    "only with what you would need.\n"
    "A table (rows compared in columns), a checklist (things to do, bring or check) or a timeline (steps "
    "by date or in order) goes on the page as a show_blocks part with its lines, never in your words as "
    "markdown: the person can sort it, tick it and keep it. Other figures you keep with record_put (kept "
    "at once, no signature) and show with show_blocks only when a comparison would help; one figure you "
    "assumed is said in a sentence, not drawn. A figure you did not take from the person or from "
    "something you read is assumed, and the page says so. Name `source` only when the figures are there.\n"
    "Before you write your answer, call shape_need once: the few things that would change the answer "
    "(none for a plain question), each with the options a careful planner would give, and how often and "
    "how long this need matters. Then show any part. Then write the answer: only what the parts do not "
    "show, the last thing you write, and nothing follows it.\n"
    "Nothing from this need is remembered. Asked to remember something, say it stays with this need, and "
    "that keeping the need makes it a project."
)


#: What `shape_need` answers in a reply in threads, where her words came first.
SET_AFTER = "Set beside your answer, which is on the page already: your turn is over, so write nothing more."


def _among(ask: ShapeAsk, others: list[ShapeAsk]) -> bool:
    return any(o["id"] == ask["id"] or offers.same_words(o["ask"], ask["ask"]) for o in others)


class Drawn:
    """What one turn sets for the decision panel, and what it read from outside."""

    def __init__(self) -> None:
        self.asks: list[ShapeAsk] = []
        self.carried: list[ShapeAsk] = []
        self.offer: OfferPart | None = None
        self.read: list[tuple[str, str]] = []
        #: How the reply started (COMPOSITION.md 1), once its outline named it; None in a single run.
        self.mode: OutlineMode | None = None
        #: What the outline says the need values when keeping it plans a sale (`offer.WORTH`).
        self.worth: str | None = None
        #: Her open questions, at most: the setting `asks_max`, read when `shape_need` lands.
        self.asks_max = ASKS_CEILING
        self._serves: list[str] = []
        #: Told each time `shape_need` lands (a reply in threads sends them at once); None: before `done`.
        self.on_set: Callable[[], None] | None = None
        self._sent: list[dict[str, Any]] | None = None

    def serves(self, turn_id: str) -> None:
        with _LOCK:
            _LIVE[turn_id] = self
        self._serves.append(turn_id)

    def carry(self, asks: list[ShapeAsk]) -> None:
        """The questions that stay on the panel from the turn before (`unanswered`): those answered, folded,
        and after a pick, those the person has not answered yet."""
        self.carried = asks

    def events(self) -> list[dict[str, Any]]:
        """The turn's `shape` and `offer` events, when there is something in them and they were not sent
        already as they stand (`send`)."""
        out = self._now()
        return [] if self._sent is not None and out == self._sent else out

    def send(self) -> list[dict[str, Any]]:
        """The events as they stand now, kept as sent; nothing when they were sent so already."""
        out = self._now()
        if out == self._sent:
            return []
        self._sent = out
        return [dict(e) for e in out]

    def asks_now(self) -> list[ShapeAsk]:
        """The panel's questions in its order: the folded ones (her asking one again is dropped); then the
        open ones, carried first unless she asked them again (by id or words), at most `asks_max`, each a
        scope question while the page waits for its scope; then keeping, the closing question, once the
        page no longer waits for its scope."""
        carried = [a for a in self.carried if a.get("kind") != "keep"]
        folded = [a for a in carried if "resolved" in a][-ASKS_CEILING:]
        hers = [a for a in self.asks if not _among(a, folded)]
        held = [a for a in carried if "resolved" not in a and not _among(a, hers)]
        open_now = [*held, *hers][: self.asks_max]
        if self.mode == "questions":
            open_now = [{**a, "kind": "scope"} for a in open_now]
        # this turn's offer, or the one carried until the person answers it by keeping or not
        held_keep = next((a for a in self.carried if a.get("kind") == "keep"), None)
        keep = offers.keep_ask(self.offer, worth=self.worth) if self.offer or self.worth else held_keep
        waits = self.mode == "questions"  # the page waits for its scope: keeping is asked once it is drawn
        return [*folded, *open_now, *([keep] if keep is not None and not waits else [])]

    def _now(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        asks = self.asks_now()
        if asks:
            out.append({"type": "shape", "asks": asks})
        if self.offer is not None:
            out.append({**self.offer, "type": "offer"})
        for event in out:
            event.pop("kind", None)
        return out


_LOCK = threading.Lock()
_LIVE: dict[str, Drawn] = {}


@contextmanager
def drawing() -> Iterator[Drawn]:
    """One turn's, live until the turn ends (or its stream is closed early)."""
    held = Drawn()
    try:
        yield held
    finally:
        with _LOCK:
            for turn_id in held._serves:
                if _LIVE.get(turn_id) is held:
                    del _LIVE[turn_id]


def _serving(turn_id: str | None) -> Drawn | None:
    with _LOCK:
        return _LIVE.get(turn_id or "")


def saw(turn_id: str | None, where: str, text: str) -> None:
    """A need's turn read `text` from `where`; nothing for any other turn."""
    if held := _serving(turn_id):
        held.read.append((where, text))


def pictured(daemon: Daemon, space_id: str, shaped: offers.Shaped) -> list[ShapeAsk]:
    """The asks with a picture on each option that is seen by nature, one each from `pictures.generate`
    while `pictures_generator` names a provider; with none (the default) they show without one."""
    if not shaped.pictures or Params(daemon.settings).get("pictures_generator") == "none":
        return shaped.asks
    from athena import pictures

    out: list[ShapeAsk] = []
    for ask in shaped.asks:
        options = []
        for option in ask["options"]:
            prompt = shaped.pictures.get((ask["id"], option["id"]))
            got = pictures.generate(daemon, space_id, prompt, n=1) if prompt else []
            options.append({**option, "picture": got[0]} if got else option)
        out.append({**ask, "options": options})
    return out


def act(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    """One `shape_need` call: kept for the turn that asked; the last call of a turn stands."""
    held = _serving(source.turn_id)
    if held is None or not daemon.spaces.is_need(space_id):
        return Dispatched("That is only for a need, while you answer it.", refused=True)
    asks_max, options_max = caps(daemon)
    held.asks_max = asks_max
    held.asks = pictured(
        daemon, space_id, offers.asks(args.get("asks"), asks_max=asks_max, options_max=options_max)
    )
    held.offer = offers.offer(args)
    if held.on_set is not None:  # a reply in threads: her words came first (needs/threads.py)
        held.on_set()
        return Dispatched(SET_AFTER)
    return Dispatched("Set beside your answer.")


def put_record(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    """`record_put` in a need: kept at once and marked by where its figures stand."""
    held = _serving(source.turn_id)
    return need_records.put(daemon, space_id, args, held.read if held else [])


def show_parts(daemon: Daemon, space_id: str, args: dict[str, Any], source: Source) -> Dispatched:
    """`show_blocks` in a need: a table, a checklist or a timeline may bring its lines (needs/parts.py)."""
    from athena.needs import parts

    held = _serving(source.turn_id)
    return parts.act(daemon, space_id, args, held.read if held else [])


def tools(daemon: Daemon, space_id: str, *, hers: bool = True) -> list[dict[str, Any]]:
    """What a need's turn is offered: looking memory up (never writing it), her browser and the need's
    apps, records of every kind kept at once, report parts, and `shape_need`. `hers`: a turn of the
    person's own, which also has their plans and budgets."""
    from athena.apps import tools as apps_tools
    from athena.browser import actions as browser
    from athena.records import actions as records
    from athena.report import chat as report_parts
    from athena.turn import TOOLS
    from athena.usage import tools as usage_tools

    out = [TOOLS["recall"], TOOLS["add_app"]]
    out += browser.offered(daemon, space_id)
    out += [records.TOOLS["record_list"], need_records.tool()]
    if hers:
        out += usage_tools.offered()
    out += report_parts.offered(daemon, space_id) + apps_tools.offered(daemon, space_id)
    return [*out, shape_need_tool(daemon)]


def is_thread(turn: Turn) -> bool:
    """Whether an Athena turn is her reply in a question's own thread (needs/asks.py), not an answer."""
    parts = turn.get("parts") or []
    return bool(parts) and parts[0]["kind"] == "tool" and parts[0]["name"] == THREAD


def is_open(ask: ShapeAsk) -> bool:
    """A question the person has not answered yet; the closing one is answered by keeping, or not."""
    return "resolved" not in ask and ask.get("kind") != "keep"


def _set_by(parts: list[TurnPart] | None) -> list[ShapeAsk] | None:
    """The questions a turn set for the panel, None when it set none: a reply in threads may send them again,
    and the last stands."""
    return next((part["asks"] for part in reversed(parts or []) if part["kind"] == "shape"), None)


def newest_asks(daemon: Daemon, space_id: str) -> list[ShapeAsk]:
    """The questions on the panel now: those her newest answer set, as a question's thread last changed
    them; none when that answer set none."""
    for turn in reversed(daemon.conversation.list(space_id)):
        if turn["role"] != "athena":
            continue
        asks = _set_by(turn.get("parts"))
        if asks is not None or not is_thread(turn):
            return asks or []
    return []


@dataclass(frozen=True)
class Panel:
    """The questions on a space's panel, and the turn of hers that set them."""

    space_id: str
    turn_id: str
    since: str
    asks: list[ShapeAsk]


#: The turn `newest_asks` reads the panel from, for every need and every project kept from one that is not
#: closed: her newest but for the replies in a question's thread that set no questions.
PANELS = f"""
SELECT t.space_id, t.id, t.created, t.parts FROM spaces s JOIN turns t ON t.rowid = (
  SELECT x.rowid FROM turns x WHERE x.space_id = s.id AND x.role = 'athena' AND NOT
    CASE WHEN json_valid(x.parts) THEN json_extract(x.parts, '$[0].kind') IS 'tool'
      AND json_extract(x.parts, '$[0].name') IS '{THREAD}' AND NOT EXISTS (
        SELECT 1 FROM json_each(x.parts) p WHERE json_extract(p.value, '$.kind') = 'shape')
    ELSE 0 END
  ORDER BY x.rowid DESC LIMIT 1)
WHERE (s.life = 'once' OR s.kept_turn IS NOT NULL) AND COALESCE(s.phase, '') != 'closed'
  AND (instr(t.parts, '"shape"') OR NOT json_valid(t.parts))
"""


def panels(store: Store) -> list[Panel]:
    """The panel of every need, and of every project kept from one, that is not closed and whose newest answer
    set one: `newest_asks`, in one read of them all. A turn whose parts cannot be read is left out and
    logged."""

    def panel(r: Any) -> Panel:
        parts = json.loads(r["parts"]) if r["parts"] else None
        return Panel(r["space_id"], r["id"], r["created"], _set_by(parts) or [])

    return readable("a need's questions", store.query(PANELS), panel)


def newest_offer(daemon: Daemon, space_id: str) -> OfferPart | None:
    """Her newest offer to keep the need, from the replies that answered it; None before one."""
    for turn in reversed(daemon.conversation.list(space_id)):
        if turn["role"] == "athena" and not is_thread(turn):
            for part in reversed(turn.get("parts") or []):
                if part["kind"] == "offer":
                    made: OfferPart = part
                    return made
    return None


def closing(daemon: Daemon, space_id: str, asks: list[ShapeAsk]) -> list[ShapeAsk]:
    """The questions after a word in one question's thread changed one: keeping, the closing question,
    joins them once no question that sets the page's scope is open, made from her newest offer."""
    if any(a.get("kind") == "keep" or (a.get("kind") == "scope" and "resolved" not in a) for a in asks):
        return asks
    from athena.needs import threads

    keep = offers.keep_ask(newest_offer(daemon, space_id), worth=threads.worth_before(daemon, space_id))
    return [*asks, keep] if keep is not None else asks


def _picked(ask: ShapeAsk, option_id: str) -> str:
    return next((f"- {ask['ask']} → {o['label']}" for o in ask["options"] if o["id"] == option_id), "")


def answered(daemon: Daemon, space_id: str, answers: dict[str, str]) -> list[str]:
    """The person's picks in words, read from the questions on the panel: each `ask → option`. A pick of an
    ask that is no longer there says nothing; their own words are in the turn's text."""
    return [
        line for ask in newest_asks(daemon, space_id) if (line := _picked(ask, answers.get(ask["id"], "")))
    ]


def unanswered(daemon: Daemon, space_id: str, answers: dict[str, str]) -> list[ShapeAsk]:
    """What stays on the panel beside her next answer: every question answered before or picked now,
    folded (`resolved`, the option picked), and after a pick, those not answered yet, as they stand; words
    of the person's own pick nothing, so they carry the folded ones alone. The closing question stays until
    it is answered by keeping or not (her next offer asks it again in its words); while it waited for the
    page's scope, it is made from her newest offer."""
    out: list[ShapeAsk] = []
    asks = newest_asks(daemon, space_id)
    if not any(a.get("kind") == "keep" for a in asks) and (made := newest_offer(daemon, space_id)):
        asks = [*asks, *([keep] if (keep := offers.keep_ask(made)) else [])]
    for ask in asks:
        if ask.get("kind") == "keep":
            out.append(ask)
            continue
        picked = answers.get(ask["id"])
        if picked is not None and any(o["id"] == picked for o in ask["options"]):
            out.append({**ask, "resolved": picked})  # picked now, or picked again once reopened
        elif "resolved" in ask or answers:  # folded before; or after a pick, still open
            out.append(ask)
    return out


def frame(daemon: Daemon, space_id: str, answers: dict[str, str]) -> str:
    """What she is told in a need's turn, with what the person just picked, what was settled before, and
    what is still asked."""
    out = FRAME
    if lines := (answered(daemon, space_id, answers) if answers else []):
        picked = "\n".join(lines)
        out += f"\n\n## They answered what you asked\n{picked}\nRedraw the page with these."
    carried = unanswered(daemon, space_id, answers)
    settled = [
        line for a in carried if a["id"] not in answers and (line := _picked(a, a.get("resolved", "")))
    ]
    if settled:
        out += "\n\n## Settled before\nAsked and answered; never ask them again:\n" + "\n".join(settled)
    if left := [a for a in carried if is_open(a)]:
        still = "\n".join(f"- {a['ask']}" for a in left)
        out += (
            "\n\n## Still asked beside your answer\nNot answered yet; they stay on the page as they are, so "
            f"do not ask them again, in any words. Ask only what they do not.\n{still}"
        )
    return out
