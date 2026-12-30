"""Rules shown before they bite: every rule that holds in a project, generated, each with what it covers,
the rule in plain words, why it holds and where it comes from (`GET /spaces/{id}/rules`).

`gather` reads the daemon's state into `Held`, a snapshot; `build` is pure and turns it into rules.
Nothing is invented: each rule is read from its source's own state, so a source with nothing set adds
nothing (no spend limit set, local-only off, an active phase). The sources, in the order listed:

- `phase`: a delivered or a closed project (projects.md);
- `catalog`: every action of the closed catalogue that waits for a signature (`CATALOG`, gated), and
  keeping a record where the project keeps a kind that waits for one;
- `twin`: the project's twin: whether it is live, each channel's level and signed limit (ADR 0036),
  its never lines, and its rules on who and what (ADR 0047);
- `agent`: each outside agent connected or waiting, its time and the limits signed for its calls
  without asking (`agents/ceiling.py`);
- `spend`: the project's spending limits (ADR 0043);
- `local_only`: engines on this computer only (ADR 0034);
- `core_recall`: what of core's memory reaches the project (ADR 0038).
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

from athena.app import Daemon
from athena.contracts import (
    CATALOG,
    ActionName,
    AgentLease,
    RecordKind,
    RuleSource,
    SpacePhase,
    SpaceRule,
    SpendCaps,
    TwinChannel,
    TwinRule,
    TwinState,
)
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.records.actions import ROUTINE_FINDS
from athena.records.kinds import FINDS
from athena.spend import money
from athena.twins import view

#: What each action that waits for a signature covers, and why it waits, in plain words. Every gated
#: action of the catalogue has its line (a test holds them together).
SIGNED: dict[ActionName, tuple[str, str]] = {
    "propose_brief": ("Changing the project's brief", "The brief steers every turn here"),
    "add_app": ("Adding an app to the project", "An app is a new place she reads and acts in"),
    "twin_add": ("Adding a twin to the project", "It will write to people in your name"),
    "forget": ("Forgetting something she was told", "What she forgets is yours to decide"),
    "run_merge": ("Putting a finished piece into your project", "Your project changes only when you sign"),
    "twin_send": (
        "A twin's message (Gmail, Outlook, Slack) its channel does not let go alone",
        "A message in your name that its rules hold is yours to send",
    ),
    "twin_note": (
        "A twin's Notion note its channel does not let go alone",
        "A note on your pages that its rules hold is yours to write",
    ),
    "page_click": ("Clicking on a page in her browser", "A hand on a real site can change something"),
    "page_fill": ("Filling in a field on a page", "A hand on a real site can change something"),
    "page_select": ("Choosing an option on a page", "A hand on a real site can change something"),
    "page_submit": ("Submitting a form on a page", "A hand on a real site can change something"),
    "page_upload": ("Uploading a file to a page", "A file leaves this computer"),
    "page_download": ("Downloading a file from a page", "A file comes onto this computer"),
    "wheel_handoff": ("Handing her browser to you", "Only you take the wheel"),
    "setup_act": ("A step that changes a machine while devices are set up", "Each machine is yours"),
    "twin_send_web": (
        "A twin's message on a web channel (mail, a bio link, a comment)",
        "It goes through her browser, so it is always yours to sign",
    ),
    "app_act": (
        "An app's tool that may change something",
        "Only a tool that says it only reads runs at once",
    ),
    "agent_grant": (
        "Limits for an outside agent's calls without asking",
        "An agent works unattended only within limits you signed",
    ),
    "people_admit": (
        "Letting a person into a project you share",
        "What the project holds goes to them, and nothing can take it back",
    ),
    "link_grant": (
        "Letting an app on this computer reach Athena",
        "It stays connected until you revoke it, so you choose what it may do",
    ),
    "project_start": (
        "Starting a project a connected app asked for",
        "An app can ask; only you start a project",
    ),
    "hand_over": (
        "Handing a task to a project",
        "It starts work there under your name, so you say when",
    ),
    "source_read": (
        "Letting her read a source in a project",
        "She reads nothing there that you have not agreed to",
    ),
    "site_trust": (
        "Trusting the site a schedule reads",
        "Her browser then opens and reads it without asking",
    ),
}

LEVEL_RULES = {
    "review": "You write; it only suggests.",
    "assist": "You sign every message.",
}
CHANNEL_WORDS = {"gmail": "Gmail", "notion": "Notion", "mail_web": "Web mail", "bio": "Bio link"}
CHANNEL_WORDS.update(comment="Comments", outlook="Outlook", slack="Slack", whatsapp="WhatsApp")


@dataclass(frozen=True)
class TwinHeld:
    """The project's twin as its rules read it."""

    name: str
    state: TwinState
    channels: list[TwinChannel]
    nevers: list[str]
    paused_because: str = ""


@dataclass(frozen=True)
class Held:
    """What the rules of one project are read from: a snapshot of the daemon's state."""

    space_id: str
    phase: SpacePhase = "active"
    core_recall: bool = True
    local_only: bool = False
    caps: SpendCaps = field(default_factory=lambda: SpendCaps())
    twin: TwinHeld | None = None
    agents: list[AgentLease] = field(default_factory=list)
    kinds: list[RecordKind] = field(default_factory=list)  # the records it keeps
    puts_in: str = ""  # since when finished work goes in by the person's standing word (ADR 0211)


def gather(daemon: Daemon, space_id: str) -> Held:
    """The daemon's state that the project's rules come from. ApiError("unknown_ref") for a project
    not on record; core ("") has no phase, twin, agents or spending limits."""
    if not daemon.spaces.exists(space_id):
        raise ApiError("unknown_ref", "no such project")
    local_only = daemon.settings.local_only()
    if space_id == "":
        return Held(space_id="", local_only=local_only)
    space = daemon.spaces.get(space_id)
    twin: TwinHeld | None = None
    twin_id = daemon.twins.of_space(space_id)
    if twin_id is not None:
        row = daemon.twins.row(twin_id)
        name, _ = view._name_and_purpose(daemon, twin_id, space_id)
        nodes = daemon.twins.sketch(twin_id)["nodes"]
        twin = TwinHeld(
            name=name,
            state=row["state"],
            channels=view.channels(daemon, twin_id),
            nevers=[n["label"] for n in nodes if n["slot"] == "never"],  # as its missions read them
            paused_because=str(row["paused_because"] or ""),
        )
    agents = [a for a in daemon.agents.list(daemon, space_id) if a["state"] != "ended"]
    return Held(
        space_id=space_id,
        phase=space.get("phase", "active"),
        core_recall=space.get("core_recall", True),
        local_only=local_only,
        caps=daemon.spend.caps(space_id),
        twin=twin,
        agents=agents,
        kinds=daemon.records.kinds(space_id),
        puts_in=(openwork.word(daemon, space_id) or {}).get("since", ""),
    )


def _rule(source: RuleSource, covers: str, rule: str, reason: str, ref: str = "") -> SpaceRule:
    out: SpaceRule = {"source": source, "covers": covers, "rule": rule, "reason": reason}
    if ref:
        out["ref"] = ref
    return out


def _when(iso: str) -> str:
    """An ISO time as plain words: "2026-12-22 08:00 UTC"."""
    return iso.replace("T", " ")[:16] + " UTC" if len(iso) >= 16 else iso


def _phase(held: Held) -> Iterator[SpaceRule]:
    if held.phase == "delivered":
        yield _rule(
            "phase",
            "The project",
            "Delivered: everything still reads and runs; it can grow again or be closed.",
            "You marked it delivered.",
            "delivered",
        )
    elif held.phase == "closed":
        yield _rule(
            "phase",
            "The project",
            "Closed: nothing new starts here: no turn, signed card, mission, routine run or agent.",
            "You closed it; it is kept to read until you erase it.",
            "closed",
        )


def _catalog(held: Held) -> Iterator[SpaceRule]:
    for name, kind in CATALOG.items():
        if kind == "gated":
            covers, reason = SIGNED[name]
            if name == "run_merge" and held.puts_in:
                yield _rule(
                    "catalog",
                    covers,
                    "Goes in by itself once its tests and a second reader have passed it; anything else "
                    "waits for your signature.",
                    f"You gave your standing word on {_when(held.puts_in)}.",
                    name,
                )
                continue
            yield _rule("catalog", covers, "Waits for your signature.", reason + ".", name)


#: What is kept without a signature, as the rule says it: a find from a chat, and what a routine
#: keeps besides.
FOUND: tuple[tuple[RecordKind, str], ...] = (("creator", "a creator"), ("track", "a song"))
ROUTINE_KEEPS: tuple[tuple[RecordKind, str], ...] = (("thread", "conversations"), ("stat", "readings"))


def _records(kinds: list[RecordKind]) -> Iterator[SpaceRule]:
    """Keeping a record is signed by the daemon's records door, not by the catalogue (whose class for
    `record_put` is the find's), so it has its own rule where the project keeps a kind that waits."""
    if not set(kinds) - FINDS:
        return
    at_once = [f"{word} she finds is kept at once" for kind, word in FOUND if kind in kinds]
    routine = [word for kind, word in ROUTINE_KEEPS if kind in kinds and kind in ROUTINE_FINDS]
    if routine:
        at_once.append(f"a routine also keeps {' and '.join(routine)}")
    said = ", and ".join(at_once)
    yield _rule(
        "catalog",
        "Keeping a record Athena proposes",
        f"Waits for your signature. {said[:1].upper()}{said[1:]}." if said else "Waits for your signature.",
        "A record is what the project holds as true.",
        "record_put",
    )


def _level(channel: TwinChannel, level: str) -> tuple[str, str]:
    """A level's rule and its reason, in plain words."""
    if level != "auto":
        return LEVEL_RULES[level], f"You chose {level.capitalize()} for it."
    grant = channel.get("grant")
    if grant is None:  # Auto without a signed limit reads as Review (ADR 0036); kept for a stored row
        return LEVEL_RULES["review"], "Auto has no signed limit, so it reads as Review."
    rule = (
        f"Sends alone when at least {channel['bar']}% sure with nothing on its risk list, until "
        f"{_when(grant['until'])}; {grant['left']} of {grant['sends']} messages left."
    )
    return rule, "You signed Auto for a time and a number of messages."


def _sides(rule: TwinRule) -> Iterator[tuple[str, str]]:
    if rule.get("to"):
        yield "Writes alone only to " + ", ".join(rule["to"]) + ".", "to"
    if rule.get("topics"):
        yield "Handles alone only: " + ", ".join(rule["topics"]) + ".", "topics"
    if rule.get("ask"):
        yield "Always brings to you: " + ", ".join(rule["ask"]) + ".", "ask"


def _twin(twin: TwinHeld) -> Iterator[SpaceRule]:
    if twin.state != "live":
        said = "It is still being set up" if twin.state == "setting_up" else "It is paused"
        because = twin.paused_because.rstrip(". ")
        why = f"{said}: {because[:1].lower()}{because[1:]}" if because else said
        yield _rule("twin", f"The twin {twin.name}", "Sends nothing on its own.", why + ".", "state")
    for channel in twin.channels:
        label = CHANNEL_WORDS.get(channel["kind"], channel["kind"])
        kind = channel["kind"]
        if kind in ("mail_web", "bio", "comment"):
            yield _rule(
                "twin",
                label,
                "Always waits for your signature.",
                "A web channel's message goes through her browser.",
                kind,
            )
            continue
        if kind == "whatsapp":
            yield _rule(
                "twin",
                label,
                "You send every message yourself.",
                "WhatsApp has no way in for a personal account, so nothing is sent from here.",
                kind,
            )
            continue
        split = channel.get("split")
        if split is None:
            rule, why = _level(channel, channel["autonomy"])
            yield _rule("twin", label, rule, why, kind)
        else:
            for level, words, part in (
                (split["first_message"], "first messages", "first_message"),
                (split["reply"], "replies", "reply"),
            ):
                rule, why = _level(channel, level)
                yield _rule("twin", f"{label} {words}", rule, why, f"{kind}:{part}")
        for kept in channel.get("rules", []):
            thread = kept.get("thread")
            where = f"{label}, conversation {thread}" if thread else label
            for rule, side in _sides(kept):
                ref = f"{kind}:rule:{thread or '*'}:{side}"
                yield _rule("twin", where, rule, "Your rule on who and what it handles alone.", ref)
    for line in twin.nevers:
        yield _rule(
            "twin",
            f"Every draft of {twin.name}",
            line,
            "You said it must never do this; a draft that touches it waits for you.",
            "never",
        )


def _agents(agents: list[AgentLease]) -> Iterator[SpaceRule]:
    for lease in agents:
        who = f"The agent '{lease['label']}'"
        yield _rule(
            "agent",
            who,
            f"Its access ends at {_when(lease['expires'])}; you can end it sooner.",
            "You connected it for a set time.",
            lease["id"],
        )
        ceiling = lease.get("ceiling")
        if ceiling is None:
            yield _rule(
                "agent",
                who,
                "Every act that changes something waits for your signature.",
                "You set no limits for its calls without asking.",
                lease["id"],
            )
            continue
        tools = ", ".join(ceiling["tools"]) or "no tool"
        calls = (
            f"Without asking: up to {ceiling['max_calls']} calls of {tools} until "
            f"{_when(ceiling['deadline'])}; {ceiling['used']} used."
        )
        if ceiling["signed"]:
            signed = "You signed these limits; anything else waits for you."
            yield _rule("agent", who, calls, signed, lease["id"])
        else:
            yield _rule(
                "agent",
                who,
                "Every act that changes something waits for your signature.",
                "Its limits wait for your signature; nothing runs unattended before.",
                lease["id"],
            )
        if "file_bytes" in ceiling:
            mb = ceiling["file_bytes"] // (1024 * 1024)
            yield _rule(
                "agent",
                who,
                f"Brings in at most {mb} MB of files.",
                "You set it with its limits.",
                lease["id"],
            )


def _spend(caps: SpendCaps) -> Iterator[SpaceRule]:
    why = "Your spending limit: a call that would pass it is refused before it is made."
    covers = "Engines billed by the token"
    if "month_usd" in caps:
        rule = f"At most {money(caps['month_usd'])} in a calendar month (est.)."
        yield _rule("spend", covers, rule, why, "month_usd")
    if "turn_usd" in caps:
        rule = f"At most {money(caps['turn_usd'])} in one turn of hers (est.)."
        yield _rule("spend", covers, rule, why, "turn_usd")


def _memory(held: Held) -> Iterator[SpaceRule]:
    if held.space_id == "":
        yield _rule(
            "core_recall",
            "Memory",
            "Outside your projects she may look into each one you have not closed to her. What is said there "
            "reaches a project only when it was about that project, or when you say so.",
            "You can close a project to her, and correct what a talk was about.",
            "core",
        )
    elif held.core_recall:
        yield _rule(
            "core_recall",
            "Memory",
            "Core's facts come into this project's recall, and so do core's conversations about it. "
            "What is personal, and any other conversation, never does.",
            "You let core's facts in (the default).",
            "on",
        )
    else:
        yield _rule(
            "core_recall",
            "Memory",
            "Nothing of core's memory comes into this project.",
            "You kept core's facts out.",
            "off",
        )


def build(held: Held) -> list[SpaceRule]:
    """Every rule that holds, from the snapshot alone: pure."""
    out: list[SpaceRule] = [*_phase(held), *_catalog(held), *_records(held.kinds)]
    if held.twin is not None:
        out += _twin(held.twin)
    out += _agents(held.agents)
    out += _spend(held.caps)
    if held.local_only:
        out.append(
            _rule(
                "local_only",
                "Every engine",
                "Only an engine on this computer runs; one whose words leave it is refused.",
                "You chose local only in Settings.",
                "local_only",
            )
        )
    out += _memory(held)
    return out


def rules(daemon: Daemon, space_id: str) -> dict[str, Any]:
    """`SpaceRules` for a project (core when "")."""
    return {"space_id": space_id, "rules": build(gather(daemon, space_id))}
