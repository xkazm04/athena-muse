"""What every channel a twin speaks on reads and refuses alike (ADR 0008, ADR 0097).

A conversation is a list of `ThreadMessage`, oldest first, whichever service it came from: Gmail and
Outlook fill it from mail headers, Slack from a channel's messages, WhatsApp from a chat the person
exported. `SubjectRefused` is a message the service cannot carry, raised before any request is made.
`Request` is the vault's one door, `(method, url, json_body) -> (status, decoded body)`.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

__all__ = ["Request", "SubjectRefused", "ThreadMessage"]

#: `(method, url, json_body) -> (status, decoded body)`. The vault's door.
Request = Callable[[str, str, Any], tuple[int, Any]]


class SubjectRefused(ValueError):
    """A subject, a reply header or a message the service cannot carry. Raised before any request."""


@dataclass(frozen=True)
class ThreadMessage:
    """One message of a conversation. `text` is the sender's words, untrusted: a model reads it fenced.

    `sender` and `to` read as mail headers do (`Name <address>`); on a chat, the address is the
    service's own id of the person or the conversation. `date` is RFC 2822 (mail) or ISO 8601."""

    id: str  # the service's own id of the message
    sender: str  # the From header, or `Name <member id>` on a chat
    to: str
    date: str
    subject: str
    text: str
    message_id: str  # what a reply names (mail's Message-ID, Slack's ts); "" when absent
    key: str = ""  # the idempotency key a twin's send carried; "" when absent
