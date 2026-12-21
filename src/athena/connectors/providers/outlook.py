"""Outlook: four intent-shaped tools over Microsoft Graph, the way Gmail's are (ADR 0008, ADR 0097).

`search_mail` runs Graph's `$search`; `read_mail` reads one message; `read_thread` reads a whole
conversation (Graph's `conversationId`), oldest first, so a twin can answer it; `send_mail` sends one
message, as a reply inside a conversation when it names the message it answers (`reply_to`, Graph's
own `/reply`, which keeps the conversation and its reply headers) and as a new message otherwise
(`/sendMail`, kept in Sent Items). Outside the tools, `fetch_threads` lists the newest conversations
and `find_sent` looks a twin's send up in Sent Items by its idempotency key. Every request goes through
the `Request` callable, which is the vault's and holds the credential; every body is read as plain text
(the spec's `Prefer: outlook.body-content-type="text"`).

The key rides as a single-value extended property (`KEY_PROPERTY`) on the message the twin sends, and
Sent Items is filtered on it before any retry. Graph answers a send with 202 and no id, so a first
message's conversation is learned from Sent Items afterwards. Unverified until the run on the owner's
own account: that a reply sent through `/reply` keeps the property on its Sent Items copy.

The scopes are `Mail.Read` and `Mail.Send`, never `Mail.ReadWrite`: Athena cannot delete, move or
draft in the mailbox.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Mapping, Sequence
from typing import Any
from urllib.parse import quote

from athena.connectors.addresses import one_address
from athena.connectors.providers.thread import Request, SubjectRefused, ThreadMessage

__all__ = [
    "API",
    "KEY_PROPERTY",
    "TOOLS",
    "execute",
    "fetch_thread",
    "fetch_threads",
    "find_sent",
    "graph_id",
    "parse_message",
    "render_thread",
    "sent_mail",
    "sent_ref",
]

API = "https://graph.microsoft.com/v1.0/me"
#: The named property a twin's send carries its idempotency key in: a property set of Athena's own
#: (a fixed GUID), so it is no one else's name.
KEY_PROPERTY = "String {1d8ce411-1489-49ac-bdac-fd96c997dad7} Name AthenaKey"
#: Graph's ids are base64 with URL-safe letters; anything else could carry a path into the URL.
_GRAPH_ID = re.compile(r"[A-Za-z0-9+/=_-]{1,512}")
_KEY = re.compile(r"[0-9A-Za-z][0-9A-Za-z._-]{7,63}")
_FIELDS = (
    "id,subject,from,toRecipients,ccRecipients,receivedDateTime,sentDateTime,internetMessageId,conversationId"
)
#: The newest messages read to find the newest conversations: one request, gentle on Graph's limits.
RECENT_READ = 50
THREAD_READ = 50


def _q(value: str) -> str:
    return quote(value, safe="")


def graph_id(value: str, what: str) -> str:
    """A Graph message or conversation id, or a refusal before any request is made."""
    if not _GRAPH_ID.fullmatch(value):
        raise ValueError(f"{value!r} is not an Outlook {what} id")
    return value


def _key(key: str) -> str:
    if not _KEY.fullmatch(key):
        raise SubjectRefused("an idempotency key is 8 to 64 letters, digits, dots, dashes or underscores")
    return key


def _expand() -> str:
    return "$expand=" + _q(f"singleValueExtendedProperties($filter=id eq '{KEY_PROPERTY}')")


def _person(node: Any) -> str:
    """`Name <address>` of a Graph recipient (`{"emailAddress": {"name", "address"}}`)."""
    found = node.get("emailAddress") if isinstance(node, Mapping) else None
    if not isinstance(found, Mapping):
        return ""
    address = str(found.get("address") or "").strip()
    name = str(found.get("name") or "").strip().replace('"', "")
    if not address:
        return name
    return f"{name} <{address}>" if name and name.lower() != address.lower() else address


def _people(nodes: Any) -> str:
    return ", ".join(p for p in (_person(n) for n in nodes or [] if isinstance(n, Mapping)) if p)


def _carried_key(message: Mapping[str, Any]) -> str:
    for prop in message.get("singleValueExtendedProperties") or []:
        if isinstance(prop, Mapping) and str(prop.get("id", "")).lower() == KEY_PROPERTY.lower():
            return str(prop.get("value") or "").strip()
    return ""


def _text(message: Mapping[str, Any]) -> str:
    body = message.get("body")
    if isinstance(body, Mapping) and isinstance(body.get("content"), str) and body["content"].strip():
        return str(body["content"])
    return str(message.get("bodyPreview") or "")


def parse_message(message: Any) -> ThreadMessage | None:
    if not isinstance(message, Mapping) or not isinstance(message.get("id"), str):
        return None
    return ThreadMessage(
        id=message["id"],
        sender=_person(message.get("from")),
        to=_people(message.get("toRecipients")),
        date=str(message.get("receivedDateTime") or message.get("sentDateTime") or ""),
        subject=str(message.get("subject") or "(no subject)"),
        text=_text(message),
        message_id=str(message.get("internetMessageId") or ""),
        key=_carried_key(message),
    )


def _listed(body: Any) -> list[Mapping[str, Any]]:
    if not isinstance(body, Mapping) or not isinstance(body.get("value"), list):
        return []
    return [m for m in body["value"] if isinstance(m, Mapping)]


def render_thread(messages: Sequence[ThreadMessage]) -> str:
    return "\n\n".join(
        f"from: {m.sender}\nto: {m.to}\ndate: {m.date}\nsubject: {m.subject}\nmessage id: {m.id}"
        f"\n\n{m.text.strip()}"
        for m in messages
    )


def fetch_thread(request: Request, thread_id: str) -> tuple[int, list[ThreadMessage]]:
    """Graph's status and the conversation's messages, oldest first (none unless it answered 2xx).
    Graph will not order a conversation filter by date, so the order is made here."""
    where = _q(f"conversationId eq '{graph_id(thread_id, 'conversation')}'")
    url = f"{API}/messages?$filter={where}&$top={THREAD_READ}&$select={_FIELDS},body&{_expand()}"
    status, body = request("GET", url, None)
    if status >= 300:
        return status, []
    found = [m for m in (parse_message(raw) for raw in _listed(body)) if m is not None]
    return status, sorted(found, key=lambda m: m.date)


def fetch_threads(request: Request, limit: int) -> tuple[int, list[tuple[str, list[ThreadMessage]]]]:
    """Graph's status and the newest `limit` conversations, newest first, each as the messages of it
    among the newest `RECENT_READ` (oldest first), with Graph's preview as each one's text."""
    url = (
        f"{API}/messages?$top={RECENT_READ}&$orderby={_q('receivedDateTime desc')}"
        f"&$select={_FIELDS},bodyPreview&{_expand()}"
    )
    status, body = request("GET", url, None)
    if status >= 300:
        return status, []
    grouped: dict[str, list[ThreadMessage]] = {}
    for raw in _listed(body):
        conversation = raw.get("conversationId")
        message = parse_message(raw)
        if not isinstance(conversation, str) or message is None or not _GRAPH_ID.fullmatch(conversation):
            continue
        if conversation not in grouped and len(grouped) >= limit:
            continue
        grouped.setdefault(conversation, []).append(message)
    return status, [(cid, sorted(msgs, key=lambda m: m.date)) for cid, msgs in grouped.items()]


def find_sent(request: Request, key: str) -> tuple[int, dict[str, str] | None]:
    """Graph's status and the sent message that carries this idempotency key (`{id, thread_id}`), or
    None when Sent Items does not show it. A status of 300 or more means the search failed: nothing is
    known. None is not proof that it did not go (ADR 0056): Outlook can file a send late."""
    match = f"ep/id eq '{KEY_PROPERTY}' and ep/value eq '{_key(key)}'"
    where = _q(f"singleValueExtendedProperties/Any(ep: {match})")
    url = f"{API}/mailFolders/sentitems/messages?$filter={where}&$top=1&$select=id,conversationId"
    status, body = request("GET", url, None)
    if status >= 300:
        return status, None
    for hit in _listed(body):
        if isinstance(hit.get("id"), str) and hit["id"]:
            ref = {"id": hit["id"], "thread_id": str(hit.get("conversationId") or "")}
            return status, {k: v for k, v in ref.items() if v}
    return status, None


def sent_mail(request: Request, limit: int) -> tuple[int, list[ThreadMessage]]:
    """Graph's status and the newest `limit` messages in Sent Items, newest first, with their bodies."""
    url = (
        f"{API}/mailFolders/sentitems/messages?$top={int(limit)}&$orderby={_q('sentDateTime desc')}"
        f"&$select={_FIELDS},body"
    )
    status, body = request("GET", url, None)
    if status >= 300:
        return status, []
    return status, [m for m in (parse_message(raw) for raw in _listed(body)) if m is not None]


def read_one(request: Request, message_id: str) -> tuple[int, ThreadMessage | None]:
    safe = _q(graph_id(message_id, "message"))
    status, body = request("GET", f"{API}/messages/{safe}?$select={_FIELDS},body", None)
    return status, parse_message(body) if status < 300 else None


def sent_ref(body: Any) -> dict[str, str]:
    """Graph answers a send with 202 and no body: nothing is known of the message until Sent Items
    shows it."""
    del body
    return {}


def _checked(value: str) -> str:
    address = one_address(value)
    if address is None:
        raise ValueError(f"{value!r} is not exactly one address")
    return address


def build_message(
    *, to: Sequence[str], subject: str, body: str, cc: Sequence[str] = (), key: str = ""
) -> dict[str, Any]:
    """Graph's message for `/sendMail` (and the changes `/reply` takes): plain text, the checked
    recipients, and the idempotency key as Athena's own property."""
    message: dict[str, Any] = {
        "subject": subject,
        "body": {"contentType": "Text", "content": body},
        "toRecipients": [{"emailAddress": {"address": _checked(a)}} for a in to],
    }
    if cc:
        message["ccRecipients"] = [{"emailAddress": {"address": _checked(a)}} for a in cc]
    if key:
        message["singleValueExtendedProperties"] = [{"id": KEY_PROPERTY, "value": _key(key)}]
    return message


Handler = Callable[[Request, Mapping[str, Any]], tuple[bool, str]]


def _search_mail(request: Request, params: Mapping[str, Any]) -> tuple[bool, str]:
    limit = int(params.get("max_results", 5) or 5)
    query = str(params["query"]).replace('"', " ").strip()
    url = f"{API}/messages?$search={_q(chr(34) + query + chr(34))}&$top={limit}&$select={_FIELDS},bodyPreview"
    status, body = request("GET", url, None)
    if status >= 300:
        return False, f"Outlook answered {status} to the search"
    rows = [m for m in (parse_message(raw) for raw in _listed(body)) if m is not None][:limit]
    if not rows:
        return True, "No messages matched."
    return True, "\n".join(
        f"- id: {m.id}\n  from: {m.sender}\n  date: {m.date}\n  subject: {m.subject}\n"
        f"  snippet: {m.text[:200]}"
        for m in rows
    )


def _read_mail(request: Request, params: Mapping[str, Any]) -> tuple[bool, str]:
    status, message = read_one(request, str(params["message_id"]))
    if status >= 300 or message is None:
        return False, f"Outlook answered {status} to the read"
    return True, (
        f"from: {message.sender}\nto: {message.to}\ndate: {message.date}\nsubject: {message.subject}"
        f"\n\n{message.text}"
    )


def _read_thread(request: Request, params: Mapping[str, Any]) -> tuple[bool, str]:
    status, messages = fetch_thread(request, str(params["thread_id"]))
    if status >= 300:
        return False, f"Outlook answered {status} to the conversation read"
    return True, render_thread(messages) or "The conversation has no messages."


def _send_mail(request: Request, params: Mapping[str, Any]) -> tuple[bool, str]:
    subject = str(params["subject"])
    if "\r" in subject or "\n" in subject:
        raise SubjectRefused("a subject is one line; remove the line breaks from it")
    to = [str(a) for a in params["to"]]
    message = build_message(
        to=to,
        subject=subject,
        body=str(params["body"]),
        cc=[str(a) for a in params.get("cc", [])],
        key=str(params.get("idempotency_key", "")),
    )
    answered = str(params.get("reply_to", ""))
    if answered:
        # A reply keeps the conversation's own subject and headers; the words go as its comment.
        changes = {k: v for k, v in message.items() if k not in ("subject", "body")}
        safe = _q(graph_id(answered, "message"))
        reply = {"message": changes, "comment": params["body"]}
        status, _ = request("POST", f"{API}/messages/{safe}/reply", reply)
    else:
        status, _ = request("POST", f"{API}/sendMail", {"message": message, "saveToSentItems": True})
    if status >= 300:
        return False, f"Outlook answered {status} to the send"
    return True, f"sent to {', '.join(_checked(a) for a in to)}"


#: One handler per tool the spec declares (`builtin/outlook.json`); a parity test holds the two to the
#: same names.
TOOLS: dict[str, Handler] = {
    "search_mail": _search_mail,
    "read_mail": _read_mail,
    "read_thread": _read_thread,
    "send_mail": _send_mail,
}


def execute(request: Request, tool: str, params: Mapping[str, Any]) -> tuple[bool, str]:
    """Run one tool. `(ok, text)`: a read's text, a write's sentence, or a refusal's reason."""
    handler = TOOLS.get(tool)
    if handler is None:
        return False, f"outlook has no tool {tool!r}"
    return handler(request, params)
