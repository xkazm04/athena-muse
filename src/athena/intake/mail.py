"""A mail kept as a file: who, when, its words, and each thing attached to it (ADR NEXT-in)."""

from __future__ import annotations

import re
from email import policy
from email.message import EmailMessage, MIMEPart
from email.parser import BytesParser
from pathlib import Path

from athena.intake import text
from athena.intake.parts import Sink, Unreadable

#: A mail in a mail in a mail; deeper than this nobody sent it to be read.
DEPTH_MAX = 3
ATTACHED_MAX = 100
_HEAD = ("From", "To", "Cc", "Date", "Subject")


def read(path: Path, out: Sink, depth: int) -> None:
    with path.open("rb") as f:
        message = BytesParser(EmailMessage, policy=policy.default).parse(f)
    read_message(message, out, depth)


def read_message(message: EmailMessage, out: Sink, depth: int) -> None:
    from athena.intake.kinds import any_bytes

    seen = False
    for name in _HEAD:
        try:
            value = str(message.get(name, "") or "")
        except Exception:  # a head no rule of mail allows; the standard library raises many kinds
            out.unread("files.unread.head", head=name)
            continue
        seen = seen or bool(value)
        out.part(f"h.{name.lower()}", {"aside": "head", "head": name}, f"{name}: {value}" if value else "")
    if not seen:
        raise Unreadable("files.unread.damaged")
    body = message.get_body(preferencelist=("plain", "html"))
    if body is not None:
        words, guessed = _words(body)
        if body.get_content_type() == "text/html":
            words = text.of_page(words)
        else:
            designed = message.get_body(preferencelist=("html",))
            if designed is not None:
                more, unsure = _words(designed)
                words, guessed = _with(words, text.of_page(more)), guessed or unsure
        text.plain(words, out)
        if guessed:
            out.unread("files.unread.letters")
    for n, part in enumerate(message.iter_attachments(), 1):
        if n > ATTACHED_MAX:
            out.unread("files.unread.attached_after", read=ATTACHED_MAX)
            break
        name = str(part.get_filename() or f"{n}")
        if depth >= DEPTH_MAX:
            out.unread("files.unread.deep", name=name)
            continue
        if part.get_content_type() == "message/rfc822":
            inner = part.get_content()
            subject = str(inner.get("Subject", "") or name)
            with out.inside(f"a{n}", subject):
                _held(inner, out, depth + 1)
            continue
        data = part.get_payload(decode=True)
        if isinstance(data, bytes) and data:
            with out.inside(f"a{n}", name):
                any_bytes(data, name, out, depth + 1)


def _with(words: str, designed: str) -> str:
    """The plain words of a mail, then what only its designed form says: many a plain form is no more than
    "open this in a browser"."""

    def bare(line: str) -> str:
        return f" {' '.join(re.findall(r'[^\W_]+', line.lower()))} "

    said = bare(words)
    more = [line for line in designed.splitlines() if bare(line).strip() and bare(line) not in said]
    return "\n".join([words.rstrip(), *more]) if more else words


def _held(message: EmailMessage, out: Sink, depth: int) -> None:
    try:
        read_message(message, out, depth)
    except Unreadable as e:
        out.unread(e.code, **e.values)


def _words(body: MIMEPart) -> tuple[str, bool]:
    data = body.get_payload(decode=True)
    if not isinstance(data, bytes):
        return str(body.get_payload()), False
    charset = body.get_content_charset()
    if charset:
        try:
            return data.decode(charset), False
        except (LookupError, UnicodeDecodeError):
            return text.decoded(data)[0], True
    return text.decoded(data)
