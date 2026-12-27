"""What the talk outside any project is about: kept on both turns of an exchange, corrected by the person,
and the reason an exchange may be recalled inside a project."""

from __future__ import annotations

from datetime import timedelta
from itertools import groupby
from typing import TYPE_CHECKING, Any, get_args

from athena import clock
from athena.codes import said
from athena.contracts import Focus, FocusKind, Turn
from athena.errors import ApiError
from athena.partner import day, sight
from athena.report import compute
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.conversation import Moment

#: The conversation outside any project.
CORE = ""
#: How many parts of the day her instructions list, the newest; a longer day says that it was longer.
PARTS_MAX = 12
EARLIER = "## Earlier today\nWhat you two talked about before the messages below; the words are not here."


def current(daemon: Daemon) -> Focus | None:
    """The last exchange's, while `partner_focus_minutes` have not passed since; None when unsure. A reply
    that says nothing of it, a stopped one too, leaves it open: never what the talk was about before. A
    project closed to her since is no longer what the talk is about."""
    reply = daemon.conversation.last_reply(CORE)
    if reply is None or (focus := reply.get("focus")) is None:
        return None
    lasts = timedelta(minutes=Params(daemon.settings).number("partner_focus_minutes"))
    if reply["created"] < clock.iso(clock.now() - lasts):
        return None
    if "space_id" in focus and sight.closed(daemon, focus["space_id"]) is not None:
        return None
    return focus


def stamp(daemon: Daemon, asked_id: str, reply_id: str, focus: Focus | None) -> str | None:
    """Keeps `focus` on both turns. Answers the project the exchange is remembered for, or None. A project
    erased while she spoke is on neither turn."""
    space_id = focus.get("space_id") if focus is not None else None
    with daemon.store.tx():
        if space_id is not None and not daemon.spaces.exists(space_id):
            focus = space_id = None
        daemon.conversation.set_focus((asked_id, reply_id), focus)
    if space_id is None or sight.closed(daemon, space_id) is not None:
        return None
    return space_id if daemon.memory.scope(space_id).core_facts else None


def _asked(body: dict[str, Any]) -> tuple[str, Focus]:
    """A FocusBody, checked."""
    turn_id, focus = body.get("turn_id"), body.get("focus")
    if not isinstance(turn_id, str) or not turn_id:
        raise ApiError("bad_request", "turn_id names one of the exchange's two messages")
    if not isinstance(focus, dict) or focus.get("kind") not in get_args(FocusKind):
        raise ApiError("bad_request", f"focus.kind is one of {', '.join(get_args(FocusKind))}")
    kind: FocusKind = focus["kind"]
    if kind != "project":
        if "space_id" in focus:
            raise ApiError("bad_request", "focus.space_id goes with the kind project only")
        return turn_id, {"kind": kind}
    space_id = focus.get("space_id")
    if not isinstance(space_id, str) or not space_id:
        raise ApiError("bad_request", "focus.space_id names the project")
    return turn_id, {"kind": kind, "space_id": space_id}


def correct(daemon: Daemon, body: dict[str, Any]) -> Turn:
    """The person says what an exchange was about (FocusBody): both turns and its memory move."""
    turn_id, focus = _asked(body)
    about = focus.get("space_id")
    with daemon.store.tx():
        found = daemon.conversation.exchange(CORE, turn_id)
        if found is None or found.reply is None:
            if daemon.conversation.answering(CORE, turn_id):
                raise ApiError("space_busy", said("partner.focus.running"))
            raise ApiError("unknown_ref", "no such exchange in this conversation")
        if about is not None and sight.closed(daemon, about) is not None:
            raise ApiError("unknown_ref", said("partner.focus.closed"))
        asked_id, reply_id = found.asked["id"], found.reply["id"]
        daemon.conversation.set_focus((asked_id, reply_id), focus)
        changed = daemon.memory.set_about(asked_id, about)
        reply = daemon.conversation.get(CORE, reply_id)
    assert reply is not None  # it was read in this transaction
    for space_id in sorted(changed):
        daemon.events.publish({"type": "memory_changed", "space_id": space_id})
    return reply


def _named(daemon: Daemon, focus: Focus | None) -> str:
    if focus is None:
        return "not marked"
    if focus["kind"] == "project":
        try:
            return f"about {daemon.spaces.get(focus['space_id'])['name']}"
        except ApiError:  # a talk outlives no project; were one gone all the same, her talk goes on
            return "about a project that is gone"
    return {"free": "just talking", "projects": "about all projects"}.get(focus["kind"], "something new")


def earlier_today(daemon: Daemon) -> str:
    """The parts of today's talk her history no longer holds, by what they were about; "" for none. Times,
    names and counts only, never a word that was said."""
    from athena.turn import _history  # imported here: the turn imports this package

    def local(moment: Moment) -> str:
        at = clock.parse_iso(moment.created)
        assert at is not None  # stamped by the conversation
        return at.astimezone(compute.ZONE).strftime("%H:%M")

    midnight = day.now().replace(hour=0, minute=0, second=0, microsecond=0)
    today = daemon.conversation.moments(CORE, clock.iso(midnight))
    held = {t["id"] for t in _history(daemon, CORE, None, True)}
    parts: list[str] = []
    for _, group in groupby((m for m in today if m.id not in held), key=lambda m: m.focus):
        part = list(group)
        count = f"{len(part)} message{'s' if len(part) > 1 else ''}"
        first, last = local(part[0]), local(part[-1])
        when = first if first == last else f"{first} to {last}"
        parts.append(f"- {when}, {_named(daemon, part[0].focus)}, {count}")
    if not parts:
        return ""
    more = len(parts) - PARTS_MAX
    lines = [f"- {more} earlier parts of the day", *parts[more:]] if more > 0 else parts
    return "\n".join([EARLIER, *lines])
