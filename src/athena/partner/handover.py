"""`hand_over`: a task goes from the talk to a project. The person signs it, and it runs there as an
ordinary turn, on that project's engine and under its rules; core hears in Athena's words how it ended.

**What the project gets** is the task alone, under the person's name and marked as her wording (ADR 0028).
What the turn that wrote it had read from outside goes with it (ADR 0064): the card names it, and the
project's turn counts as having read it from its start.

**How its end is heard.** The project's turn is driven off the request (ADR NEXT-f) and nobody reads it. The
stream it runs through (`_to_its_end`) tells core as it closes, however it closes: done, stopped, failed, or
its thread ended by a crash. Each handed task has a row of `settings` from before its turn runs, marked in
the same transaction as the telling, so it is told once; a turn the app itself closed on is told at the next
start (`recover`), which takes the rows away. Until then the row also proves which card began which turn
(`signed`)."""

from __future__ import annotations

import contextvars
import json
import logging
import threading
from collections.abc import Generator, Iterator
from typing import TYPE_CHECKING, Any, cast

from athena import engine as engine_mod
from athena import taint
from athena.browser.actions import Dispatched
from athena.codes import Said, said
from athena.contracts import HAND_TASK_MAX, Card, HandedPart, tool_event
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.partner import looks, sight
from athena.receipts import cut

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.memory import Source

log = logging.getLogger(__name__)

NAMES: frozenset[str] = frozenset({"hand_over"})
#: How much of a task its card's title shows; the card holds it whole. As a fact's card (`turn.ASKED_SHOWN`).
TASK_SHOWN = 200
#: A row of `settings` per task handed over since the app started, `<prefix><the reply's turn id>`.
_HANDED = "partner_handed:"
#: Two tasks signed at once for one project: the second finds the first one's turn running.
_STARTING = threading.Lock()

TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "hand_over",
        "description": "Hand a task to one of the person's projects, once the two of you agreed on it. It "
        "files a card; when they sign it you work on it there, with that project's memory, tools and limits, "
        "and you are told here when it ended. The project is given only the task, so write it whole: what to "
        "do, what for, and when it is done. Not for a project closed to you.",
        "parameters": {
            "type": "object",
            "properties": {
                "project": {"type": "string", "description": "The project's name"},
                "task": {
                    "type": "string",
                    "description": f"The task, as they would ask it, at most {HAND_TASK_MAX} characters",
                },
            },
            "required": ["project", "task"],
        },
    },
}


def offered(daemon: Daemon) -> list[dict[str, Any]]:
    """Offered once there is an open project to hand something to."""
    return [TOOL] if sight.any_open(daemon) else []


def act(daemon: Daemon, args: dict[str, Any], source: Source) -> Dispatched:
    found = sight.named(daemon, args.get("project"))
    if isinstance(found, str):
        return Dispatched(f"{found} Nothing was handed over.", refused=True)
    if sight.closed(daemon, found["id"]) is not None:
        return Dispatched(f"{looks.shut(found)} Nothing was handed over.", refused=True)
    given = args.get("task")
    task = given.strip() if isinstance(given, str) else ""
    if not 1 <= len(task) <= HAND_TASK_MAX:
        return Dispatched(
            f"Write the task in 1 to {HAND_TASK_MAX} characters. Nothing was filed.", refused=True
        )
    card_args = {"space_id": found["id"], "name": found["name"], "task": task}
    if (read := taint.read_by(source)) is not None:
        card_args["read"] = read
    label = said("partner.hand.card", name=found["name"], task=cut(task, TASK_SHOWN))
    card = daemon.gate.file("", "hand_over", card_args, label)
    return Dispatched(
        "Filed for the person to sign. Nothing has started there yet.",
        [tool_event("hand_over", label.text), {"type": "card", "card": card}],
        card,
    )


def _name(daemon: Daemon, space_id: str, was: str = "") -> str:
    """The project's name now; `was`, the name it had, when it is gone."""
    rows = daemon.store.query("SELECT name FROM spaces WHERE id = ?", (space_id,))
    return str(rows[0]["name"]) if rows else was


def sign(daemon: Daemon, card: Card) -> str:
    """The signed card: starts the turn in the project and answers at once. Raising returns the card to
    waiting (the project is closed, closed to her, busy, or has no engine)."""
    space_id, task = str(card["args"].get("space_id", "")), str(card["args"].get("task", ""))
    name = _name(daemon, space_id, str(card["args"].get("name", "")))
    with _STARTING:
        if sight.closed(daemon, space_id) is not None:  # since it was filed, or the project is gone
            raise ApiError("bad_request", said("partner.hand.closed", name=name))
        busy = ApiError("space_busy", said("partner.hand.busy", name=name))
        if daemon.busy.live(space_id):
            raise busy
        engine = _engine(daemon, space_id)
        try:  # in a context of its own: the project's turn is no part of the run of this card
            contextvars.Context().run(_start, daemon, engine, space_id, task, card)
        except ApiError as e:
            raise (busy if e.error == "space_busy" else e) from e
    return said("partner.hand.started", name=name).text


def _engine(daemon: Daemon, space_id: str) -> Engine:
    """The project's own engine, as its chat runs on."""
    from athena import routes_turn  # imported here: it reaches this package through the turn

    try:
        return engine_mod.for_daemon(
            daemon, KeyStore(daemon.data_dir), space_id=space_id, transport=routes_turn.TRANSPORT
        )
    except EngineError as e:
        raise ApiError("engine_unavailable", e.reason) from e


def _start(daemon: Daemon, engine: Engine, space_id: str, task: str, card: Card) -> None:
    """Begins the project's turn and lets it run to its end on its own thread, with nobody reading."""
    from athena.turn import run_turn  # imported here: the turn reaches this package

    last = daemon.store.query("SELECT COALESCE(MAX(rowid), 0) AS n FROM turns")[0]["n"]
    read = card["args"].get("read")
    turn = run_turn(daemon, engine, task, space_id, picked=True, read=read)
    events = cast("Generator[dict[str, Any]]", turn)
    first = next(events)  # takes the project's turn slot, or raises that it cannot
    turn_id = str(first["turn_id"])
    try:
        row = {"space_id": space_id, "card_id": card["id"], "after": last, "told": False}
        daemon.settings.set(_HANDED + turn_id, json.dumps(row))
        driven = daemon.turns.drive(first, _to_its_end(daemon, events, turn_id))
    except BaseException:  # it never ran: nothing was stored in the project, and nothing is to be told
        events.close()
        daemon.store.run("DELETE FROM settings WHERE key = ?", (_HANDED + turn_id,))
        raise
    driven.left.set()


def _to_its_end(daemon: Daemon, events: Iterator[dict[str, Any]], turn_id: str) -> Generator[dict[str, Any]]:
    """The project's turn as it is driven; core is told once it is over, whatever ended it."""
    try:
        yield from events
    finally:
        _tell(daemon, turn_id)


def _tell(daemon: Daemon, turn_id: str) -> None:
    """Core gets one turn of hers, in the daemon's words, for the handed task whose turn is over. A failure is
    logged and the next start tells it. Nothing is said of a project erased meanwhile, nor for a card that
    went back to the person: its turn never began."""
    try:
        with daemon.store.tx():
            handed = json.loads(daemon.settings.get(_HANDED + turn_id) or '{"told": true}')
            if handed["told"]:
                return
            daemon.settings.set(_HANDED + turn_id, json.dumps({**handed, "told": True}))
            space_id = str(handed["space_id"])
            name = _name(daemon, space_id)
            if not name or daemon.gate.get(handed["card_id"])["state"] != "approved":
                return
            words, ok = _came_of(daemon, space_id, turn_id, name)
            part: HandedPart = {
                "kind": "handed",
                "line": words.text,
                "line_code": words.code,
                "space_id": space_id,
                "ok": ok,
            }
            told = daemon.conversation.append("", "athena", words.text, parts=[part])
        daemon.events.publish({"type": "partner", "space_id": "", "turn_id": told["id"]})
    except Exception as e:
        log.warning("how a handed task ended was not told (%s)", type(e).__name__)


def _came_of(daemon: Daemon, space_id: str, turn_id: str, name: str) -> tuple[Said, bool]:
    """How the project's turn ended, from its kept reply; never a word of it, nor of its error."""
    reply = daemon.conversation.get(space_id, turn_id)
    if reply is None or "stopped" in reply:
        return said("partner.hand.stopped", name=name), False
    filed = {p["card_id"] for p in reply.get("parts", []) if p["kind"] == "card"}
    if n := sum(1 for c in daemon.gate.list("waiting") if c["id"] in filed):
        return said("partner.hand.waits", name=name, n=n), True
    return said("partner.hand.done", name=name), True


def recover(daemon: Daemon) -> int:
    """Tells core of each handed task whose turn the app closed on, and takes the told rows away; how many
    there were. Only for the daemon's start: after the gate settled its cards, which `signed` answers from
    these rows, and after `close_unanswered` closed the cut-off replies."""
    rows = daemon.store.query("SELECT key FROM settings WHERE key LIKE ?", (_HANDED + "%",))
    for row in rows:
        _tell(daemon, str(row["key"]).removeprefix(_HANDED))
        daemon.store.run(
            "DELETE FROM settings WHERE key = ? AND json_extract(value, '$.told')", (row["key"],)
        )
    return len(rows)


def signed(daemon: Daemon, card: Card) -> str | None:
    """What came of a card the app closed in the middle of; None when its turn never began (ADR 0056): this
    card was about to begin one, and the project holds a question of these words, marked as her wording, that
    was not there before. No time is compared, so the same task handed over twice is never taken for one."""
    space_id, task = str(card["args"].get("space_id", "")), str(card["args"].get("task", ""))
    rows = daemon.store.query("SELECT value FROM settings WHERE key LIKE ?", (_HANDED + "%",))
    handed = next((h for r in rows if (h := json.loads(r["value"]))["card_id"] == card["id"]), None)
    if handed is None:
        return None
    began = daemon.store.query(
        "SELECT 1 FROM turns WHERE space_id = ? AND rowid > ? AND role = 'person' AND picked = 1"
        " AND text = ?",
        (space_id, handed["after"], task),
    )
    if not began:
        return None
    return said("partner.hand.started", name=_name(daemon, space_id, str(card["args"].get("name", "")))).text
