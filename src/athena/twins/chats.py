"""WhatsApp, learned from an exported chat (ADR 0097): WhatsApp offers no door for a personal account,
so the person exports a chat on their phone ("Export chat", without media) and drops its .txt in.

`read` parses the export the two ways phones write it (iOS `[29/10/2026, 10:00:00] Name: text`,
Android `29/10/2026, 10:00 - Name: text`, with the day or the month first, and 12- or 24-hour times);
a line without a header continues the message above it, and WhatsApp's own lines (encryption notices,
media left out, deleted messages) are dropped. `keep` stores the chat on the twin's WhatsApp channel
(its newest CHAT_KEEP messages; the same people make the same chat, so a fresh export of it brings the
new messages in), and keeps the person's own newest messages as samples the voice may be learned
from. Nothing in it is ever sent: a mission on a WhatsApp chat drafts the next message, and the
person copies it and sends it themselves (`by_hand`).
"""

from __future__ import annotations

import hashlib
import re
from datetime import datetime
from typing import Any

from athena.app import Daemon
from athena.connectors.providers.thread import ThreadMessage
from athena.contracts import (
    BAR_DEFAULT,
    IMPORT_MAX,
    LABEL_MAX,
    SAMPLES_MAX,
    TEXT_MAX,
    ChannelStatus,
    ChatImport,
)
from athena.errors import ApiError
from athena.twins.reach import excerpt
from athena.twins.setup import cut, not_busy, sync

KIND = "whatsapp"
CHAT_KEEP = 200  # the newest messages of one chat a mission reads
CHAT_PREFIX = "wa"
NAMES_MAX = 50
ME = "me"  # how a mission tells the person's messages from the others'
_DATE = r"(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})"
_TIME = r"(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s?([APap])\.?\s?[Mm]\.?)?"
_IOS = re.compile(rf"^\[{_DATE},?\s+{_TIME}\]\s(.*)$")
_ANDROID = re.compile(rf"^{_DATE},?\s+{_TIME}\s[-\u2013]\s(.*)$")
_SAID = re.compile(r"^([^:]{1,80}?):\s?(.*)$", re.S)
_MARKS = re.compile("[\u200e\u200f\u202a-\u202e\ufeff]")
_LEFT_OUT = re.compile(
    r"^(<?(media|image|video|audio|sticker|document|gif|contact card) omitted>?|<attached: .*>|"
    r"this message was deleted|you deleted this message|null)$",
    re.I,
)
#: WhatsApp's own lines that carry a colon ("Lumen changed the subject to: ..."): its verbs are lower
#: case, a contact's name is not.
_NOTICE = re.compile(r"\s(changed|added|removed|left|joined|created|deleted|pinned)(\s|$)")
NOT_A_CHAT = (
    "This does not read as a chat exported from WhatsApp. In the chat, open its menu, choose Export "
    "chat, Without media, and drop in the .txt file."
)


def _when(parts: tuple[str, ...], day_first: bool) -> str:
    """The message's time as ISO local time (an export carries no zone), or "" when it does not read."""
    first, second, third, hour, minute, second_s, half = parts
    if len(first) == 4:  # year first: always year, month, day
        year, month, day = first, second, third
    else:
        year = third
        day, month = (first, second) if day_first else (second, first)
    try:
        y = int(year) + (2000 if len(year) == 2 else 0)
        h = int(hour) % 12 + (12 if half and half.lower() == "p" else 0) if half else int(hour)
        return datetime(y, int(month), int(day), h, int(minute), int(second_s or 0)).isoformat()
    except ValueError:
        return ""


def read(text: str) -> list[tuple[str, str, str]]:
    """(when, who, words) for every message of an exported chat, oldest first; [] when none reads."""
    raw: list[list[Any]] = []  # [date and time parts, the rest of the line]
    for line in _MARKS.sub("", text).splitlines():
        found = _IOS.match(line) or _ANDROID.match(line)
        if found is None:
            if raw:
                raw[-1][1] += "\n" + line
            continue
        raw.append([found.groups()[:7], found.group(8)])
    firsts = [int(p[0]) for p, _ in raw if len(p[0]) <= 2]
    seconds = [int(p[1]) for p, _ in raw if len(p[0]) <= 2]
    day_first = any(n > 12 for n in firsts) or not any(n > 12 for n in seconds)
    out: list[tuple[str, str, str]] = []
    for parts, rest in raw:
        said = _SAID.match(rest)
        if said is None:
            continue  # WhatsApp's own line: a notice, someone joining, the encryption note
        who, words = said.group(1).strip(), said.group(2).strip()
        if not who or not words or _LEFT_OUT.match(words) or _NOTICE.search(who):
            continue
        out.append((_when(tuple(parts), day_first), who, words[:TEXT_MAX]))
    return out


def chat_id(others: list[str]) -> str:
    """The same people make the same chat, so a fresh export of it lands on the same one."""
    seed = "\n".join(sorted(n.casefold() for n in others))
    return CHAT_PREFIX + hashlib.sha256(seed.encode("utf-8")).hexdigest()[:12]


def channel_row(daemon: Daemon, twin_id: str) -> dict[str, Any] | None:
    return daemon.twins.one("channels", twin_id, KIND)


def chats(daemon: Daemon, twin_id: str) -> dict[str, dict[str, Any]]:
    row = channel_row(daemon, twin_id)
    found = row.get("chats") if row is not None else None
    return found if isinstance(found, dict) else {}


def messages(daemon: Daemon, twin_id: str, chat: str) -> list[ThreadMessage]:
    """A kept chat's messages, oldest first, as a mission reads a conversation: the person's are
    `<me>`. ApiError when the twin keeps no such chat."""
    found = chats(daemon, twin_id).get(chat)
    if found is None:
        raise ApiError("bad_request", "there is no such WhatsApp chat; drop in its export first")
    out: list[ThreadMessage] = []
    for i, m in enumerate(found.get("messages", [])):
        mine = bool(m.get("mine"))
        out.append(
            ThreadMessage(
                id=f"{chat}-{m.get('n', i)}",
                sender=f"{m['who']} <{ME if mine else 'them'}>",
                to=chat,
                date=str(m.get("at", "")),
                subject="",
                text=str(m["text"]),
                message_id="",
            )
        )
    return out


def keep(daemon: Daemon, twin_id: str, body: dict[str, Any]) -> ChatImport:
    """Reads an export and, once the person said which name is theirs, keeps it on the twin's WhatsApp
    channel (opened at Assist, where it stays: every message is theirs to send) with their own newest
    messages as samples. Answers who is in it, how many messages, and the chat once kept."""
    row = daemon.twins.row(twin_id)
    space_id = str(row["space_id"])
    not_busy(daemon, space_id)
    text, me = body.get("text"), body.get("me")
    if not isinstance(text, str) or not text.strip():
        raise ApiError("bad_request", NOT_A_CHAT)
    if len(text) > IMPORT_MAX:
        raise ApiError("bad_request", "That chat is too long to drop in whole; export a shorter one.")
    found = read(text)
    names = list(dict.fromkeys(who for _, who, _ in found))
    if not found or len(names) > NAMES_MAX:
        raise ApiError("bad_request", NOT_A_CHAT)
    answer: ChatImport = {"names": [cut(n, LABEL_MAX) for n in names], "messages": len(found)}
    if me is None:
        return answer
    if not isinstance(me, str) or me not in names:
        raise ApiError("bad_request", f"say which of these is you: {', '.join(names)}")
    others = [n for n in names if n != me]
    if not others:
        raise ApiError("bad_request", "that chat has no one else in it")
    chat = chat_id(others)
    kept = [
        {"n": i, "at": when, "who": cut(who, LABEL_MAX), "mine": who == me, "text": words}
        for i, (when, who, words) in enumerate(found)
    ][-CHAT_KEEP:]
    with_ = others[0] if len(others) == 1 else f"{others[0]} and {len(others) - 1} more"
    channel = channel_row(daemon, twin_id) or {"autonomy": "assist", "bar": BAR_DEFAULT}
    channel = {k: v for k, v in channel.items() if k != "id"}
    channel["chats"] = {
        **chats(daemon, twin_id),
        chat: {"with": cut(with_, LABEL_MAX), "me": me, "group": len(others) > 1, "messages": kept},
    }
    mine = [m for m in kept if m["mine"]][-SAMPLES_MAX:]
    samples = [_sample(chat, with_, m, group=len(others) > 1) for m in reversed(mine)]
    rows = [r for r in daemon.twins.rows("samples", twin_id) if r.get("chat") != chat]
    with daemon.store.tx():
        daemon.twins.save("channels", twin_id, space_id, KIND, channel)
        daemon.twins.replace("samples", twin_id, space_id, [*rows, *samples])
    sync(daemon, twin_id)
    daemon.twins.touch(twin_id)
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return {**answer, "chat": chat, "samples": len(samples)}


def _sample(chat: str, with_: str, m: dict[str, Any], *, group: bool) -> dict[str, Any]:
    words = len(str(m["text"]).split())
    why = "Written to a group, not to one person" if group else ""
    if not why and words < 3:
        why = "Too short to hear a voice in"
    body: dict[str, Any] = {
        "id": f"{chat}-{m['n']}",
        "to": cut(f"WhatsApp: {with_}", LABEL_MAX),
        "subject": "WhatsApp message",
        "date": str(m["at"])[:10],
        "words": words,
        "excerpt": excerpt(str(m["text"])),
        "suggest": not why,
        "picked": False,
        "channel": KIND,
        "imported": True,
        "chat": chat,
        "text": m["text"],
    }
    if why:
        body["why_not"] = why
    return body


def status(row: dict[str, Any]) -> tuple[ChannelStatus, str]:
    """(status, account) of the WhatsApp channel: connected once a chat is kept."""
    found = row.get("chats")
    n = len(found) if isinstance(found, dict) else 0
    if not n:
        return "disconnected", ""
    return "connected", f"{n} exported chat{'s' if n != 1 else ''}"
