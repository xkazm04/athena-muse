"""Design turns (ADR 0007, 0010): each reply is a frame (her line, sketch ops, at most one ask).

A design turn is an ordinary turn in a Project (`turn.run_turn` with `design=`), so her small window
shows it. It offers `recall` and the design's own tools only. Every sketch call applies at once and
streams; nothing is stored until the turn ends with words, an op or an ask. A failed or empty reply
ends with `error` and nothing is left changed.

`Design` is what `run_turn` asks of one. `SketchDesign` is the shaping conversation over a sketch and
a rubric, with no knowledge of what is being shaped.
"""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from difflib import SequenceMatcher
from typing import Any, ClassVar, Protocol, cast

from athena.app import Daemon
from athena.contracts import (
    ASK_TEXT_MAX,
    FOLLOW_UPS_MAX,
    LABEL_MAX,
    SUGGESTIONS_MAX,
    SUGGESTIONS_MIN,
    Ask,
    NodeSite,
    Sketch,
    SketchNode,
    SketchOp,
    Slot,
    Surface,
)
from athena.engine import ToolCall
from athena.sketching import sketch as sketches
from athena.sketching.rubric import Rubric
from athena.sketching.sketch import Said, SketchError

SUGGESTIONS = (SUGGESTIONS_MIN, SUGGESTIONS_MAX)
SUGGESTION_SEPARATOR = "|"
_AUTO_ID = re.compile(r"n(\d+)")


def _tool(name: str, description: str, props: dict[str, str], required: list[str]) -> dict[str, Any]:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": {k: {"type": "string", "description": v} for k, v in props.items()},
                "required": required,
            },
        },
    }


def _or(items: tuple[str, ...]) -> str:
    """`a, b or c`."""
    return items[0] if len(items) < 2 else f"{', '.join(items[:-1])} or {items[-1]}"


def sketch_tool(rubric: Rubric, subject: str) -> dict[str, Any]:
    """The `sketch` tool over the rubric's kinds and places; `subject` is what the sketch draws. On a
    rubric with `app` nodes it takes a node's real website too (ADR 0014)."""
    sited = (
        {
            "site": "add or change, app nodes only: the real website's address where this happens, like "
            "https://portal.example.org, when the person named it or it is certain; never invent one. "
            "It stays your proposal until the person confirms it"
        }
        if "app" in rubric.kinds
        else {}
    )
    return _tool(
        "sketch",
        f"Change the sketch of {subject} at once: add a node, change one, remove a node or a link, "
        "or link two nodes. Places never move; a new node takes the next place.",
        sited
        | {
            "op": "add, change, remove or link",
            "id": "The node's id (add: optional, one is given if empty; change and remove: required)",
            "kind": f"{_or(rubric.kinds)} (add: required)",
            "slot": f"{_or(rubric.places)} (add: required)",
            "label": f"A few plain words, at most {LABEL_MAX} characters (add: required)",
            "detail": "An optional second line",
            "link_from": "link, or remove a link: the id the arrow starts at",
            "link_to": "link, or remove a link: the id the arrow ends at",
            "quote": "add: the person's exact words this node comes from, if it does (3 words or more); "
            "the label and detail must be in those words, or it stays your proposal",
        },
        ["op"],
    )


def ask_tool(rubric: Rubric) -> dict[str, Any]:
    """The `ask` tool over the rubric's places."""
    return _tool(
        "ask",
        "Ask the person one question about one slot, with 2 to 4 short suggested answers. "
        "At most one per reply.",
        {
            "slot": _or(rubric.places),
            "text": f"The question, at most {ASK_TEXT_MAX} characters",
            "suggestions": "2 to 4 short answers, separated by ' | '",
        },
        ["slot", "text", "suggestions"],
    )


def _plain(text: str) -> str:
    return " ".join(text.split())


def _arg(call: ToolCall, key: str) -> str:
    """A tool argument as trimmed text; absent, null or empty is ""."""
    value = call.arguments.get(key)
    return "" if value is None else str(value).strip()


# --- what run_turn asks of a design turn -----------------------------------------------------------


class Design(Protocol):
    """`run_turn(..., design=...)` offers its tools, adds its frame, hands it the calls it owns,
    ledgers every model call on its surface, and asks it to settle when the reply counts."""

    @property
    def surface(self) -> Surface: ...

    @property
    def progressed(self) -> bool:
        """The reply changed something or asked something."""
        ...

    def round_done(self) -> bool:
        """A model round ended: is the frame whole, so no further round is needed?"""
        ...

    @property
    def one_line(self) -> bool:
        """Only the first round with words reaches the person (a shaping frame); a tool loop that
        reads first and answers later says False."""
        ...

    def owns(self, name: str) -> bool: ...

    def tools(self) -> list[dict[str, Any]]: ...

    def frame(self) -> str: ...

    def call(self, call: ToolCall) -> tuple[str, list[dict[str, Any]]]:
        """(the tool result in plain words, the events to stream)."""
        ...

    def fallback(self) -> str:
        """Her line when the reply had no words but did progress."""
        ...

    def record(self, reply: str) -> str:
        """The reply as kept in the conversation."""
        ...

    def settle(self) -> list[dict[str, Any]]:
        """Stores what the reply changed and answers the closing events; only for a reply that counts."""
        ...


#: Her new guesses per reply (pieces not in the person's words). Measured: without a cap one engine drew
#: every place in pencil on the first reply and asked nothing (onboarding parity baseline, case 2).
PROPOSALS_MAX = 2
#: Labels of rubbed-out guesses kept per draft (the oldest drop off).
RUBBED_MAX = 30
#: How close a new guess may come to a rubbed-out one before it counts as the same guess.
RUBBED_LIKE = 0.85
#: The first frame's ask result: one more silent round to draw what the person already said.
ASKED_FIRST = (
    "Asked. Now draw everything else the person already told you, with their words as quotes; "
    "write no more words and ask nothing else."
)


def _norm(label: str) -> str:
    return " ".join(label.casefold().split())


def _rubbed(label: str, rubbed: list[str]) -> bool:
    """Whether `label` is (nearly) a guess the person rubbed out."""
    new = _norm(label)
    return any(new == _norm(r) or SequenceMatcher(None, new, _norm(r)).ratio() >= RUBBED_LIKE for r in rubbed)


TOO_MANY_PROPOSALS = (
    f"Not drawn: at most {PROPOSALS_MAX} new guesses per reply. Ask the person about the rest instead."
)


# --- the shaping conversation over a sketch and a rubric -------------------------------------------


class SketchDesign(ABC):
    """One shaping turn over a sketch and a rubric: the `sketch` and `ask` tools, the frame (the rules,
    the places, the person's words, the sketch, coverage, the questions asked), the quote that proves a
    node is in the person's words, and the cap on questions per place. What is shaped and where it is
    kept belong to the subclass: `rules`, `subject`, `surface` and `settle`."""

    surface: ClassVar[Surface] = "design"
    #: Her rules for this conversation, at the top of the frame.
    rules: ClassVar[str] = ""
    #: What the sketch draws, in the `sketch` tool's description.
    subject: ClassVar[str] = "what the person described"
    #: Her new guesses per reply, or None for no cap (the chore's design caps them; a twin's does not).
    proposals_max: ClassVar[int | None] = None

    def __init__(
        self,
        daemon: Daemon,
        rubric: Rubric,
        sketch: Sketch,
        need: str,
        space_id: str,
        skipped: frozenset[str] = frozenset(),
        asked: dict[str, int] | None = None,
        rubbed: list[str] | None = None,
    ) -> None:
        self.daemon = daemon
        self.rubric = rubric
        self.sketch = sketch
        self.need = need
        self.space_id = space_id
        self.skipped = skipped
        self.asked = dict(asked or {})
        self.applied: list[SketchOp] = []
        self.ask: Ask | None = None
        #: Her new pieces this reply that are not the person's words (PROPOSALS_MAX caps them).
        self.proposed = 0
        #: Labels of her guesses the person rubbed out: listed in the frame, refused if proposed again.
        self.rubbed = list(rubbed or [])
        #: The first frame (an empty sketch) may take one more silent round after her question.
        self.first = not sketch["nodes"]
        self._drawing_left = 0

    # --- what run_turn asks -----------------------------------------------------------------------

    @staticmethod
    def owns(name: str) -> bool:
        return name in ("sketch", "ask")

    def tools(self) -> list[dict[str, Any]]:
        return [sketch_tool(self.rubric, self.subject), ask_tool(self.rubric)]

    @property
    def progressed(self) -> bool:
        """The reply changed the sketch or asked something."""
        return bool(self.applied) or self.ask is not None

    def round_done(self) -> bool:
        """Her question is asked: the turn ends with this round (one line per frame). On the first frame
        one more silent round may draw the rest of what the person already said (a long need)."""
        if self.ask is None:
            return False
        if self._drawing_left > 0:
            self._drawing_left -= 1
            return False
        return True

    one_line = True

    def frame(self) -> str:
        places = self.rubric.places
        cov = self.rubric.coverage(self.sketch, self.skipped)
        parts = [self.rules, "### The slots (what the sketch must cover)"]
        parts += [f"- {p}: {self.rubric.meaning[p]} (usual kind: {self.rubric.usual(p)})" for p in places]
        parts.append(f"### The person's need, in their words\n{self.need}")
        parts.append("### The sketch now")
        if self.sketch["nodes"]:
            for n in self.sketch["nodes"]:
                whose = "the person's" if n["origin"] == "you" else "your proposal"
                state = "confirmed" if n["confirmed"] else "not confirmed"
                line = f'- [{n["id"]}] {n["kind"]} in {n["slot"]}: "{n["label"]}" ({whose}, {state})'
                if "site" in n:
                    agreed = "confirmed" if n["site"]["confirmed"] else "your proposal"
                    line += f"; website {n['site']['url']} ({agreed})"
                parts.append(line)
            parts += [f"- link {e['from']} -> {e['to']}" for e in self.sketch["edges"]]
        else:
            parts.append("- (empty)")
        if self.rubbed:
            parts.append("### Rubbed out by the person (never propose these again; ask instead)")
            parts += [f'- "{label}"' for label in self.rubbed]
        parts.append(
            "### Coverage now (1 = the person confirmed a node, 0.5 = only your proposals, 0 = empty, "
            "skipped = the person left it open)"
        )
        parts += [f"- {p}: {_value(cov[p])}" for p in places]
        parts.append(f"### Questions asked per slot (at most {FOLLOW_UPS_MAX + 1} each)")
        parts += [f"- {p} asked {self.asked.get(p, 0)}" for p in places]
        return "\n".join(parts)

    def call(self, call: ToolCall) -> tuple[str, list[dict[str, Any]]]:
        """(the tool result in plain words, the events to stream)."""
        if call.name == "ask":
            return self._ask(call)
        return self._sketch(call)

    def fallback(self) -> str:
        """Her line when the reply had no words but did change the sketch or ask."""
        return self.ask["text"] if self.ask is not None else "I changed the sketch."

    def record(self, reply: str) -> str:
        """The reply as kept in the conversation: with her question, so the history reads whole."""
        if self.ask is not None and self.ask["text"] not in reply:
            return f"{reply}\n\n{self.ask['text']}"
        return reply

    @abstractmethod
    def settle(self) -> list[dict[str, Any]]:
        """Stores the frame and answers the closing events, `coverage` among them."""

    # --- for settle ---------------------------------------------------------------------------------

    def asked_after(self) -> dict[str, int]:
        """The questions asked per place, this reply's included."""
        asked = dict(self.asked)
        if self.ask is not None:
            asked[self.ask["slot"]] = asked.get(self.ask["slot"], 0) + 1
        return asked

    # --- the two actions ------------------------------------------------------------------------

    def _ask(self, call: ToolCall) -> tuple[str, list[dict[str, Any]]]:
        if self.ask is not None:
            return "You already asked a question in this reply; ask one at a time.", []
        slot = _arg(call, "slot")
        if slot not in self.rubric.places:
            return f"The slot must be one of {', '.join(self.rubric.places)}.", []
        used = self.asked.get(slot, 0)
        if used > FOLLOW_UPS_MAX:
            return f"You have asked enough about {slot}; move on or let the person write it.", []
        text = _plain(_arg(call, "text"))
        if not 1 <= len(text) <= ASK_TEXT_MAX:
            return f"Ask one short question, 1 to {ASK_TEXT_MAX} characters.", []
        suggestions: list[str] = []
        for raw in _arg(call, "suggestions").split(SUGGESTION_SEPARATOR):
            s = _plain(raw)
            if s and s.casefold() not in {x.casefold() for x in suggestions}:
                suggestions.append(s)
        low, high = SUGGESTIONS
        if not low <= len(suggestions) <= high:
            return f"Give {low} to {high} different short answers, separated by ' | '.", []
        if any(len(s) > LABEL_MAX for s in suggestions):
            return f"Each suggested answer is at most {LABEL_MAX} characters.", []
        # one of the rubric's places; the chore's are Slot
        ask: Ask = {"slot": cast("Slot", slot), "text": text, "suggestions": suggestions, "follow_up": used}
        self.ask = ask
        if self.first:
            self._drawing_left = 1
            return ASKED_FIRST, [{"type": "ask", "ask": ask}]
        return "Asked. Your reply ends here; say nothing more.", [{"type": "ask", "ask": ask}]

    def _sketch(self, call: ToolCall) -> tuple[str, list[dict[str, Any]]]:
        op = _arg(call, "op").lower()
        note = ""
        try:
            if op == "add":
                ops: list[SketchOp] = [{"op": "add", "node": self._new_node(call)}]
            elif op == "change":
                fields: dict[str, Any] = {
                    k: _arg(call, k) for k in ("label", "detail", "kind", "slot") if _arg(call, k)
                }
                if _arg(call, "site") and "app" in self.rubric.kinds:
                    fields["site"] = {"url": _arg(call, "site")}
                ops = [{"op": "change", "node": cast("SketchNode", {"id": _arg(call, "id"), **fields})}]
            elif op == "remove" and _arg(call, "id"):
                ops = [{"op": "remove", "node": cast("SketchNode", {"id": _arg(call, "id")})}]
            elif op in ("remove", "link"):
                if not _arg(call, "link_from") or not _arg(call, "link_to"):
                    raise SketchError(
                        f"{op} needs an id, or link_from and link_to"
                        if op == "remove"
                        else "link needs link_from and link_to"
                    )
                edge = {"from": _arg(call, "link_from"), "to": _arg(call, "link_to")}
                ops = [cast("SketchOp", {"op": op, "edge": edge})]
            else:
                raise SketchError("the op must be add, change, remove or link")
            said = self.said()
            sketch, applied = sketches.apply(self.sketch, ops, self.rubric, said)
        except SketchError as e:
            return f"Not drawn: {e}. The sketch is unchanged.", []
        if op == "add":
            node = applied[0]["node"]
            guess = not node["confirmed"]  # neither the person's words nor an answer they picked
            if guess and _rubbed(node["label"], self.rubbed):
                return f'Not drawn: the person rubbed out "{node["label"]}". Do not propose it again.', []
            if guess and self.proposals_max is not None and self.proposed >= self.proposals_max:
                return TOO_MANY_PROPOSALS, []
            note = _note(node, _arg(call, "quote"), said)
        self.sketch = sketch
        self.applied += applied
        self.proposed += sum(1 for o in applied if o["op"] == "add" and not o["node"]["confirmed"])
        return _done(applied) + note, [{"type": "sketch", "ops": applied}]

    def _new_node(self, call: ToolCall) -> SketchNode:
        """The model's node as asked; whose it is, the sketch decides from the quote (ADR 0028)."""
        node = cast(
            "SketchNode",
            {
                "id": _arg(call, "id") or self._next_id(),
                "kind": _arg(call, "kind"),
                "slot": _arg(call, "slot"),
                "label": _arg(call, "label"),
            },
        )
        if _arg(call, "detail"):
            node["detail"] = _arg(call, "detail")
        if _arg(call, "quote"):
            node["quote"] = _arg(call, "quote")
        if _arg(call, "site") and "app" in self.rubric.kinds:
            # Always her pencil, even on the person's own node: they confirm the address on screen.
            node["site"] = cast("NodeSite", {"url": _arg(call, "site"), "confirmed": False})
        return node

    def _next_id(self) -> str:
        taken = [int(m.group(1)) for n in self.sketch["nodes"] if (m := _AUTO_ID.fullmatch(n["id"]))]
        return f"n{max(taken, default=0) + 1}"

    def said(self) -> Said:
        """What the person said in this Project: the need and the lines they typed, apart from the
        answers they picked from her suggestions (ADR 0028)."""
        typed, picked = self.daemon.conversation.persons(self.space_id)
        return Said([self.need, *typed], picked)

    def _quoted(self, quote: str) -> bool:
        """Whether `quote` (3 words or more, case ignored) is verbatim in what the person said in this
        Project: the need, a typed line, or an answer they picked. For the person's say-so on a
        setting; whose words a node holds, `sketches.apply` decides."""
        return sketches.whose(quote, self.said()) is not None


def _note(node: SketchNode, quote: str, said: Said) -> str:
    """What a new node is, for her tool result."""
    if node["origin"] == "you":
        return " It is in the person's own words, so it is theirs."
    if node["confirmed"]:
        return " The person picked those words from your suggestions: agreed, but still your wording."
    if quote and sketches.whose(quote, said) is not None:
        return " Its label and detail are not the quoted words, so it stays your proposal."
    if quote:
        return " That quote is not in the person's own words, so it stays your proposal."
    return " It is your proposal until the person confirms it."


def _value(v: object) -> str:
    return "skipped" if v == "skipped" else ("0.5" if v == 0.5 else str(int(cast("float", v))))


def _done(applied: list[SketchOp]) -> str:
    lines: list[str] = []
    for op in applied:
        if "node" in op:
            n = op["node"]
            verb = {"add": "Added", "change": "Changed", "remove": "Removed"}.get(op["op"], op["op"])
            lines.append(f'{verb} [{n["id"]}] {n["kind"]} in {n["slot"]}: "{n["label"]}".')
        elif "edge" in op:
            e = op["edge"]
            verb = "Linked" if op["op"] == "link" else "Removed the link"
            lines.append(f"{verb} {e['from']} -> {e['to']}.")
    return " ".join(lines)
