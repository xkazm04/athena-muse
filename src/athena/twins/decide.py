"""The send rule (ADR 0009, ADR 0036, ADR 0047): one pure function decides whether a twin's draft goes
out alone.

The interactive path, the poller and the dress rehearsal all call `decide`; nothing else sends. The
channel's rules on who and what (ADR 0047) are read here too: `holding` picks the rules that hold in
a conversation, `addressed` reads a recipient against a rule's addresses and domains, and `mentions`
says whether a topic came up in the draft or the message it answers.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import NamedTuple

from athena.clock import parse_iso
from athena.contracts import (
    AutoGrant,
    Autonomy,
    ChannelKind,
    SendDecision,
    TwinChannel,
    TwinMessageKind,
    TwinRule,
    WaitReason,
)

#: The web channels (business Phase 2): a message there is always a card, never sent alone.
WEB_CHANNELS: frozenset[ChannelKind] = frozenset({"mail_web", "bio", "comment"})

#: Words a topic is not read by: "the terms of the contract" is looked for as "terms contract".
TOPIC_FILLER = frozenset(
    {"a", "an", "and", "any", "at", "for", "in", "of", "on", "or", "our", "the", "to", "with", "about", "my"}
)
#: The endings a topic's word may carry where it comes up: "invoice" finds "invoices" and "invoiced".
_ENDINGS = ("", "s", "es", "d", "ed", "ing")
_WORD = re.compile(r"[^\W_]+")


@dataclass(frozen=True)
class DraftFacts:
    """What the rule reads from a draft: the kind of message, how sure it is and its risk list; and,
    for the channel's rules (ADR 0047), where it goes and what was said.

    `to` is the address it writes to, None when it writes to nobody (a page, a practice): no rule
    on recipients is read then. `thread` is the conversation it answers ("" for a new one). `said`
    holds the words a topic is looked for in: the draft and the message it answers."""

    kind: TwinMessageKind
    confidence: int  # whole percent
    risks: tuple[str, ...]
    to: str | None = None
    thread: str = ""
    said: tuple[str, ...] = ()


class Ruling(NamedTuple):
    """`(decision, reason)`: reason is None exactly when the draft is sent alone."""

    decision: SendDecision
    reason: WaitReason | None


def level(channel: TwinChannel, kind: TwinMessageKind) -> Autonomy:
    """The level that holds for this kind of message: the channel's `split` level when it has one,
    else its `autonomy`."""
    split = channel.get("split")
    return split[kind] if split is not None else channel["autonomy"]


def grant_ended(grant: AutoGrant | None, now: datetime) -> WaitReason | None:
    """Why the signed limit on sending alone no longer holds at `now`, or None while it does:
    `auto_expired` when there is none or its time is over, `auto_used_up` when no sends are left."""
    until = parse_iso(grant["until"]) if grant is not None else None
    if grant is None or until is None or now >= until:
        return "auto_expired"
    if grant["left"] <= 0:
        return "auto_used_up"
    return None


def topic_words(topic: str) -> tuple[str, ...]:
    """The words a topic is looked for by: lower-cased, without filler; () for a topic of filler only."""
    return tuple(w for w in _WORD.findall(topic.casefold()) if w not in TOPIC_FILLER)


def _forms(word: str) -> set[str]:
    """A topic's word as it may come up: as it is, or with a plain ending ("invoice": "invoices",
    "invoiced", "invoicing")."""
    forms = {word + end for end in _ENDINGS}
    if word.endswith("e"):
        forms.add(word[:-1] + "ing")
    return forms


def mentions(topic: str, said: Iterable[str]) -> bool:
    """Whether a topic came up in `said`: every one of its words is a word there, in any order, as it
    is or with a plain ending (s, es, d, ed, ing). Case is ignored; a topic of filler only never comes
    up."""
    wanted = topic_words(topic)
    if not wanted:
        return False
    there = {w for text in said for w in _WORD.findall(text.casefold())}
    return all(_forms(w) & there for w in wanted)


def addressed(address: str, allowed: Iterable[str]) -> bool:
    """Whether `address` is one a rule lets the twin write to: the same address, or an address at the
    same domain (`@x.com` or `x.com`; its subdomains are other domains). Case is ignored."""
    to = address.strip().casefold()
    domain = to.rpartition("@")[2] if "@" in to else ""
    for entry in allowed:
        wanted = entry.strip().casefold()
        if not wanted:
            continue
        if "@" in wanted.lstrip("@"):
            if to == wanted:
                return True
        elif domain and domain == wanted.lstrip("@"):
            return True
    return False


def holding(rules: Iterable[TwinRule], thread: str) -> list[TwinRule]:
    """The rules that hold in a conversation: the channel's own, and the thread's when it has one."""
    return [r for r in rules if not r.get("thread") or (thread and r.get("thread") == thread)]


def outside(rules: Iterable[TwinRule], draft: DraftFacts) -> WaitReason | None:
    """Why the channel's rules keep this draft from going alone, or None while every rule that holds
    lets it: `your_topic` (a topic that always goes to the person came up), `recipient` (a rule names
    who it may write to and this address is not one of them), `off_topic` (a rule names the topics it
    may handle and none came up), in that order."""
    held = holding(rules, draft.thread)
    if any(mentions(topic, draft.said) for rule in held for topic in rule.get("ask", [])):
        return "your_topic"
    if draft.to is not None and any(rule.get("to") and not addressed(draft.to, rule["to"]) for rule in held):
        return "recipient"
    for rule in held:
        topics = rule.get("topics")
        if topics and not any(mentions(topic, draft.said) for topic in topics):
            return "off_topic"
    return None


def decide(channel: TwinChannel, draft: DraftFacts, *, twin_live: bool, now: datetime) -> Ruling:
    """A draft is sent alone only when all of these hold:

    - the channel is a connected account (Gmail, Notion), not a web channel;
    - the channel is connected and the twin is live;
    - the level is `auto` (the channel's `split` level for this kind of message when it has one);
    - the channel's signed limit (`grant`) holds at `now`: before its `until`, with sends `left`;
    - every rule of the channel that holds in the conversation lets it (`rules`, ADR 0047);
    - `confidence >= bar`;
    - `risks` is empty.

    Everything else waits, with the first reason that holds, in this order:

    0. `web_channel`: a business message (business mail, a bio link, a comment) is always a card,
       whatever its level, confidence or risks; `sent_alone` is never offered there. `by_hand`: a
       WhatsApp message is always a card the person copies and sends themselves.
    1. `paused`: the twin is not live or the channel is not connected. A paused twin or channel
       never sends.
    2. The level: `first_message` when a split channel holds first messages below Auto, else
       `review` or `assist`.
    3. The limit: `auto_expired` (none, or its time is over) or `auto_used_up` (no sends left).
    4. The channel's rules (`outside`): `your_topic`, `recipient`, then `off_topic`.
    5. `risk`: its risk list is not empty.
    6. `below_bar`: it is less sure than the channel's bar.

    Pure: no clock (the caller passes `now`), no store, no I/O, so the same facts always get the
    same ruling.
    """
    if channel["kind"] in WEB_CHANNELS:
        return Ruling("waits", "web_channel")
    if channel["kind"] == "whatsapp":  # no door to send through: the person sends it (ADR 0097)
        return Ruling("waits", "by_hand")
    if not twin_live or channel["status"] != "connected":
        return Ruling("waits", "paused")
    held = level(channel, draft.kind)
    if held != "auto":
        if "split" in channel and draft.kind == "first_message":
            return Ruling("waits", "first_message")
        return Ruling("waits", held)
    ended = grant_ended(channel.get("grant"), now)
    if ended is not None:
        return Ruling("waits", ended)
    ruled = outside(channel.get("rules", []), draft)
    if ruled is not None:
        return Ruling("waits", ruled)
    if draft.risks:
        return Ruling("waits", "risk")
    if draft.confidence < channel["bar"]:
        return Ruling("waits", "below_bar")
    return Ruling("sent_alone", None)
