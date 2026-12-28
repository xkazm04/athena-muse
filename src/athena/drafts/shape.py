"""The chore's design turn on the shared shaping conversation (ADR 0007): `ChoreDesign` shapes a chore draft
on the chore's rubric (surface `design`), and the flow at the end (`start`, `say`, `confirm`, `drop`)
drives it."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any, ClassVar, cast

from athena.app import Daemon
from athena.contracts import NAME_MAX, NEED_MAX, Draft, Slot, StageView, Surface
from athena.drafts.rubric import CHORE_RUBRIC
from athena.engine import Engine
from athena.errors import ApiError
from athena.settings import ACTIVE_SPACE_KEY
from athena.sketching import sketch as sketches
from athena.sketching.design import PROPOSALS_MAX, RUBBED_MAX, SketchDesign, _norm
from athena.sketching.sketch import SketchError
from athena.turn import run_turn


def default_name(need: str) -> str:
    """The Project's first name: the need, cut to NAME_MAX at a word boundary."""
    return _cut(need, NAME_MAX)


def _cut(text: str, n: int) -> str:
    text = " ".join(text.split())
    if len(text) <= n:
        return text
    head = text[: n - 1]
    if " " in head and text[n - 1] != " ":
        head = head.rsplit(" ", 1)[0]
    return head.rstrip(" ,;:.-") + "…"


# --- the chore's design (ADR 0007) ------------------------------------------------------------------

RULES = (
    "## Drawing the chore with the person\n"
    "The person wants to hand a chore to you. Together you draw a sketch of the process: their "
    "picture of it, not a program. Use `sketch` to draw what they told you and to propose what is "
    "missing; use `ask` for the next useful question.\n"
    "Rules:\n"
    "- At most one `ask` per reply, with 2 to 4 short suggested answers.\n"
    "- Never say or imply the sketch is complete, done or ready. The person decides when it is enough.\n"
    "- Draw the person's own words with `quote` set to their exact words; anything else you add is "
    "your proposal, and the person confirms it on screen.\n"
    f"- Propose at most {PROPOSALS_MAX} new pieces per reply that the person did not say; "
    "ask about the rest.\n"
    "- Write your line once, before your calls: one or two short sentences. Do not describe the "
    "sketch, say what is on screen, or say you are waiting. Never mention tools, ids or slots by name."
)


class ChoreDesign(SketchDesign):
    """One design turn over one chore draft, on the chore's rubric. Settling stores the draft (the
    sketch, the questions asked, step `shape`, the open question) and names the Project after its
    first need node."""

    surface: ClassVar[Surface] = "design"
    rules: ClassVar[str] = RULES
    subject: ClassVar[str] = "the person's process"
    proposals_max: ClassVar[int | None] = PROPOSALS_MAX

    def __init__(
        self,
        daemon: Daemon,
        draft: Draft,
        skipped: frozenset[Slot],
        asked: dict[Slot, int],
        view: StageView | None = None,
    ) -> None:
        super().__init__(
            daemon,
            CHORE_RUBRIC,
            draft["sketch"],
            draft["need"],
            draft["space_id"],
            frozenset(skipped),
            cast("dict[str, int]", asked),
            rubbed=draft.get("rubbed", []),
        )
        self.draft = draft
        self.view = view

    def settle(self) -> list[dict[str, Any]]:
        """Stores the frame (sketch, the question count, step `shape`) and answers the closing
        `coverage` event. Called only for a reply that counts."""
        asked = cast("dict[Slot, int]", self.asked_after())
        draft = cast("Draft", {**self.draft, "sketch": self.sketch, "step": "shape"})
        if self.ask is not None:  # the open question is kept, so a reopened stage shows it
            draft["ask"] = self.ask
        else:
            cast("dict[str, Any]", draft).pop("ask", None)
        if self.view is not None:  # the comparison between the stage's views counts only replies that count
            views = dict(self.draft.get("views", {}))
            views[self.view] = views.get(self.view, 0) + 1
            draft["views"] = views
        stored = self.daemon.drafts.put(draft, asked=asked)
        _rename(self.daemon, stored)
        return [{"type": "coverage", "coverage": stored["coverage"], "agreed": stored["agreed"]}]


def _rename(daemon: Daemon, draft: Draft) -> None:
    """The Project takes the first need node's label while it still has its first name."""
    space = daemon.spaces.get(draft["space_id"])
    if space["name"] != default_name(draft["need"]):
        return
    first = next((n for n in draft["sketch"]["nodes"] if n["slot"] == "need"), None)
    if first is None:
        return
    name = _cut(first["label"], NAME_MAX)
    if name != space["name"]:
        daemon.spaces.update(space["id"], {"name": name})
        daemon.events.publish({"type": "space_changed", "space_id": space["id"]})


# --- the flow -------------------------------------------------------------------------------------


def _busy(daemon: Daemon, draft: Draft) -> None:
    if daemon.busy.running(draft["space_id"]):
        raise ApiError("space_busy", "Athena is still answering; try again when she is done")


def _shaping(draft: Draft) -> None:
    if draft["step"] not in ("describe", "shape"):
        raise ApiError("bad_request", "this draft is past the sketch; go back to the sketch first")


def start(daemon: Daemon, need: str) -> Draft:
    """Creates the Project and the draft at `describe` and makes the Project active. Nothing runs:
    the first `say` with empty text runs the first stage turn on the need. Validates first."""
    if not isinstance(need, str) or not 1 <= len(need.strip()) <= NEED_MAX:
        raise ApiError("bad_request", f"describe the need in 1 to {NEED_MAX} characters")
    need = need.strip()
    if daemon.busy.any_running():
        raise ApiError("space_busy", "Athena is working; try again when she is done")
    space = daemon.spaces.create({"name": default_name(need)})
    daemon.events.publish({"type": "space_changed", "space_id": space["id"]})
    daemon.settings.set(ACTIVE_SPACE_KEY, space["id"])
    daemon.events.publish({"type": "active_space", "space_id": space["id"]})
    return daemon.drafts.create(space["id"], need)


def say(
    daemon: Daemon,
    engine: Engine,
    draft_id: str,
    text: str,
    choice: str | None,
    view: StageView | None = None,
) -> Iterator[dict[str, Any]]:
    """One stage turn: TurnEvents plus `sketch`, `ask` and `coverage`. Validates before returning.

    On a `describe` draft with nothing said, the need is the person's words. Afterwards the person
    types `text` or picks a suggestion (`choice`, kept as picked: their agreement, not their words,
    ADR 0028); one of the two, not both.
    """
    draft = daemon.drafts.get(draft_id)
    _shaping(draft)
    text, picked = text.strip(), (choice or "").strip()
    if text and picked:
        raise ApiError("bad_request", "send what you typed or the answer you picked, not both")
    words = text or picked
    if not words:
        if draft["step"] != "describe":
            raise ApiError("bad_request", "say something, or pick one of her suggestions")
        words = draft["need"]
    _busy(daemon, draft)
    asked, skipped = daemon.drafts.asked(draft_id), daemon.drafts.skipped(draft_id)
    design = ChoreDesign(daemon, draft, skipped, asked, view)
    return run_turn(daemon, engine, words, draft["space_id"], design=design, picked=bool(picked))


def confirm(daemon: Daemon, draft_id: str, node_ids: list[str]) -> Draft:
    """The person accepts Athena's proposed nodes; coverage is recomputed."""
    draft = daemon.drafts.get(draft_id)
    _shaping(draft)
    _busy(daemon, draft)
    try:
        sketch, _ = sketches.confirm(draft["sketch"], node_ids)
    except SketchError as e:
        raise ApiError("bad_request", str(e)) from e
    return daemon.drafts.put(cast("Draft", {**draft, "sketch": sketch}))


def drop(daemon: Daemon, draft_id: str, node_ids: list[str]) -> Draft:
    """The person rubs out Athena's unconfirmed guesses (and their links); coverage is recomputed."""
    draft = daemon.drafts.get(draft_id)
    _shaping(draft)
    _busy(daemon, draft)
    try:
        sketch, _ = sketches.drop(draft["sketch"], node_ids)
    except SketchError as e:
        raise ApiError("bad_request", str(e)) from e
    gone = [n["label"] for n in draft["sketch"]["nodes"] if n["id"] in node_ids]
    rubbed = list(draft.get("rubbed", []))
    rubbed += [g for g in gone if all(_norm(g) != _norm(r) for r in rubbed)]
    return daemon.drafts.put(cast("Draft", {**draft, "sketch": sketch, "rubbed": rubbed[-RUBBED_MAX:]}))


def abandon(daemon: Daemon, draft_id: str) -> None:
    """Deletes the draft's row and folder; its Project stays."""
    _busy(daemon, daemon.drafts.get(draft_id))
    daemon.drafts.delete(draft_id)
