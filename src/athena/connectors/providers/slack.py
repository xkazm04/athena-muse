"""Slack: three intent-shaped tools over the Web API, on the person's own app's user token (ADR 0097).

A conversation is named by its id (`C...` a channel, `D...` a direct message, `G...` a group), or by
its id and a thread's time joined by a slash (`C0123/1730192400.000100`). `read_conversation` reads
one oldest first; `send_message` posts as the person (a user token always does), into the thread when
it names one. Outside the tools: `fetch_threads` lists the newest direct conversations, `find_sent`
looks a twin's send up in its conversation, `sent_messages` lists the person's own newest messages for
the voice, and `open_direct` finds someone new by their address and opens a direct conversation.

Slack answers 200 to a refusal and says so (`{"ok": false, "error": "..."}`); the spec's envelope
reads it, so a refused send is known not to have gone. A 429 is Slack's rate limit: the vault raises
it and nothing retries. A send whose answer never came is looked for before any second try: by the
key it carries as message metadata (`athena_send`) and, because Slack does not promise to keep
metadata on a message a user token posts (unverified until the owner's run), by its author and its
exact words since it was tried.
"""

from __future__ import annotations

import html
import re
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlencode

from athena.clock import parse_iso
from athena.connectors.providers.thread import Request, SubjectRefused, ThreadMessage

__all__ = [
    "API",
    "EVENT",
    "TOOLS",
    "conversation_ref",
    "execute",
    "fetch_thread",
    "fetch_threads",
    "find_sent",
    "open_direct",
    "plain",
    "render_thread",
    "sent_messages",
    "sent_ref",
    "ts_iso",
]

API = "https://slack.com/api"
#: The metadata event a twin's send carries its idempotency key in.
EVENT = "athena_send"
_CONVERSATION = re.compile(r"([CDG][A-Z0-9]{2,30})(?:/(\d{9,11}\.\d{1,6}))?")
_USER = re.compile(r"[UW][A-Z0-9]{2,30}")
_KEY = re.compile(r"[0-9A-Za-z][0-9A-Za-z._-]{7,63}")
_LINK = re.compile(r"<((?:https?|mailto):[^|>]+)(?:\|[^>]*)?>")
#: The newest messages read of one conversation; the newest direct conversations listed (each one
#: read costs a call against Slack's rate limits).
HISTORY = 50
RECENT_MAX = 10
NAMES_MAX = 8  # people whose names one read looks up
#: How long before a try a message it finds by its words may be: Slack's clock and this one differ.
SKEW_S = 120.0
#: Messages a person wrote: no subtype, or one that still carries their words.
_SPOKEN = frozenset({"", "thread_broadcast", "file_share", "me_message"})


def conversation_ref(value: str) -> tuple[str, str]:
    """(conversation id, thread time or "") of a conversation reference, or a refusal before any
    request is made."""
    found = _CONVERSATION.fullmatch(value.strip())
    if found is None:
        raise ValueError(f"{value!r} is not a Slack conversation (C..., D... or G..., and a thread's time)")
    return found.group(1), found.group(2) or ""


def ts_iso(ts: str) -> str:
    """A Slack time as ISO 8601 UTC to the second; "" when it is not one."""
    try:
        when = datetime.fromtimestamp(float(ts), UTC)
    except (TypeError, ValueError, OverflowError, OSError):
        return ""
    return when.isoformat(timespec="seconds").replace("+00:00", "Z")


_QUOTED = re.compile(r"^[ \t]*(?:&gt;|>)(?!(?:&gt;|>){2}).*$\n?", re.M)
_QUOTED_ON = re.compile(r"^[ \t]*(?:&gt;|>){3}", re.M)


def own(text: str) -> str:
    """What the person wrote themselves in a message of theirs: a line they quote is somebody else's, and
    three marks quote all that follows."""
    on = _QUOTED_ON.search(text)
    return _QUOTED.sub("", text[: on.start()] if on else text)


def plain(text: str) -> str:
    """Slack's text as the person wrote it: entities unescaped, links bare, spaces as one."""
    return " ".join(html.unescape(_LINK.sub(r"\1", text)).split())


def _url(method: str, **params: Any) -> str:
    query = urlencode({k: v for k, v in params.items() if v not in (None, "")})
    return f"{API}/{method}?{query}" if query else f"{API}/{method}"


def _ok(status: int, body: Any) -> bool:
    return status < 300 and isinstance(body, Mapping) and body.get("ok") is True


def _said(status: int, body: Any, what: str) -> str:
    word = body.get("error") if isinstance(body, Mapping) else None
    if status < 300 and isinstance(word, str) and word:
        return f"Slack refused the {what} ({word})"
    return f"Slack answered {status} to the {what}"


def _carried_key(message: Mapping[str, Any]) -> str:
    meta = message.get("metadata")
    if not isinstance(meta, Mapping) or meta.get("event_type") != EVENT:
        return ""
    payload = meta.get("event_payload")
    return str(payload.get("key") or "").strip() if isinstance(payload, Mapping) else ""


class _Names:
    """The people a read names, looked up once each and at most NAMES_MAX of them; an id it could not
    name stands for itself."""

    def __init__(self, request: Request) -> None:
        self.request = request
        self.known: dict[str, str] = {}

    def __call__(self, user: str) -> str:
        if user in self.known:
            return self.known[user]
        name = user
        if len(self.known) < NAMES_MAX and _USER.fullmatch(user):
            status, body = self.request("GET", _url("users.info", user=user), None)
            found = body.get("user") if _ok(status, body) else None
            if isinstance(found, Mapping):
                profile = found.get("profile") if isinstance(found.get("profile"), Mapping) else {}
                for candidate in (
                    found.get("real_name"),
                    profile.get("real_name") if isinstance(profile, Mapping) else None,
                    found.get("name"),
                ):
                    if isinstance(candidate, str) and candidate.strip():
                        name = candidate.strip().replace("<", "").replace(">", "")
                        break
        self.known[user] = name
        return name


def _message(raw: Mapping[str, Any], conversation: str, names: _Names) -> ThreadMessage | None:
    ts = raw.get("ts")
    if not isinstance(ts, str) or str(raw.get("subtype") or "") not in _SPOKEN:
        return None
    user = str(raw.get("user") or raw.get("bot_id") or "")
    return ThreadMessage(
        id=ts,
        sender=f"{names(user)} <{user}>" if user else "",
        to=conversation,
        date=ts_iso(ts),
        subject="",
        text=plain(str(raw.get("text") or "")),
        message_id=ts,
        key=_carried_key(raw),
    )


def _read(request: Request, conversation: str, thread: str, limit: int, **more: Any) -> tuple[int, Any]:
    params: dict[str, Any] = {"channel": conversation, "limit": limit, "include_all_metadata": "true", **more}
    if thread:
        return request("GET", _url("conversations.replies", ts=thread, **params), None)
    return request("GET", _url("conversations.history", **params), None)


def fetch_thread(request: Request, ref: str, names: _Names | None = None) -> tuple[int, list[ThreadMessage]]:
    """Slack's status (a refusal reads as 400) and the conversation's messages, oldest first."""
    conversation, thread = conversation_ref(ref)
    status, body = _read(request, conversation, thread, HISTORY)
    if not _ok(status, body):
        return (status if status >= 300 else 400), []
    raw = [m for m in body.get("messages") or [] if isinstance(m, Mapping)]
    names = names or _Names(request)
    found = [m for m in (_message(r, ref, names) for r in raw) if m is not None]
    return status, sorted(found, key=lambda m: float(m.id))


def render_thread(messages: Sequence[ThreadMessage]) -> str:
    return "\n\n".join(f"from: {m.sender}\nat: {m.date}\n\n{m.text.strip()}" for m in messages)


def fetch_threads(request: Request, limit: int) -> tuple[int, list[tuple[str, list[ThreadMessage]]]]:
    """Slack's status and the newest direct conversations (one person or a few), newest first, each
    with its last few messages; at most RECENT_MAX, as each costs a read. One that cannot be read is
    left out."""
    wanted = min(limit, RECENT_MAX)
    url = _url("users.conversations", types="im,mpim", exclude_archived="true", limit=wanted * 2)
    status, body = request("GET", url, None)
    if not _ok(status, body):
        return (status if status >= 300 else 400), []
    names = _Names(request)
    out: list[tuple[str, list[ThreadMessage]]] = []
    for channel in body.get("channels") or []:
        if len(out) >= min(limit, RECENT_MAX):
            break
        cid = channel.get("id") if isinstance(channel, Mapping) else None
        if not isinstance(cid, str) or not _CONVERSATION.fullmatch(cid):
            continue
        got, messages = fetch_thread(request, cid, names)
        if got < 300 and messages:
            out.append((cid, messages[-3:]))
    out.sort(key=lambda item: float(item[1][-1].id), reverse=True)
    return status, out


def find_sent(
    request: Request, ref: str, key: str, *, me: str, text: str = "", since: str = ""
) -> tuple[int, dict[str, str] | None]:
    """Slack's status and the twin's send in its conversation (`{id, thread_id}`): the message that
    carries the key, or else one `me` wrote with these exact words since the try (`since`, ISO time).
    None when neither is there: not proof it did not go (ADR 0056). A status of 300 or more means the
    read failed: nothing is known."""
    if not _KEY.fullmatch(key):
        raise SubjectRefused("an idempotency key is 8 to 64 letters, digits, dots, dashes or underscores")
    status, messages = fetch_thread(request, ref)
    if status >= 300:
        return status, None
    for message in messages:
        if message.key == key:
            return status, {"id": message.id, "thread_id": ref}
    when = parse_iso(since) if since else None
    words = plain(text)
    if when is None or not words or not me:
        return status, None
    floor = when.timestamp() - SKEW_S
    for message in messages:
        if message.sender.endswith(f"<{me}>") and float(message.id) >= floor and plain(message.text) == words:
            return status, {"id": message.id, "thread_id": ref}
    return status, None


def sent_messages(request: Request, me: str, limit: int) -> tuple[int, list[tuple[ThreadMessage, str]]]:
    """Slack's status and the person's own newest messages, newest first, each with where it was
    written: `direct` (to one person), `group` or `channel`."""
    query = f"from:<@{me}>" if _USER.fullmatch(me) else "from:me"
    url = _url("search.messages", query=query, sort="timestamp", sort_dir="desc", count=int(limit))
    status, body = request("GET", url, None)
    if not _ok(status, body):
        return (status if status >= 300 else 400), []
    matches = body.get("messages", {}).get("matches") if isinstance(body.get("messages"), Mapping) else None
    out: list[tuple[ThreadMessage, str]] = []
    for raw in matches or []:
        if not isinstance(raw, Mapping) or not isinstance(raw.get("ts"), str):
            continue
        found = raw.get("channel")
        channel: Mapping[str, Any] = found if isinstance(found, Mapping) else {}
        cid = str(channel.get("id") or "")
        if not _CONVERSATION.fullmatch(cid):
            continue
        where = "direct" if cid.startswith("D") or channel.get("is_im") else "channel"
        if channel.get("is_mpim"):
            where = "group"
        name = str(channel.get("name") or "")
        message = ThreadMessage(
            id=f"{cid}/{raw['ts']}",
            sender=f"<{me}>",
            to=name if where == "channel" and name else "",
            date=ts_iso(raw["ts"]),
            subject="",
            text=plain(own(str(raw.get("text") or ""))),
            message_id=raw["ts"],
        )
        out.append((message, where))
    return status, out[:limit]


def read_one(request: Request, sample_id: str) -> tuple[int, str]:
    """Slack's status and the words of one message, named `<conversation>/<ts>`."""
    conversation, ts = conversation_ref(sample_id)
    if not ts:
        raise ValueError("name one message: the conversation and its time")
    for thread in ("", ts):
        size = 20 if thread else 1
        status, body = _read(request, conversation, thread, size, latest=ts, inclusive="true")
        if not _ok(status, body):
            return (status if status >= 300 else 400), ""
        for raw in body.get("messages") or []:
            if isinstance(raw, Mapping) and raw.get("ts") == ts:
                return status, plain(own(str(raw.get("text") or "")))
    return 404, ""


def open_direct(request: Request, address: str) -> tuple[int, str, str, str]:
    """(status, conversation id, member id, name) of a direct conversation with the workspace member
    who has this address, opened if it was not; the status is the failing call's (a refusal reads as
    400 and an unknown address as 404)."""
    status, body = request("GET", _url("users.lookupByEmail", email=address), None)
    if not _ok(status, body):
        word = body.get("error") if isinstance(body, Mapping) else None
        return (404 if word == "users_not_found" else status if status >= 300 else 400), "", "", ""
    user = body.get("user") if isinstance(body.get("user"), Mapping) else {}
    member = str(user.get("id") or "") if isinstance(user, Mapping) else ""
    if not _USER.fullmatch(member):
        return 404, "", "", ""
    name = str(user.get("real_name") or user.get("name") or member) if isinstance(user, Mapping) else member
    status, body = request("POST", f"{API}/conversations.open", {"users": member})
    channel = body.get("channel") if _ok(status, body) else None
    cid = str(channel.get("id") or "") if isinstance(channel, Mapping) else ""
    if not _CONVERSATION.fullmatch(cid):
        return (status if status >= 300 else 400), "", member, name
    return status, cid, member, name


def sent_ref(body: Any) -> dict[str, str]:
    """What a send made: Slack's time of the message (its id) and the conversation it is in."""
    if not isinstance(body, Mapping):
        return {}
    ref = {"id": body.get("ts"), "thread_id": body.get("channel")}
    return {k: v for k, v in ref.items() if isinstance(v, str) and v}


Handler = Callable[[Request, Mapping[str, Any]], tuple[bool, str]]


def _search_messages(request: Request, params: Mapping[str, Any]) -> tuple[bool, str]:
    limit = int(params.get("max_results", 5) or 5)
    url = _url("search.messages", query=str(params["query"]), sort="timestamp", count=limit)
    status, body = request("GET", url, None)
    if not _ok(status, body):
        return False, _said(status, body, "search")
    matches = body.get("messages", {}).get("matches") if isinstance(body.get("messages"), Mapping) else None
    rows = [m for m in matches or [] if isinstance(m, Mapping)][:limit]
    if not rows:
        return True, "No messages matched."
    return True, "\n".join(
        f"- conversation: {(m.get('channel') or {}).get('id', '')}/{m.get('ts', '')}\n"
        f"  from: {m.get('username') or m.get('user', '')}\n  at: {ts_iso(str(m.get('ts', '')))}\n"
        f"  text: {plain(str(m.get('text') or ''))[:400]}"
        for m in rows
    )


def _read_conversation(request: Request, params: Mapping[str, Any]) -> tuple[bool, str]:
    status, messages = fetch_thread(request, str(params["conversation"]))
    if status >= 300:
        return False, f"Slack could not read that conversation (it answered {status})"
    return True, render_thread(messages) or "The conversation has no messages."


def _send_message(request: Request, params: Mapping[str, Any]) -> tuple[bool, str]:
    conversation, thread = conversation_ref(str(params["conversation"]))
    text = str(params["text"])
    if not text.strip():
        raise SubjectRefused("a message has words; this one is empty")
    payload: dict[str, Any] = {"channel": conversation, "text": text}
    if thread:
        payload["thread_ts"] = thread
    key = str(params.get("idempotency_key") or "")
    if key:
        if not _KEY.fullmatch(key):
            raise SubjectRefused("an idempotency key is 8 to 64 letters, digits, dots, dashes or underscores")
        payload["metadata"] = {"event_type": EVENT, "event_payload": {"key": key}}
    status, body = request("POST", f"{API}/chat.postMessage", payload)
    if not _ok(status, body):
        return False, _said(status, body, "send")
    return True, f"sent to {conversation} (message {body.get('ts', '')})"


#: One handler per tool the spec declares (`builtin/slack.json`); a parity test holds the two to the
#: same names.
TOOLS: dict[str, Handler] = {
    "search_messages": _search_messages,
    "read_conversation": _read_conversation,
    "send_message": _send_message,
}


def execute(request: Request, tool: str, params: Mapping[str, Any]) -> tuple[bool, str]:
    """Run one tool. `(ok, text)`: a read's text, a write's sentence, or a refusal's reason."""
    handler = TOOLS.get(tool)
    if handler is None:
        return False, f"slack has no tool {tool!r}"
    return handler(request, params)
