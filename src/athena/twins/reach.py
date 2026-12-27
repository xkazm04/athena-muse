"""What a twin reads and writes through the connected accounts (ADR 0008).

Reads go through the vault's one door (`Vault.request`), which attaches the credential and holds the
hosts; their structure is parsed here with the providers' own helpers. Text a model will read is
fenced by the caller. Writes (the practice page) go through the Notion service, so the writes switch
and the allow-list hold as for every other write.

Sent mail is listed with a short excerpt and a word count; the whole body is read again only for the
one engine call that learns the voice, and never stored. Outlook's Sent Items and the person's own
Slack messages are listed the same way (ADR 0097), each marked with where it was written.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import getaddresses, parsedate_to_datetime
from typing import Any
from urllib.parse import quote

from athena.connectors.part import LABELS, Connectors
from athena.connectors.providers import gmail, notion, outlook, slack
from athena.connectors.providers.thread import Request, ThreadMessage
from athena.connectors.vault import NeedsReauth, VaultError
from athena.contracts import SAMPLES_MAX, ConnectorKind

EXCERPT_MAX = 200  # the most of a mail's text the twin keeps: what the samples slip shows
PAGES_MAX = 20
# Where somebody else's words begin in a mail. A quoted line says so itself. Over a quotation mail programs
# write a dashed line, a block of headers (Outlook), one sentence (Apple Mail) or "On Monday, Ann wrote:",
# which a program may break in two. The words are those of the languages most of them are written in.
_DASHED = re.compile(r"-{2,} ?Original Message ?-{2,}|-{3,} ?[^\s-].{2,60}[^\s-] ?-{3,}")
_HANDED_ON = re.compile(
    "(?:Begin forwarded message|Anfang der weitergeleiteten Nachricht|Début du message réexpédié|"
    "Inicio del mensaje reenviado|Inizio messaggio inoltrato|Začátek přeposlané zprávy) ?:"
)
_FROM = re.compile("(?:From|Von|De|Da|Van|Od|Fra|Från|От|من) ?:")
_SUBJECT = re.compile(
    "(?:Subject|Betreff|Objet|Asunto|Oggetto|Assunto|Onderwerp|Předmět|Predmet|Temat|Emne|Ämne|Тема|"
    "الموضوع) ?:"
)
_HEADERS = 8  # lines between the two at most: the day, to whom, a copy
_LABEL = re.compile(r"[^:]{1,24}:")
_WROTE = re.compile(
    r"(?<!\w)(?:wrote|schrieb|écrit|escribió|scritto|escreveu|schreef|skrev|nap[ií]?sal(?:a|\(a\))?|pisze|"
    r"napisał(?:a|\(a\))?|пишет|написала?|كتبت?)(?!\w)"
)
_DAY_OR_ADDRESS = re.compile(r"[\d@]")
# What a phone or a mail program signs with is not the person's either.
_DEVICE = re.compile(
    "Sent from (?:my|Mail for|Outlook for) .{2,40}|Get Outlook for .{2,30}|Von meinem .{2,30} gesendet|"
    "Envoyé de mon .{2,30}|Enviado desde mi .{2,30}|Inviato da(?:l mio)? .{2,30}|Odesláno z.{2,30}|"
    "Wysłane z .{2,30}"
)
_FORWARD = re.compile(r"^\s*(fwd?|fw)\s*:", re.I)
_CREATED = re.compile(r"created page ([0-9a-f]{32})")
_PERSONAL = re.compile(r"\b(journal|diary|personal|private)\b", re.I)


class Unreachable(Exception):
    """A read or write that could not be made. The message is plain words, safe to show."""


@dataclass(frozen=True)
class SentMail:
    id: str
    to: str  # the first recipient's name, else their address
    subject: str
    date: str  # ISO date
    words: int
    excerpt: str
    forward: bool
    recipients: int
    outside: bool  # written to someone outside the account's own domain
    channel: ConnectorKind = "gmail"
    where: str = ""  # on Slack: direct, group or channel


@dataclass(frozen=True)
class Page:
    id: str
    title: str
    kind: str  # "page" or "database"
    personal: bool


def _request(connectors: Connectors, kind: ConnectorKind, method: str, url: str, body: Any = None) -> Any:
    """One read through the vault; anything but an answer is `Unreachable`, in plain words."""
    label = LABELS.get(kind, kind)
    if connectors.connection(kind)["status"] != "connected":
        raise Unreachable(f"{label} is not connected.")
    try:
        status, answer = connectors.vault.request(kind, method, url, body)
    except NeedsReauth:
        raise Unreachable(f"{label} needs you to sign in again.") from None
    except VaultError:
        raise Unreachable(f"{label} could not be reached. Try again in a moment.") from None
    if status >= 300:
        raise Unreachable(f"{label} turned the request away (it answered {status}).")
    return answer


def own_words(text: str) -> str:
    """The words of the one who wrote a mail: everything above the first line that is somebody else's, however
    their mail program marks it. What no program marked cannot be told apart."""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").replace("\xa0", " ").split("\n")
    for i, line in enumerate(lines):
        theirs = _theirs(lines, i, line.strip())
        if theirs is not None:
            lines = lines[:theirs]
            break
    return "\n".join(lines).strip()


def _theirs(lines: list[str], i: int, line: str) -> int | None:
    """The line from which on nothing is the writer's any more, when this one tells."""
    if line.startswith(">"):
        above = next((k for k in range(i - 1, -1, -1) if lines[k].strip()), None)
        return i if above is None or not lines[above].rstrip().endswith(":") else _sentence(lines, above)
    if line.endswith(":") and _WROTE.search(line[-160:]):
        start = _sentence(lines, i)
        if line.startswith("On ") or _DAY_OR_ADDRESS.search(line + lines[start]):
            return start
    after = [lines[k].strip().lstrip("*_ ") for k in range(i + 1, min(i + 2 + _HEADERS, len(lines)))]
    if line.count("_") >= 20 and not line.strip("_ ") and after and _LABEL.match(after[0]):
        return i
    if _FROM.match(line.lstrip("*_ ")):
        block = after[: after.index("")] if "" in after else after
        if any(_SUBJECT.match(x) for x in block):
            return i
    return i if _DASHED.fullmatch(line) or _HANDED_ON.match(line) or _DEVICE.fullmatch(line) else None


def _sentence(lines: list[str], i: int) -> int:
    """Where "On Monday, Ann wrote:" begins: a mail program breaks a long one, always after a word."""
    before = lines[i - 1].strip() if i else ""
    broken = len(before) >= 30 and before[-1] not in ".!?:" and _DAY_OR_ADDRESS.search(before)
    return i - 1 if broken else i


def excerpt(text: str, limit: int = EXCERPT_MAX) -> str:
    flat = " ".join(text.split())
    if len(flat) <= limit:
        return flat
    return flat[: limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:.-") + "…"


def _date(raw: str, internal: Any) -> str:
    try:
        return parsedate_to_datetime(raw).date().isoformat()
    except (TypeError, ValueError, IndexError):
        pass
    try:
        return datetime.fromtimestamp(int(internal) / 1000, UTC).date().isoformat()
    except (TypeError, ValueError, OverflowError):
        return ""


def _domain(address: str) -> str:
    return address.rsplit("@", 1)[-1].lower() if "@" in address else ""


def _message(connectors: Connectors, message_id: str) -> Any:
    safe = quote(gmail.gmail_id(message_id, "message"), safe="")
    return _request(connectors, "gmail", "GET", f"{gmail.API}/messages/{safe}?format=full")


def sent_mail(connectors: Connectors, limit: int = SAMPLES_MAX) -> list[SentMail]:
    """The person's newest sent mail, up to `limit`, with only what the slip shows."""
    account = connectors.connection("gmail").get("account", "")
    listed = _request(
        connectors, "gmail", "GET", f"{gmail.API}/messages?q={quote('in:sent')}&maxResults={limit}"
    )
    out: list[SentMail] = []
    for message_id in gmail.parse_message_ids(listed)[:limit]:
        try:
            body = _message(connectors, message_id)
        except (Unreachable, ValueError):
            continue
        meta = gmail.parse_metadata(body)
        people = [(name, addr) for name, addr in getaddresses([meta.get("to", "")]) if addr]
        first_name, first_addr = people[0] if people else ("", meta.get("to", ""))
        words = own_words(gmail.extract_text(body))
        out.append(
            SentMail(
                id=message_id,
                to=(first_name or first_addr).strip() or "(no one)",
                subject=meta.get("subject", "(no subject)") or "(no subject)",
                date=_date(
                    meta.get("date", ""), body.get("internalDate") if isinstance(body, dict) else None
                ),
                words=len(words.split()),
                excerpt=excerpt(words),
                forward=bool(_FORWARD.match(meta.get("subject", ""))),
                recipients=len(people),
                outside=all(_domain(a) != _domain(account) for _, a in people) if account else True,
            )
        )
    return out


def mail_text(connectors: Connectors, message_id: str, kind: ConnectorKind = "gmail") -> str:
    """One sent message's own words, whole, for the engine call that learns the voice. Never stored."""
    if kind == "outlook":
        found = _read(connectors, "outlook", lambda r: outlook.read_one(r, message_id))
        if found is None:
            raise Unreachable("Outlook no longer has that message.")
        return own_words(found.text)
    if kind == "slack":
        return _read(connectors, "slack", lambda r: slack.read_one(r, message_id))
    return own_words(gmail.extract_text(_message(connectors, message_id)))


def _read[T](connectors: Connectors, kind: ConnectorKind, read: Callable[[Request], tuple[int, T]]) -> T:
    """One structured read through a provider's helper; anything but an answer is `Unreachable`."""
    label = LABELS.get(kind, kind)
    if connectors.connection(kind)["status"] != "connected":
        raise Unreachable(f"{label} is not connected.")

    def request(method: str, url: str, body: Any) -> tuple[int, Any]:
        return connectors.vault.request(kind, method, url, body)

    try:
        status, found = read(request)
    except NeedsReauth:
        raise Unreachable(f"{label} needs you to sign in again.") from None
    except VaultError:
        raise Unreachable(f"{label} could not be reached. Try again in a moment.") from None
    except ValueError as e:
        raise Unreachable(f"{label} could not read that: {e}") from None
    if status >= 300:
        raise Unreachable(f"{label} turned the request away (it answered {status}).")
    return found


def sent_on(connectors: Connectors, kind: ConnectorKind, limit: int = SAMPLES_MAX) -> list[SentMail]:
    """The person's newest messages sent on one line (Gmail, Outlook, Slack), up to `limit`, with only
    what the slip shows."""
    if kind == "outlook":
        account = connectors.connection("outlook").get("account", "")
        sent = _read(connectors, "outlook", lambda r: outlook.sent_mail(r, limit))
        return [_outlook_sample(m, account) for m in sent[:limit]]
    if kind == "slack":
        me = connectors.vault.record("slack").account
        said = _read(connectors, "slack", lambda r: slack.sent_messages(r, me, limit))
        return [_slack_sample(m, where) for m, where in said[:limit]]
    return sent_mail(connectors, limit)


def _outlook_sample(message: ThreadMessage, account: str) -> SentMail:
    people = [(name, addr) for name, addr in getaddresses([message.to]) if addr]
    first_name, first_addr = people[0] if people else ("", message.to)
    words = own_words(message.text)
    return SentMail(
        id=message.id,
        to=(first_name or first_addr).strip() or "(no one)",
        subject=message.subject or "(no subject)",
        date=message.date[:10],
        words=len(words.split()),
        excerpt=excerpt(words),
        forward=bool(_FORWARD.match(message.subject)),
        recipients=len(people),
        outside=all(_domain(a) != _domain(account) for _, a in people) if account else True,
        channel="outlook",
    )


_WHERE = {"direct": "A direct message", "group": "A group message", "channel": "A channel"}


def _slack_sample(message: ThreadMessage, where: str) -> SentMail:
    words = " ".join(message.text.split())
    to = f"#{message.to}" if where == "channel" and message.to else _WHERE.get(where, "A message")
    return SentMail(
        id=message.id,
        to=to,
        subject="Slack message",
        date=message.date[:10],
        words=len(words.split()),
        excerpt=excerpt(words),
        forward=False,
        recipients=1 if where == "direct" else 2,
        outside=True,
        channel="slack",
        where=where,
    )


def pages(connectors: Connectors, limit: int = PAGES_MAX) -> list[Page]:
    """The Notion pages and databases shared with Athena, as Notion lists them."""
    found = _request(connectors, "notion", "POST", f"{notion.API}/search", {"query": "", "page_size": limit})
    out: list[Page] = []
    results = found.get("results", []) if isinstance(found, dict) else []
    for item in results[:limit]:
        if not isinstance(item, dict):
            continue
        try:
            page_id = notion.normalize_id(str(item.get("id", "")))
        except ValueError:
            continue
        title = " ".join(notion.title_of(item).split()) or "(untitled)"
        kind = "database" if item.get("object") == "database" else "page"
        out.append(Page(page_id, title, kind, bool(_PERSONAL.search(title))))
    return out


_LINE_BLOCKS = frozenset({"paragraph", "bulleted_list_item", "numbered_list_item", "to_do"})


def page_lines(connectors: Connectors, page_id: str) -> list[tuple[str, str]]:
    """A Notion page's lines of text, top to bottom, each with its block id: paragraphs, list items and
    to-dos not yet ticked (headings and everything else are not lines a person writes a task on).
    Untrusted text. Notion's first page of blocks is read: the newest lines go on top or are few."""
    safe = quote(notion.normalize_id(page_id), safe="")
    url = f"{notion.API}/blocks/{safe}/children?page_size={notion.CHILDREN_PAGE}"
    found = _request(connectors, "notion", "GET", url)
    out: list[tuple[str, str]] = []
    for block in found.get("results", []) if isinstance(found, dict) else []:
        if not isinstance(block, dict) or block.get("type") not in _LINE_BLOCKS:
            continue
        payload = block.get(block["type"])
        if not isinstance(payload, dict) or (block["type"] == "to_do" and payload.get("checked")):
            continue  # a ticked to-do is done
        text = notion.rich_text(payload.get("rich_text"))
        if " ".join(text.split()):
            out.append((str(block.get("id", "")), " ".join(text.split())))
    return out


# --- the practice page ------------------------------------------------------------------------------


def open_practice(connectors: Connectors, parent: str, title: str) -> str:
    """Creates the practice page under `parent` and answers its id. Turns Notion's writes on and lets
    the two pages onto its allow-list: a practice page is the twin's own scope there."""
    vault = connectors.vault
    allowed = list(vault.record("notion").allowlist)
    vault.set_allowlist("notion", [*allowed, parent])
    connectors.set_writes("notion", True)
    result = connectors.service("notion").call("create_page", {"parent_page_id": parent, "title": title})
    found = _CREATED.search(result.output.replace("-", "")) if result.ok else None
    if found is None:
        raise Unreachable("Notion would not make the practice page.")
    page_id = found.group(1)
    vault.set_allowlist("notion", [*allowed, parent, page_id])
    return page_id


def append(connectors: Connectors, page_id: str, text: str) -> None:
    result = connectors.service("notion").call("append_to_page", {"page_id": page_id, "text": text[:4000]})
    if not result.ok:
        raise Unreachable("Notion would not take the next line of the practice page.")
