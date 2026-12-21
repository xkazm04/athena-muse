"""The services a twin's mission speaks on (ADR 0009, ADR 0097): Gmail and Outlook (email), Slack
(chat) and WhatsApp (a chat the person exported, whose messages they send themselves), one `Line`
each, so the one runner in `missions` reads a conversation, tells the person's messages from the
others', sends and looks a send up the same way on every one.

A mission's `_to` is where its message goes: one address on an email line; on Slack and WhatsApp, the
conversation (its id; on Slack, or its id and a thread's time) the person picked. Email carries a
subject and replies to the message it answers; a chat message goes into its conversation and has no
subject. A send's key is found again in Gmail's Sent mail, in Outlook's Sent Items, or in the Slack
conversation (by the key, else by the person's exact words since the try). A WhatsApp line
(`by_hand`) reads the chat kept from the export and never sends: every draft waits for the person to
copy it and send it themselves.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from email.utils import getaddresses
from typing import Any, Literal, cast

from athena.app import Daemon
from athena.connectors.addresses import one_address
from athena.connectors.providers import gmail, outlook, slack
from athena.connectors.providers.thread import ThreadMessage
from athena.contracts import ConnectorKind

_MEMBER = re.compile(r"^(.*?)\s*<([UWB][A-Z0-9]{2,30})>$")
_PARTY = re.compile(r"^(.*?)\s*<([^<>]{1,80})>$")
ME = "me"  # the person, in a kept WhatsApp chat
_MESSAGE_ID = re.compile(r"<[^<>\s]{1,996}>")  # what Gmail takes in In-Reply-To


@dataclass(frozen=True)
class Line:
    kind: ConnectorKind
    label: str
    medium: Literal["email", "chat"]
    sent_place: str  # where a send shows, in the person's words
    reconnect: str  # what to do when it is not connected
    tool: str  # the twin's send ("" on a line it never sends on)
    render: Callable[[Sequence[ThreadMessage]], str]
    by_hand: bool = False  # the person sends every message themselves

    @property
    def email(self) -> bool:
        return self.medium == "email"

    @property
    def action(self) -> str:
        """A send's receipt action: `gmail.send_mail`, `outlook.send_mail`, `slack.send_message`;
        `whatsapp.by_hand` where the person sends it themselves."""
        return f"{self.kind}.{self.tool or 'by_hand'}"

    def say(self, text: str) -> str:
        """Words written for Gmail, said for this line: its name, and where its sends show."""
        return text.replace("your Sent mail", self.sent_place).replace("Gmail", self.label)

    def summary(self, subject: str, who: str) -> str:
        if self.email:
            return f"{self.label}: send mail ({subject})"
        return f"{self.label}: send message (to {who})"

    def connected(self, daemon: Daemon) -> bool:
        if self.by_hand:  # nothing to connect: a chat is there or it is not
            return True
        return daemon.connectors.connection(self.kind)["status"] == "connected"

    def account(self, daemon: Daemon) -> str:
        """Who the person is on this line: their address on email, their member id on Slack, `me` in
        a kept WhatsApp chat."""
        if self.by_hand:
            return ME
        if self.email:
            return daemon.connectors.connection(self.kind).get("account", "").lower()
        if not self.connected(daemon):
            return ""
        return daemon.connectors.vault.record(self.kind).account

    def is_mine(self, message: ThreadMessage, account: str) -> bool:
        if not account:
            return False
        if self.email:
            return one_address(message.sender) == account
        return self.party(message.sender)[1] == account

    def party(self, raw: str) -> tuple[str, str]:
        """(name, address or member id) of the first person a sender or recipient line names."""
        if not self.email:
            found = (_PARTY if self.by_hand else _MEMBER).match(raw.strip())
            return (found.group(1).strip() or found.group(2), found.group(2)) if found else ("", "")
        people = [(name.strip(), addr.strip().lower()) for name, addr in getaddresses([raw]) if addr]
        if not people:
            return "", ""
        name, addr = people[0]
        return name or addr, addr

    def people(self, messages: Sequence[ThreadMessage]) -> list[str]:
        """The addresses a conversation names (none on Slack: it names members, not addresses)."""
        if not self.email:
            return []
        return [addr for m in messages for _, addr in getaddresses([m.sender, m.to]) if addr]

    def names(self, messages: Sequence[ThreadMessage]) -> list[str]:
        if not self.email:
            return [n for n in (self.party(m.sender)[0] for m in messages) if n]
        return [name for m in messages for name, _ in getaddresses([m.sender, m.to]) if name]

    def recipient(self, to: str) -> str:
        """What the claims functions check as the recipient: the address on email; on Slack nothing,
        since the conversation is the one the person picked."""
        return to if self.email else ""

    def in_thread(self, messages: Sequence[ThreadMessage], key: str) -> dict[str, str] | None:
        """The message of the conversation that carries this idempotency key, as a sent reference."""
        wanted = gmail.key_message_id(key) if self.kind == "gmail" else ""
        for message in messages:
            if message.key == key or (wanted and message.message_id == wanted):
                return {"id": message.id}
        return None

    def a_twins(self, message: ThreadMessage) -> bool:
        """A message a twin sent, alone or signed: it carries a send's key (ADR 0035)."""
        if message.key:
            return True
        return self.kind == "gmail" and message.message_id.endswith(f"@{gmail.KEY_DOMAIN}>")

    def find_sent(
        self, daemon: Daemon, key: str, to: str, *, thread: str = "", text: str = "", since: str = ""
    ) -> dict[str, str] | None:
        """The send carrying this key where this line keeps sends; ServiceError when it cannot be
        asked."""
        service = daemon.connectors.service(self.kind)
        if self.kind == "slack":
            return service.find_sent(key, to, thread=thread or to, text=text, since=since)
        return service.find_sent(key, to)

    def params(
        self, *, to: str, subject: str, body: str, key: str, thread: str, answered: str, answered_mid: str
    ) -> dict[str, Any]:
        """A send's parameters: a reply goes in the conversation it answers (Gmail's thread with its
        In-Reply-To, Outlook's reply to the message, Slack's conversation or thread)."""
        if not self.email:
            return {"conversation": to, "text": body, "idempotency_key": key}
        params: dict[str, Any] = {"to": [to], "subject": subject, "body": body, "idempotency_key": key}
        if self.kind == "gmail":
            if thread:
                params["thread_id"] = thread
            if _MESSAGE_ID.fullmatch(answered_mid):
                params["in_reply_to"] = answered_mid
        elif answered:
            params["reply_to"] = answered
        return params


def _render_chat(messages: Sequence[ThreadMessage]) -> str:
    return "\n\n".join(f"from: {m.sender.split(' <')[0]}\nat: {m.date}\n\n{m.text.strip()}" for m in messages)


LINES: dict[str, Line] = {
    "gmail": Line(
        "gmail",
        "Gmail",
        "email",
        "your Sent mail",
        "sign in with Google again first",
        "send_mail",
        gmail.render_thread,
    ),
    "outlook": Line(
        "outlook",
        "Outlook",
        "email",
        "your Sent Items",
        "sign in with Microsoft again first",
        "send_mail",
        outlook.render_thread,
    ),
    "slack": Line(
        "slack",
        "Slack",
        "chat",
        "the conversation",
        "paste your Slack key again first",
        "send_message",
        slack.render_thread,
    ),
    "whatsapp": Line(
        "whatsapp",
        "WhatsApp",
        "chat",
        "the chat you export next",
        "drop in the chat's export again first",
        "",
        _render_chat,
        by_hand=True,
    ),
}
GMAIL = LINES["gmail"]


def line(kind: str) -> Line:
    return LINES.get(kind, GMAIL)


def of(mission: dict[str, Any]) -> Line:
    """The line a mission speaks on (one made before there was more than Gmail is on Gmail)."""
    return line(str(mission.get("channel") or "gmail"))


def kinds() -> tuple[ConnectorKind, ...]:
    return cast("tuple[ConnectorKind, ...]", tuple(LINES))
