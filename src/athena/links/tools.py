"""What each tool of a connected app does. The door (`links.door`) has already checked the token, that the
card is signed and that the tool is one the person ticked; here each call checks which projects the link
reaches, and answers names, labels, states and ids only; the project tools (`links.projects`) also what a
project is set up with.

A project the link does not reach, one that is closed and one that never was answer the same words, so a
refusal tells nothing. What waits is described by the kind of thing it is (`rulebook.SIGNED`), never by the
card's own label: a label can quote a fact, a command or a message.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit

from athena import mcp_views
from athena.contracts import Card, LinkTool, SpaceSummary
from athena.engine import EngineError
from athena.engine.cli import CallLimits, call_limits
from athena.errors import ApiError
from athena.links import fronts, herself, offer, projects
from athena.links.asked import Asked
from athena.links.store import Held, plain
from athena.peer import check
from athena.peer import plain as plain_words
from athena.peer.connect import NOT_COMPUTERS
from athena.rulebook import SIGNED

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.engine import Engine
    from athena.peer.listener import PeerHost
    from athena.routines.host import Host

NO_PROJECT = "There is no such project for this app. projects_list names the ones it can reach"
NO_ROUTINE = "There is no such routine for this app. routines_list names the ones it can reach"
#: How long a message to another computer is waited for: under the 600 s its settings give a Codex call.
DEVICE_ANSWER_S = 540.0
REVOKED = "The person disconnected this app from Athena, so nothing was answered"


@dataclass(frozen=True)
class Desk:
    """What the tools work with: the daemon, the engine of a project, and the host that runs routines."""

    daemon: Daemon
    engine_for: Callable[[str], Engine]
    host: Host


def call(desk: Desk, link: Held, name: LinkTool, args: dict[str, Any]) -> dict[str, Any]:
    """One admitted call. Raises ApiError in plain words when it is refused."""
    given = _checked(name, args)
    return _DO[name](desk, link, given)


def _checked(name: LinkTool, args: dict[str, Any]) -> dict[str, Any]:
    """The arguments the tool lists, each as its schema says, and nothing else. A text has something in it;
    one that may be left out counts as left out when there is nothing in it."""
    return _object(name, args, offer.TOOLS[name]["inputSchema"])


def _object(name: str, given: dict[str, Any], schema: dict[str, Any]) -> dict[str, Any]:
    fields = schema["properties"]
    if set(given) - set(fields):
        raise ApiError("bad_request", f"{name} takes only {', '.join(fields) or 'no arguments'}")
    out: dict[str, Any] = {}
    for key, spec in fields.items():
        value = given.get(key)
        if key not in schema["required"] and (
            value is None or (isinstance(value, str) and not value.strip())
        ):
            continue
        out[key] = _value(key, value, spec)
    return out


def _value(key: str, value: Any, spec: dict[str, Any]) -> Any:
    kind = spec["type"]
    if kind == "boolean":
        if not isinstance(value, bool):
            raise ApiError("bad_request", f"Send {key} as true or false")
        return value
    if kind == "number":
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise ApiError("bad_request", f"Send {key} as a number")
        return value
    if kind == "array":
        if not isinstance(value, list) or len(value) > spec["maxItems"]:
            raise ApiError("bad_request", f"Send {key} as a list of at most {spec['maxItems']}")
        return [_value(f"each of {key}", one, spec["items"]) for one in value]
    if kind == "object":
        if not isinstance(value, dict):
            raise ApiError("bad_request", f"Send {key} as an object")
        return _object(key, value, spec)
    if not isinstance(value, str) or not value.strip():
        raise ApiError("bad_request", f"Send {key} as text")
    if len(value) > spec["maxLength"]:
        raise ApiError("bad_request", f"{key} is over {spec['maxLength']} characters")
    if "enum" in spec and value.strip() not in spec["enum"]:
        raise ApiError("bad_request", f"{key} is one of {', '.join(spec['enum'])}")
    return value.strip()


# --- which projects ---------------------------------------------------------------------------------


def _reached(daemon: Daemon, link: Held) -> list[SpaceSummary]:
    """The projects this link reaches that are not closed."""
    return [
        s for s in daemon.spaces.list() if link.reaches(s["id"]) and daemon.spaces.phase(s["id"]) != "closed"
    ]


def _reach(daemon: Daemon, link: Held, space_id: str) -> str:
    if (
        not link.reaches(space_id)
        or not daemon.spaces.exists(space_id)
        or daemon.spaces.phase(space_id) == "closed"
    ):
        raise ApiError("unknown_ref", NO_PROJECT)
    return space_id


def _lines(items: list[str], none: str) -> str:
    return "\n".join(f"- {i}" for i in items) or none


# --- the reads --------------------------------------------------------------------------------------


def _projects_list(desk: Desk, link: Held, _args: dict[str, Any]) -> dict[str, Any]:
    daemon = desk.daemon
    found = [
        {"id": s["id"], "name": s["name"], "state": daemon.spaces.phase(s["id"])}
        for s in _reached(daemon, link)
    ]
    text = _lines(
        [f"{p['name']} ({p['id']}), {p['state']}" for p in found], "This app reaches no open project."
    )
    return offer.said(text, {"projects": found})


def _kind(card: Card) -> str:
    known = SIGNED.get(card["action"])  # an older version filed kinds this one does not know
    return known[0] if known else "Something she asked for"


def _cards_waiting(desk: Desk, link: Held, _args: dict[str, Any]) -> dict[str, Any]:
    daemon = desk.daemon
    names = {s["id"]: s["name"] for s in _reached(daemon, link)}
    found: list[dict[str, Any]] = []
    for card in daemon.gate.list("waiting"):
        own = card["space_id"] == "" and daemon.links.caused(link.id, card["id"])
        if card["space_id"] in names or own:
            item = {"id": card["id"], "what": _kind(card), "filed": card["created"]}
            if not own:
                item["project_id"] = card["space_id"]
            found.append(item)
    text = _lines(
        [
            f"{c['what']} ({c['id']})" + (f", in {names[c['project_id']]}" if "project_id" in c else "")
            for c in found
        ],
        "Nothing waits for a signature.",
    )
    return offer.said(text, {"cards": found})


def _routines_list(desk: Desk, link: Held, _args: dict[str, Any]) -> dict[str, Any]:
    daemon = desk.daemon
    found: list[dict[str, Any]] = []
    lines: list[str] = []
    for space in _reached(daemon, link):
        for r in daemon.routines.of_space(space["id"]):
            item: dict[str, Any] = {
                "id": r["id"],
                "name": r["name"],
                "project_id": space["id"],
                "state": r["state"],
            }
            if "last_run" in r:
                item["last_run"] = {"outcome": r["last_run"]["outcome"], "at": r["last_run"]["started"]}
            if "next_at" in r:
                item["next_at"] = r["next_at"]
            found.append(item)
            went = f", last time it {_WENT[r['last_run']['outcome']]}" if "last_run" in r else ", never run"
            lines.append(f"{r['name']} ({r['id']}), in {space['name']}, {r['state']}{went}")
    return offer.said(_lines(lines, "There are no routines."), {"routines": found})


#: How a run ended, as a sentence goes on.
_WENT = {"ran": "ran", "partial": "ran in part", "failed": "failed", "skipped": "was skipped"}


def _show_report(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    space_id = _reach(desk.daemon, link, args["space_id"])
    if not mcp_views.keeps_report(desk.daemon, space_id):
        raise ApiError("bad_request", "This project keeps no report")
    shown = mcp_views.call(desk.daemon, space_id, "show_report")
    text = shown["content"][0]["text"]  # every row and figure; the data holds the first few of each part
    return offer.said(text, shown.get("structuredContent"), error=shown["isError"])


def _card_status(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    card_id = args["card_id"]
    state = "unknown"
    if desk.daemon.links.caused(link.id, card_id):
        state = desk.daemon.gate.get(card_id)["state"]
    said = {
        "unknown": "This app caused no card with that id.",
        "waiting": "It still waits for the person's signature.",
        "approved": "The person signed it.",
        "declined": "The person declined it.",
        "superseded": "It was set aside, so nothing was done.",
    }
    return offer.said(said[state], {"card_id": card_id, "state": state})


# --- what does something ----------------------------------------------------------------------------


def _ask_athena(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    """A real turn on the project's engine (`turn.run_turn(by_app=...)`), answered whole."""
    from athena.turn import run_turn  # the turn reaches the links through the daemon

    daemon = desk.daemon
    space_id = _reach(daemon, link, args["space_id"])
    try:
        engine = desk.engine_for(space_id)
    except EngineError as e:
        raise ApiError("engine_unavailable", e.reason) from e
    # One question at a time, and none while she is in a chat turn: the loop guard (`busy.Busy.ask`).
    with daemon.links.asking(daemon, link, space_id) as asked, daemon.busy.ask():
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
        daemon.links.spend(link, "ask", space_id)
        words: list[str] = []
        problem = None
        with asked.acting(), call_limits(CallLimits(cancel=asked.ended)):
            for event in run_turn(daemon, engine, args["text"], space_id, by_app=asked):
                if event["type"] == "text":
                    words.append(event["delta"])
                elif event["type"] == "error":
                    problem = event["reason"]
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
        cards = list(dict.fromkeys(asked.cards))
    answer = "".join(words).strip()
    waits = f"Waiting for the person's signature: {', '.join(cards)}." if cards else ""
    if problem is not None:
        return offer.said(
            "\n\n".join(
                p for p in (f"She stopped before she finished: {problem.rstrip('.')}.", answer, waits) if p
            ),
            {"cards": cards, "finished": False},
            error=True,
        )
    return offer.said("\n\n".join(p for p in (answer, waits) if p), {"cards": cards, "finished": True})


def _routine_run(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    """The person's Run now, asked by an app: refused with no skip recorded when it could not start."""
    daemon = desk.daemon
    try:
        routine = daemon.routines.get(args["routine_id"])
        space_id = _reach(daemon, link, routine["space_id"])
    except ApiError as e:
        raise ApiError("unknown_ref", NO_ROUTINE) from e
    if routine["state"] == "paused":
        raise ApiError(
            "bad_request", "That routine is paused, so it was not run. Only the person turns it on"
        )
    if daemon.routines.running(routine["id"]):
        raise ApiError("space_busy", "That routine is running already")
    if daemon.busy.live(space_id):
        raise ApiError("space_busy", "Athena is answering someone in that project now; try again in a minute")
    with daemon.links.asking(daemon, link, space_id) as asked:
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
        daemon.links.spend(link, "run", space_id)
        run = desk.host.run_now(routine["id"])
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
    outcome = run["outcome"]
    return offer.said(
        f"{routine['name']} {_WENT[outcome]}. Cards it filed for the person to sign: {run['cards']}.",
        {
            "routine_id": routine["id"],
            "outcome": outcome,
            "at": run["started"],
            "kept": run["kept"],
            "cards": run["cards"],
        },
        error=outcome in ("failed", "skipped"),
    )


def _project_propose(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    """A `project_start` card in core. Its label shows everything the signature makes."""
    daemon = desk.daemon
    name, purpose = plain(args["name"]), plain(args["purpose"])
    if not name or not purpose:
        raise ApiError("bad_request", "Say what to call the project and what it is for")
    if daemon.spaces.full() is not None:
        raise ApiError("bad_request", "The person has as many projects as Athena keeps, so none can be added")
    asked = Asked(daemon.links, daemon.receipts, link.id, link.label, "")
    with asked.acting():
        card = daemon.gate.file(
            "",
            "project_start",
            {"link_id": link.id, "name": name, "purpose": purpose},
            f'Start the project "{name}", with the brief "{purpose}" and nothing connected to it',
        )
    return offer.said(
        f"Asked. The project exists only once the person signs it in Athena's window (card {card['id']}).",
        {"card_id": card["id"], "state": "waiting"},
    )


# --- the person's other computers (ADR 0202) -----------------------------------------------------
#
# An app may see them, ask to connect one, and use a connection that stands. Nothing here approves one, and
# nothing here reaches what does.


def _peers(daemon: Daemon) -> PeerHost:
    if daemon.peers is None:
        raise ApiError("bad_request", "Athena does not reach other computers from here")
    return daemon.peers


def _computers(host: PeerHost) -> list[dict[str, Any]]:
    """The connected computers, as ``GET /devices`` names them, with where each is reached."""
    return [
        {
            "peer_id": row.peer_id,
            "name": row.name,
            "kind": row.kind,
            "address": urlsplit(host.keys.url(row.peer_id) or "").hostname,
            "presence": host.presence.view(row.peer_id)["presence"],
        }
        for row in host.registry.rows()
        if row.kind == "pc"
    ]


def _around(host: PeerHost) -> list[dict[str, Any]]:
    """The computers of the person's own account on their private network, and nobody else's."""
    return [
        {"name": plain_words.shown(p.name), "address": p.ip, "online": p.online}
        for p in host.connecting.computers()
        if p.ip and p.os.lower() not in NOT_COMPUTERS
    ]


def _computer(host: PeerHost, said: str) -> tuple[str, str]:
    """The id and the name of the connected computer an app names."""
    try:
        found = plain_words.computer_of(said, _computers(host))
    except plain_words.Unclear as e:
        raise ApiError("unknown_ref", str(e)) from e
    return found["peer_id"], plain_words.shown(found["name"])


def _devices_list(desk: Desk, link: Held, _args: dict[str, Any]) -> dict[str, Any]:
    host = _peers(desk.daemon)
    paired = _computers(host)
    seen = {
        "online": "answers now",
        "asleep": "is on, with Athena closed",
        "unreachable": "does not answer",
        None: "not seen yet",
    }
    known = {c["address"] for c in paired}
    around = [c for c in _around(host) if c["address"] not in known]
    connected = [
        {
            "id": c["peer_id"],
            "name": plain_words.shown(c["name"]),
            "state": seen[c["presence"]],
        }
        for c in paired
    ]
    text = _lines(
        [
            *(f"{c['name']} ({c['id']}), connected, {c['state']}" for c in connected),
            *(f"{c['name']}, not connected, {'on' if c['online'] else 'off'}" for c in around),
        ],
        "There is no other computer of the person's here or on their private network.",
    )
    return offer.said(text, {"connected": connected, "not_connected": around})


def _connecting(connect: Mapping[str, Any]) -> dict[str, Any]:
    keys = ("state", "expires_at", "older")
    data = {
        "computer": plain_words.shown(connect.get("name")),
        **{k: connect[k] for k in keys if k in connect},
    }
    if "peer_id" in connect:
        data["id"] = connect["peer_id"]
    return offer.said(plain_words.standing(connect), data)


def _device_connect(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    host = _peers(desk.daemon)
    address = None
    if "computer" in args:
        around = _around(host)
        try:
            address = plain_words.address_of(args["computer"], around)
        except plain_words.Unclear as e:
            raise ApiError("unknown_ref", str(e)) from e
    status, answer = host.connecting.start(address)
    if status == 200:
        return _connecting(answer["connect"])
    if answer.get("error") == "choose_computer":
        found = ", ".join(
            f"{plain_words.shown(c['name'])} ({c['address']}, {'on' if c.get('online') else 'off'})"
            for c in answer.get("choices", [])
        )
        raise ApiError("bad_request", f"Ask the person which computer they mean: {found}")
    raise ApiError("bad_request", str(answer.get("reason") or "That computer could not be asked"))


def _device_connect_status(desk: Desk, link: Held, _args: dict[str, Any]) -> dict[str, Any]:
    connect = _peers(desk.daemon).connecting.view()
    if connect is None:
        return offer.said("This computer is not asking for a connection.", {"state": "none"})
    return _connecting(connect)


def _device_message(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    """A question to the other Athena, which she takes as this app's, never as the person's (ADR 0068): it
    goes with the link's name, and one too old to keep it so gets none. It is a turn outside any project, so
    a link signed for certain projects is refused: that is more than was signed."""
    daemon = desk.daemon
    host = _peers(daemon)
    if link.space_ids is not None:
        raise ApiError(
            "bad_request",
            "The person connected this app for certain projects, and Athena on another computer answers from "
            "outside them. Only an app connected for every project can send her a message",
        )
    peer_id, name = _computer(host, args["computer"])
    if "wire" not in host.presence.said(peer_id):
        raise ApiError(
            "bad_request",
            f"Athena on {name} is too old to take a message from an app, or has not answered yet. "
            "Nothing was sent. The person can update Athena there",
        )
    # held like a question to her here, so that no message can come round to an app through her
    with daemon.links.asking(daemon, link, "") as asked, daemon.busy.ask():
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
        daemon.links.spend(link, "ask", "")
        told = check.ask_there(
            host, peer_id, args["text"], DEVICE_ANSWER_S, asked.ended.is_set, app=link.label
        )
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
    waits = f"{len(told.cards)} thing(s) wait for the person's signature on {name}." if told.cards else ""
    label = f"(Simulated: Athena on {name} has no model to think with yet.)" if told.simulated else ""
    stopped = f"{name} gave no whole answer: {told.reason}" if told.error else ""
    return offer.said(
        "\n\n".join(p for p in (stopped, label, told.text, waits) if p) or "She answered without a word.",
        {"computer": name, "finished": not told.error, "simulated": told.simulated},
        error=bool(told.error),
    )


def _device_check(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    daemon = desk.daemon
    host = _peers(daemon)
    peer_id, name = _computer(host, args["computer"])
    with daemon.links.asking(daemon, link, "") as asked:
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
        daemon.links.spend(link, "ask", "")  # one of its lines is a small question to the other Athena
        status, answer = check.run(host, daemon, peer_id)
        if asked.ended.is_set():
            raise ApiError("unauthorized", REVOKED)
    if status != 200:
        raise ApiError("bad_request", str(answer["reason"]))
    lines = answer["lines"]
    return offer.said(
        _lines([plain_words.check_line(line, name) for line in lines], ""),
        {"computer": name, "lines": [dict(line) for line in lines]},
    )


# --- whole projects (ADR 0231) -----------------------------------------------------------------


def _project_show(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return projects.show(desk.daemon, _reach(desk.daemon, link, args["space_id"]))


def _project_add(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return projects.add(desk.daemon, link, args)


def _project_configure(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return projects.configure(desk.daemon, link, _reach(desk.daemon, link, args["space_id"]), args)


def _project_plan(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return projects.plan(desk.daemon, link, _reach(desk.daemon, link, args["space_id"]), args)


def _project_share(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    space_id = _reach(desk.daemon, link, args["space_id"])
    peer_id, name = _computer(_peers(desk.daemon), args["computer"])
    return projects.share(desk.daemon, link, space_id, peer_id, name)


def _project_offers(desk: Desk, link: Held, _args: dict[str, Any]) -> dict[str, Any]:
    return projects.offers(desk.daemon, link)


def _project_take(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return projects.take(desk.daemon, link, args)


def _work_settings(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return projects.work(desk.daemon, link, args)


# --- the page of its own a project has (ADR 0240) ----------------------------------------------


def _project_page(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    space_id = _reach(desk.daemon, link, args["space_id"])
    return fronts.show(desk.daemon, space_id, whole=args.get("with_page", False))


def _project_page_put(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    space_id = _reach(desk.daemon, link, args["space_id"])
    return fronts.put(desk.daemon, link, space_id, args["html"], args["files"])


def _project_page_back(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return fronts.back(desk.daemon, link, _reach(desk.daemon, link, args["space_id"]), args.get("n"))


# --- Athena herself (ADR 0242) ------------------------------------------------------------------


def _setup_show(desk: Desk, _link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return herself.show(desk.daemon, args.get("models_of"))


def _setup_change(desk: Desk, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    return herself.change(desk.daemon, link, args)


_DO: dict[LinkTool, Callable[[Desk, Held, dict[str, Any]], dict[str, Any]]] = {
    "projects_list": _projects_list,
    "cards_waiting": _cards_waiting,
    "routines_list": _routines_list,
    "show_report": _show_report,
    "ask_athena": _ask_athena,
    "routine_run": _routine_run,
    "project_propose": _project_propose,
    "card_status": _card_status,
    "devices_list": _devices_list,
    "device_connect": _device_connect,
    "device_connect_status": _device_connect_status,
    "device_message": _device_message,
    "device_check": _device_check,
    "project_show": _project_show,
    "project_add": _project_add,
    "project_configure": _project_configure,
    "project_plan": _project_plan,
    "project_share": _project_share,
    "project_offers": _project_offers,
    "project_take": _project_take,
    "work_settings": _work_settings,
    "project_page": _project_page,
    "project_page_put": _project_page_put,
    "project_page_back": _project_page_back,
    "setup_show": _setup_show,
    "setup_change": _setup_change,
}
