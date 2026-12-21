"""Rules on who and what (ADR 0047): who a twin may write to alone and what it may handle alone, on its
Gmail, for every conversation or for one thread.

A rule is data on the Gmail channel's row (`rules`), read by `decide()` (pure) through `outside`. The
channel's own rule holds in every conversation; a thread's rule holds in that thread as well, so it
narrows the channel's and never widens it. A rule has three sides, each a list the person writes:

- `to`: the addresses (`ann@x.com`) or domains (`@x.com`) it may write to alone;
- `topics`: the topics it may handle alone: one of them must come up in the draft or the message it
  answers;
- `ask`: the topics that always go to the person, beyond the never lines: one coming up holds the draft.

Gmail only: it is the channel that writes to people. A Notion note is written to the person's own
page, and a web channel's message always waits. Only sending alone is ruled: a draft the person signs
is theirs.
"""

from __future__ import annotations

import re
from typing import Any, cast

from athena.app import Daemon
from athena.contracts import LABEL_MAX, RULE_ITEMS_MAX, TWIN_RULES_MAX, TwinRule
from athena.errors import ApiError
from athena.twins.decide import topic_words

SIDES = ("to", "topics", "ask")
THREAD_MAX = 100  # a Gmail thread id is 16 hex characters; room for others, never a sentence
_THREAD = re.compile(r"[A-Za-z0-9_-]+")
_ADDRESS = re.compile(r"[^\s@<>,;:\"()\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+")
_DOMAIN = re.compile(r"@?[a-z0-9-]+(\.[a-z0-9-]+)+")


def stored(row: dict[str, Any]) -> list[TwinRule]:
    """The rules kept on a channel's row, as the wire shows them; a part that does not read is left
    out (a rule never fails a read), the channel's own rule first."""
    raw = row.get("rules")
    if not isinstance(raw, list):
        return []
    out: list[TwinRule] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        rule: dict[str, Any] = {}
        thread = item.get("thread")
        if isinstance(thread, str) and thread:
            rule["thread"] = thread
        for side in SIDES:
            values = item.get(side)
            if isinstance(values, list) and values and all(isinstance(v, str) for v in values):
                rule[side] = list(values)
        if any(side in rule for side in SIDES):
            out.append(cast("TwinRule", rule))
    return sorted(out, key=lambda r: bool(r.get("thread")))


def _thread(raw: Any) -> str:
    if raw is None or raw == "":
        return ""
    if not isinstance(raw, str) or len(raw) > THREAD_MAX or not _THREAD.fullmatch(raw):
        raise ApiError("bad_request", "thread names one Gmail conversation by its id")
    return raw


def _list(raw: Any, side: str) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list) or not all(isinstance(v, str) for v in raw):
        raise ApiError("bad_request", f"send {side} as a list of text")
    out: list[str] = []
    for value in raw:
        clean = " ".join(value.split())
        if clean and clean.casefold() not in (o.casefold() for o in out):
            out.append(clean)
    if len(out) > RULE_ITEMS_MAX:
        raise ApiError("bad_request", f"a rule names at most {RULE_ITEMS_MAX} {side}")
    if any(len(v) > LABEL_MAX for v in out):
        raise ApiError("bad_request", f"each of {side} is at most {LABEL_MAX} characters")
    return out


def recipients(raw: Any) -> list[str]:
    """The addresses and domains a rule lets the twin write to, lower-cased; a domain is kept as
    `@x.com`. ApiError("bad_request") naming the first one that is neither."""
    out: list[str] = []
    for value in _list(raw, "to"):
        low = value.casefold()
        if _ADDRESS.fullmatch(low):
            out.append(low)
        elif _DOMAIN.fullmatch(low):
            out.append("@" + low.lstrip("@"))
        else:
            raise ApiError(
                "bad_request", f"{value!r} is neither an address (ann@x.com) nor a domain (@x.com)"
            )
    return list(dict.fromkeys(out))


def topics(raw: Any, side: str) -> list[str]:
    """A rule's topics as the person wrote them; ApiError("bad_request") for one with no word to look
    for ("the", "of")."""
    out = _list(raw, side)
    for topic in out:
        if not topic_words(topic):
            raise ApiError("bad_request", f"{topic!r} has no word to look for; name the topic itself")
    return out


def set_rule(daemon: Daemon, twin_id: str, body: dict[str, Any]) -> None:
    """Sets the rule for the Gmail channel, or for one thread of it, replacing the one there; a rule
    with every side empty is removed. ApiError("bad_request") for another channel, a channel not
    connected for this twin, or a rule that does not read."""
    space_id = str(daemon.twins.row(twin_id)["space_id"])
    if body.get("channel") != "gmail":
        raise ApiError(
            "bad_request", "rules on who and what hold on Gmail, the channel that writes to people"
        )
    row = daemon.twins.one("channels", twin_id, "gmail")
    if row is None:
        raise ApiError("bad_request", "connect Gmail for this twin first")
    thread = _thread(body.get("thread"))
    rule: dict[str, Any] = {"thread": thread} if thread else {}
    for side, values in (
        ("to", recipients(body.get("to"))),
        ("topics", topics(body.get("topics"), "topics")),
        ("ask", topics(body.get("ask"), "ask")),
    ):
        if values:
            rule[side] = values
    kept: list[dict[str, Any]] = [dict(r) for r in stored(row) if r.get("thread", "") != thread]
    if any(side in rule for side in SIDES):
        kept.append(rule)
    if len(kept) > TWIN_RULES_MAX:
        raise ApiError("bad_request", f"a channel holds at most {TWIN_RULES_MAX} rules")
    saved = {k: v for k, v in row.items() if k not in ("id", "rules")}
    if kept:
        saved["rules"] = sorted(kept, key=lambda r: bool(r.get("thread")))
    daemon.twins.save("channels", twin_id, space_id, "gmail", saved)
