"""The kind catalog: one entry per RecordKind, the body validator and the key rule.

A body is cleaned, never trusted: strings are trimmed and cut at TEXT_MAX, an empty optional string
is an absent field, unknown fields are dropped, enums and types are checked, and every address must
be http(s). An address used as a key is normalised (lower-cased scheme and host, no trailing slash),
so the same page found twice is one record. Whether a `file_id` is a row of the project's files is
the store's question (it knows the project), not this module's.

Money and units (ADR 0042): an amount is kept as `{amount, currency}` with an ISO 4217 code, and text
like `€120` is read by `athena.money`; `$` alone, or a bare number, is refused rather than assumed. A
stat may name its `unit` (a `QuantityUnit` or a currency); a stat read as money text takes its
currency as its unit.

Keys (ADR NEXT-q): a record is known by what tells it from another. A reading is its metric, its time
and what it is of (`subject`), when it names one; a request or a promise with no key of its own is who,
when and what. `older_key` is the rule before: a record kept under it goes on being revised there
(`Records.prepare`), and no kept key is rewritten.

Times (ADR 0061): a record keeps a time as it was written, and it is compared as the instant it names
(`instant`): `10:00+02:00` is earlier than `09:30Z`. A time is kept only inside the range the code
computes in, EARLIEST to LATEST in UTC: a due date is read up to a day later (a date alone is due by
the end of its day), and a calendar that ends in year 9999 has no day after 9999-12-31.
"""

from __future__ import annotations

import hashlib
import math
import re
import typing
from datetime import UTC, datetime
from typing import Any, NotRequired, TypedDict
from urllib.parse import urlsplit, urlunsplit

from athena.contracts import (
    ITEM_GROUP_MAX,
    TEXT_MAX,
    AgreementState,
    CommitmentStatus,
    EventStatus,
    FindingHolds,
    ItemDetailKind,
    QuantityUnit,
    RecordKind,
    RenderState,
    RequestStatus,
    RsvpAnswer,
    SunoPlan,
    ThreadChannel,
    TrackVerdict,
)
from athena.errors import ApiError
from athena.money import CURRENCIES, MoneyError, check_currency, parse

#: The kinds Athena may put on her own, as finds (the rest file a card).
FINDS: frozenset[RecordKind] = frozenset({"creator", "track"})

KINDS: tuple[RecordKind, ...] = typing.get_args(RecordKind)
FIGURE_MAX = 80  # a figure as its page writes it
KEY_MAX = 512  # a given key (a thread's), and any computed one
LIST_MAX = 50  # items in a list field (bio links, emails, job ids, reasons)
EMAIL_MAX = 254
_EMAIL = re.compile(r"[^@\s<>(),;:\"\[\]]+@[^@\s<>(),;:\"\[\]]+\.[^@\s<>(),;:\"\[\].]+\Z")
UNITS: tuple[QuantityUnit, ...] = typing.get_args(QuantityUnit)
#: The field that says how recent a kind's evidence is: a revision older than the one kept is stale and
#: refused (ADR 0042). A kind not here has no such field (a stat's time is in its key).
AS_OF: dict[RecordKind, str] = {"thread": "last_at"}
#: Kinds keyed by the short name their writer gives (`body["key"]`), as a conversation is; each has a
#: fallback in `key_of` when none is given.
NAMED_KEY: frozenset[RecordKind] = frozenset({"thread", "request", "commitment", "event", "note", "item"})
#: The instants a record's time may name (ADR 0061), in UTC: a day inside each end of the calendar the
#: code computes in, so a day added to a due date, or a zone read in UTC, never leaves it.
EARLIEST = datetime(1, 1, 2, tzinfo=UTC)
LATEST = datetime(9999, 12, 30, 23, 59, 59, 999999, tzinfo=UTC)


def instant(text: str) -> datetime | None:
    """An ISO 8601 time as the instant it names, in UTC: one without a zone is read as UTC, a date alone
    as the start of its day. None when it is not a time, or names one outside EARLIEST to LATEST."""
    try:
        when = datetime.fromisoformat(text.strip())
    except (AttributeError, TypeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    if not EARLIEST <= when <= LATEST:  # compared before it is moved to UTC, which could overflow
        return None
    return when.astimezone(UTC)


class KindSpec(TypedDict):
    kind: RecordKind
    description: str  # read by the report composer; generated docs come from here (one authority)
    fields: dict[str, str]  # field -> plain description, for the composer
    numeric: list[str]  # fields a block may sum, take last of or draw as a series
    computed: NotRequired[dict[str, str]]  # read-time fields a filter or a figure may use; never written


#: The overdue fields computed when a report reads requests and promises (report.compute); no one writes them.
_OVERDUE = {
    "overdue": "Computed: true when it is still open and its due time has passed",
    "days_overdue": "Computed: whole days past due, while overdue",
}

CATALOG: dict[RecordKind, KindSpec] = {
    "creator": {
        "kind": "creator",
        "description": "A music creator the channel follows or has found. Keyed by their channel address.",
        "fields": {
            "name": "The creator's name",
            "channel_url": "Their channel's address (the key)",
            "followed": "Whether the channel follows them (true or false)",
            "bio_links": "Optional: addresses from their bio",
            "emails": "Optional: their business email addresses (to match their replies)",
            "note": "Optional: a note about them",
        },
        "numeric": [],
    },
    "track": {
        "kind": "track",
        "description": "A song found on a creator's channel, with the person's verdict once given "
        "(keep, pass or later). Keyed by its address; a track without a verdict is in the queue.",
        "fields": {
            "url": "The song's address (the key)",
            "title": "The song's title",
            "creator_key": "The creator's key (their channel address)",
            "found_at": "When it was found (ISO 8601)",
            "verdict": "Optional: keep, pass or later; absent means not judged yet",
            "genre": "Optional: the genre the person gave it",
            "note": "Optional: the person's note",
            "file_id": "Optional: the project's file of its audio (fil_...)",
        },
        "numeric": [],
    },
    "thread": {
        "kind": "thread",
        "description": "A conversation with a creator: by mail on the web, a bio message or a comment. "
        "Keyed by the key it was given.",
        "fields": {
            "creator_key": "The creator's key",
            "channel": "mail_web, bio or comment",
            "last_at": "When it last moved (ISO 8601)",
            "subject": "Optional: its subject",
            "url": "Optional: its address",
            "snippet": "Optional: a line of the last message",
        },
        "numeric": [],
    },
    "agreement": {
        "kind": "agreement",
        "description": "A licence agreement with a creator: proposed, agreed or declined, with the "
        "thread it was agreed in as evidence and the creator's plan. Keyed by the creator's key.",
        "fields": {
            "creator_key": "The creator's key (the key)",
            "state": "proposed, agreed or declined",
            "thread_key": "The thread it was agreed in (the evidence)",
            "plan": "Optional: the creator's plan: free, pro, premier or unknown",
            "terms": "Optional: the terms in plain words",
            "fee": "Optional: what the licence costs, as amount and currency (an ISO code like USD)",
        },
        "numeric": ["fee"],
    },
    "file": {
        "kind": "file",
        "description": "One of the project's files kept as a record, optionally for a track. Keyed by "
        "its file id.",
        "fields": {
            "file_id": "The file's id (fil_..., the key)",
            "track_key": "Optional: the track's key",
            "caption": "Optional: words under the file where a gallery shows it",
        },
        "numeric": [],
    },
    "render": {
        "kind": "render",
        "description": "A music video made for a track: staged, running, rendered, refused or failed. "
        "Keyed by the track's key.",
        "fields": {
            "track_key": "The track's key (the key)",
            "state": "staged, running, rendered, refused or failed",
            "job_ids": "Optional: the render jobs",
            "reasons": "Optional: why it was refused or failed",
            "output_file_id": "Optional: the video's file id",
        },
        "numeric": [],
    },
    "release": {
        "kind": "release",
        "description": "A video ready to publish, with its credits. Keyed by the track's key.",
        "fields": {
            "track_key": "The track's key (the key)",
            "title": "The video's title",
            "track_url": "The original song's address",
            "creator_channel_url": "The creator's channel address",
            "genre": "The genre",
            "credits": "The credits line",
        },
        "numeric": [],
    },
    "stat": {
        "kind": "stat",
        "description": "One measurement of the channel (views, subscribers...) at the time it was read. "
        "Keyed by metric, subject and time; a series of one metric draws a trend.",
        "fields": {
            "metric": "What was measured, like views or subscribers",
            "value": "The number read",
            "measured_at": "When it was read (ISO 8601), never a claimed time",
            "unit": "Optional: what it counts (count, percent, seconds, minutes, hours, days, bytes) or "
            "the currency code of money",
            "subject": "Optional: what or whom the reading is about (a listing, a stream)",
            "lat": "Optional: where it was read, as a latitude in degrees (with lon; a map draws it there)",
            "lon": "Optional: where it was read, as a longitude in degrees (with lat)",
        },
        "numeric": ["value"],
    },
    "request": {
        "kind": "request",
        "description": "Something someone asked for, with when it arrived, when it is due and where it "
        "stands (open, done or declined). Keyed by the key it was given, else who asked, when and what.",
        "fields": {
            "asked_by": "Who asked: a name, an address or a creator's key",
            "what": "What they asked for",
            "received_at": "When it arrived (ISO 8601)",
            "status": "open, done or declined",
            "due": "Optional: when it is due (a date, or a date and time)",
            "thread_key": "Optional: the conversation it came in",
            "note": "Optional: a note",
            "after": "Optional: the keys of the requests it waits on",
        },
        "numeric": ["days_overdue"],
        "computed": _OVERDUE,
    },
    "commitment": {
        "kind": "commitment",
        "description": "Something someone promised, to whom, by when, where it was promised and where "
        "it stands (open, kept or released). Keyed by the key it was given, else who promised, when and "
        "what.",
        "fields": {
            "promised_by": "Who promised",
            "promised_to": "To whom",
            "what": "What was promised",
            "made_at": "When it was promised (ISO 8601)",
            "status": "open, kept or released",
            "source": "Where it was promised: a thread's key, an address, or a few words",
            "due": "Optional: when it is due (a date, or a date and time)",
            "note": "Optional: a note",
            "after": "Optional: the keys of the promises it waits on",
        },
        "numeric": ["days_overdue"],
        "computed": _OVERDUE,
    },
    "finding": {
        "kind": "finding",
        "description": "What one source shows for one claim: a criterion borne out in an applicant's work, "
        "a rule a frame keeps. Keyed by source and claim; an evidence matrix draws sources down and "
        "claims across.",
        "fields": {
            "claim": "The claim or criterion",
            "source": "Whom or what it comes from: a person, a frame, a document",
            "holds": "shown (in their work), said (in a CV or an interview) or missing (not covered yet)",
            "quote": "Optional: the words that show it, as written",
            "where": "Optional: where the words are: a file, an address or a few words",
            "at": "Optional: when it was found (ISO 8601)",
        },
        "numeric": [],
    },
    "event": {
        "kind": "event",
        "description": "Something on the project's calendar: when it starts and ends, where, and whether it "
        "is planned, confirmed or cancelled. Keyed by the key it was given, else its title and start.",
        "fields": {
            "title": "What it is",
            "starts_at": "When it starts (a date, or a date and time with its zone)",
            "status": "planned, confirmed or cancelled",
            "ends_at": "Optional: when it ends, never before it starts",
            "place": "Optional: where it is",
            "note": "Optional: a note",
            "files": "Optional: the project's files that belong to it (fil_...)",
        },
        "numeric": [],
    },
    "rsvp": {
        "kind": "rsvp",
        "description": "One person's answer to an event: yes, no or maybe. Keyed by the event's key, so "
        "each person has one answer to an event.",
        "fields": {
            "event_key": "The event's key (the key)",
            "answer": "yes, no or maybe",
            "note": "Optional: a note",
        },
        "numeric": [],
    },
    "note": {
        "kind": "note",
        "description": "Something written down for the project: a finding, a decision, minutes. Keyed by "
        "the key it was given, else its title.",
        "fields": {
            "title": "What it is about",
            "text": "What it says",
            "tags": "Optional: words it is found by",
            "url": "Optional: where it came from",
            "files": "Optional: the project's files that belong to it (fil_...)",
        },
        "numeric": [],
    },
    "item": {
        "kind": "item",
        "description": "One line of something the person works through or compares: a table's row, a thing "
        "to tick, a step. Keyed by the key it was given, else its list and its text.",
        "fields": {
            "list": "The table, checklist or timeline it belongs to, by name",
            "text": "The row's name, the thing to do or bring, or the step",
            "order": "Optional: its place in the list (a number)",
            "when": "Optional: when it is due or happens: a date (ISO 8601) or a few words",
            "done": "Optional: true once ticked",
            "cells": "Optional: a table row's other columns, as {column: words or a number}",
            "note": "Optional: a note",
            "group": f"Optional: a checklist line's group head, at most {ITEM_GROUP_MAX} characters",
            "cost": "Optional: a checklist line's estimated cost, a number of zero or more",
            "currency": "Optional: the currency of its cost, a code like EUR",
            "detail": "Optional: the layer composed under a checklist line: choose, plan or letter",
        },
        "numeric": [],
    },
}

#: Columns an item's `cells` holds at most, and the length of a column's name.
CELLS_MAX = 12
CELL_NAME_MAX = 40


# --- field checks ---------------------------------------------------------------------------------


def _bad(reason: str) -> ApiError:
    return ApiError("bad_request", reason)


def normalise_url(raw: str) -> str:
    """An http(s) address with its scheme and host lower-cased and no trailing slash; or ApiError."""
    text = raw.strip()
    try:
        parts = urlsplit(text)
    except ValueError:
        raise _bad(f"not a web address: {text[:80]}") from None
    scheme = parts.scheme.lower()
    if scheme not in ("http", "https") or not parts.netloc:
        raise _bad(f"an address must start with http:// or https:// ({text[:80]})")
    path = parts.path.rstrip("/")
    return urlunsplit((scheme, parts.netloc.lower(), path, parts.query, parts.fragment))


def normalise_ref(raw: str) -> str:
    """A key as a caller names it: an address is normalised as a key address is, anything else trimmed."""
    text = raw.strip()
    if text.lower().startswith(("http://", "https://")):
        try:
            return normalise_url(text)
        except ApiError:
            return text
    return text


def _text(body: dict[str, Any], name: str, *, required: bool) -> str | None:
    value = body.get(name)
    if value is None:
        if required:
            raise _bad(f"{name} is required")
        return None
    if not isinstance(value, str):
        raise _bad(f"{name} must be text")
    text = value.strip()[:TEXT_MAX]
    if not text:
        if required:
            raise _bad(f"{name} is required")
        return None
    return text


def _url(body: dict[str, Any], name: str, *, required: bool) -> str | None:
    text = _text(body, name, required=required)
    if text is None:
        return None
    try:
        return normalise_url(text)
    except ApiError as e:
        raise _bad(f"{name}: {e.reason}") from None


def _ref(body: dict[str, Any], name: str, *, required: bool) -> str | None:
    text = _text(body, name, required=required)
    if text is None:
        return None
    if len(text) > KEY_MAX:
        raise _bad(f"{name} is at most {KEY_MAX} characters")
    return normalise_ref(text)


def _when(body: dict[str, Any], name: str, *, required: bool) -> str | None:
    text = _text(body, name, required=required)
    if text is None:
        return None
    try:
        datetime.fromisoformat(text)
    except ValueError:
        raise _bad(f"{name} must be a date and time like 2026-11-01T12:00:00Z") from None
    if instant(text) is None:  # ADR 0061: a time the code cannot count from or to
        raise _bad(
            f"{name} must be a date from {EARLIEST.date().isoformat()} to {LATEST.date().isoformat()} (UTC)"
        )
    return text


def _choice(body: dict[str, Any], name: str, allowed: Any, *, required: bool) -> str | None:
    text = _text(body, name, required=required)
    if text is None:
        return None
    options = typing.get_args(allowed)
    if text not in options:
        raise _bad(f"{name} must be one of {', '.join(options)}")
    return text


def _flag(body: dict[str, Any], name: str) -> bool:
    value = body.get(name)
    if not isinstance(value, bool):
        raise _bad(f"{name} must be true or false")
    return value


def _number(body: dict[str, Any], name: str) -> float:
    value = body.get(name)
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        raise _bad(f"{name} must be a number")
    return float(value)


def _texts(body: dict[str, Any], name: str, *, urls: bool = False) -> list[str] | None:
    value = body.get(name)
    if value is None:
        return None
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise _bad(f"{name} must be a list of text")
    out: list[str] = []
    for item in value:
        text = item.strip()[:TEXT_MAX]
        if not text:
            continue
        if urls:
            try:
                text = normalise_url(text)
            except ApiError as e:
                raise _bad(f"{name}: {e.reason}") from None
        if text not in out:
            out.append(text)
    if len(out) > LIST_MAX:
        raise _bad(f"{name} holds at most {LIST_MAX} items")
    return out or None


def _emails(body: dict[str, Any], name: str) -> list[str] | None:
    """Email addresses, lower-cased and de-duplicated; a malformed one is refused by name."""
    found = _texts(body, name)
    if found is None:
        return None
    out: list[str] = []
    for item in found:
        address = item.lower()
        if len(address) > EMAIL_MAX or not _EMAIL.match(address):
            raise _bad(f"{name}: {item[:80]} is not an email address")
        if address not in out:
            out.append(address)
    return out


def _money(body: dict[str, Any], name: str, *, required: bool) -> dict[str, Any] | None:
    """`{amount, currency}` from an object of the two, or from text that names its currency (`€120`,
    `120 EUR`); `$` alone or a bare number is refused, never assumed."""
    value = body.get(name)
    if value is None:
        if required:
            raise _bad(f"{name} is required")
        return None
    try:
        if isinstance(value, dict):
            amount, currency = parse(value.get("amount"), check_currency(value.get("currency")))
        else:
            amount, currency = parse(value, None)
    except MoneyError as e:
        raise _bad(f"{name}: {e}") from None
    return {"amount": amount, "currency": currency}


def _unit(body: dict[str, Any]) -> str | None:
    text = _text(body, "unit", required=False)
    if text is None:
        return None
    if text.lower() in UNITS:
        return text.lower()
    if text.upper() in CURRENCIES:
        return text.upper()
    raise _bad(f"unit must be one of {', '.join(UNITS)}, or a currency code like USD")


def _put(out: dict[str, Any], name: str, value: Any) -> None:
    if value is not None:
        out[name] = value


def _keys(body: dict[str, Any], name: str) -> list[str] | None:
    """Keys of the same kind's records, each as a key is named (an address normalised)."""
    found = _texts(body, name)
    if found is None:
        return None
    for item in found:
        if len(item) > KEY_MAX:
            raise _bad(f"{name}: a key is at most {KEY_MAX} characters")
    return [normalise_ref(k) for k in found]


def _place(body: dict[str, Any], out: dict[str, Any]) -> None:
    """A latitude and a longitude in degrees, both or neither."""
    has = [n for n in ("lat", "lon") if body.get(n) is not None]
    if not has:
        return
    if len(has) == 1:
        raise _bad("a place needs both lat and lon")
    lat, lon = _number(body, "lat"), _number(body, "lon")
    if not -90 <= lat <= 90:
        raise _bad("lat must be between -90 and 90")
    if not -180 <= lon <= 180:
        raise _bad("lon must be between -180 and 180")
    out["lat"], out["lon"] = lat, lon


# --- the validators -------------------------------------------------------------------------------


def _creator(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "name": _text(b, "name", required=True),
        "channel_url": _url(b, "channel_url", required=True),
        "followed": _flag(b, "followed"),
    }
    _put(out, "bio_links", _texts(b, "bio_links", urls=True))
    _put(out, "emails", _emails(b, "emails"))
    _put(out, "note", _text(b, "note", required=False))
    return out


def _track(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "url": _url(b, "url", required=True),
        "title": _text(b, "title", required=True),
        "creator_key": _ref(b, "creator_key", required=True),
        "found_at": _when(b, "found_at", required=True),
    }
    _put(out, "verdict", _choice(b, "verdict", TrackVerdict, required=False))
    _put(out, "genre", _text(b, "genre", required=False))
    _put(out, "note", _text(b, "note", required=False))
    _put(out, "file_id", _ref(b, "file_id", required=False))
    return out


def _thread(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "creator_key": _ref(b, "creator_key", required=True),
        "channel": _choice(b, "channel", ThreadChannel, required=True),
        "last_at": _when(b, "last_at", required=True),
    }
    _put(out, "subject", _text(b, "subject", required=False))
    _put(out, "url", _url(b, "url", required=False))
    _put(out, "snippet", _text(b, "snippet", required=False))
    return out


def _agreement(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "creator_key": _ref(b, "creator_key", required=True),
        "state": _choice(b, "state", AgreementState, required=True),
        "thread_key": _ref(b, "thread_key", required=True),
    }
    _put(out, "plan", _choice(b, "plan", SunoPlan, required=False))
    _put(out, "terms", _text(b, "terms", required=False))
    _put(out, "fee", _money(b, "fee", required=False))
    return out


def _file(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {"file_id": _ref(b, "file_id", required=True)}
    _put(out, "track_key", _ref(b, "track_key", required=False))
    _put(out, "caption", _text(b, "caption", required=False))
    return out


def _render(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "track_key": _ref(b, "track_key", required=True),
        "state": _choice(b, "state", RenderState, required=True),
    }
    _put(out, "job_ids", _texts(b, "job_ids"))
    _put(out, "reasons", _texts(b, "reasons"))
    _put(out, "output_file_id", _ref(b, "output_file_id", required=False))
    return out


def _release(b: dict[str, Any]) -> dict[str, Any]:
    return {
        "track_key": _ref(b, "track_key", required=True),
        "title": _text(b, "title", required=True),
        "track_url": _url(b, "track_url", required=True),
        "creator_channel_url": _url(b, "creator_channel_url", required=True),
        "genre": _text(b, "genre", required=True),
        "credits": _text(b, "credits", required=True),
    }


def _stat(b: dict[str, Any]) -> dict[str, Any]:
    metric = _text(b, "metric", required=True)
    if metric is not None and ("@" in metric or len(metric) > 80):
        raise _bad("metric is a short name without @, like views")
    unit = _unit(b)
    raw = b.get("value")
    if isinstance(raw, str):  # money as printed: its currency is its unit, and must agree with one given
        if unit is not None and unit not in CURRENCIES:
            raise _bad("value must be a number")
        try:
            value, unit = parse(raw, unit)
        except MoneyError as e:
            raise _bad(f"value: {e}") from None
    else:
        value = _number(b, "value")
    out: dict[str, Any] = {
        "metric": metric,
        "value": value,
        "measured_at": _when(b, "measured_at", required=True),
    }
    _put(out, "unit", unit)
    _put(out, "subject", _text(b, "subject", required=False))
    _place(b, out)
    return out


def _request(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "asked_by": _text(b, "asked_by", required=True),
        "what": _text(b, "what", required=True),
        "received_at": _when(b, "received_at", required=True),
        "status": _choice(b, "status", RequestStatus, required=True),
    }
    _put(out, "due", _when(b, "due", required=False))
    _put(out, "thread_key", _text(b, "thread_key", required=False))
    _put(out, "note", _text(b, "note", required=False))
    _put(out, "after", _keys(b, "after"))
    return out


def _commitment(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "promised_by": _text(b, "promised_by", required=True),
        "promised_to": _text(b, "promised_to", required=True),
        "what": _text(b, "what", required=True),
        "made_at": _when(b, "made_at", required=True),
        "status": _choice(b, "status", CommitmentStatus, required=True),
        "source": _text(b, "source", required=True),
    }
    _put(out, "due", _when(b, "due", required=False))
    _put(out, "note", _text(b, "note", required=False))
    _put(out, "after", _keys(b, "after"))
    return out


def _finding(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "claim": _text(b, "claim", required=True),
        "source": _text(b, "source", required=True),
        "holds": _choice(b, "holds", FindingHolds, required=True),
    }
    _put(out, "quote", _text(b, "quote", required=False))
    _put(out, "where", _text(b, "where", required=False))
    _put(out, "at", _when(b, "at", required=False))
    return out


def _event(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "title": _text(b, "title", required=True),
        "starts_at": _when(b, "starts_at", required=True),
        "status": _choice(b, "status", EventStatus, required=True),
    }
    ends = _when(b, "ends_at", required=False)
    if ends is not None:
        start, end = instant(str(out["starts_at"])), instant(ends)
        if start is not None and end is not None and end < start:
            raise _bad("ends_at is before starts_at")
        out["ends_at"] = ends
    _put(out, "place", _text(b, "place", required=False))
    _put(out, "note", _text(b, "note", required=False))
    _put(out, "files", _texts(b, "files"))
    return out


def _rsvp(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "event_key": _ref(b, "event_key", required=True),
        "answer": _choice(b, "answer", RsvpAnswer, required=True),
    }
    _put(out, "note", _text(b, "note", required=False))
    return out


def _note(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "title": _text(b, "title", required=True),
        "text": _text(b, "text", required=True),
    }
    _put(out, "tags", _texts(b, "tags"))
    _put(out, "url", _url(b, "url", required=False))
    _put(out, "files", _texts(b, "files"))
    for name in ("figure", "figure_was"):  # a schedule's find only: what the person asked about
        figure = _text(b, name, required=False)
        _put(out, name, figure[:FIGURE_MAX] if figure else None)
    return out


def _cells(b: dict[str, Any]) -> dict[str, str | float] | None:
    value = b.get("cells")
    if value is None:
        return None
    if not isinstance(value, dict) or len(value) > CELLS_MAX:
        raise _bad(f"cells must be an object of at most {CELLS_MAX} columns")
    out: dict[str, str | float] = {}
    for name, cell in value.items():
        column = str(name).strip()
        if not column or len(column) > CELL_NAME_MAX:
            raise _bad(f"a column's name is 1 to {CELL_NAME_MAX} characters")
        if isinstance(cell, bool) or cell is None:
            continue
        if isinstance(cell, int | float):
            if math.isfinite(cell):
                out[column] = float(cell)
            continue
        text = str(cell).strip()[:TEXT_MAX]
        if text:
            out[column] = text
    return out or None


def _item(b: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "list": _text(b, "list", required=True),
        "text": _text(b, "text", required=True),
    }
    if b.get("order") is not None:
        out["order"] = _number(b, "order")
    _put(out, "when", _text(b, "when", required=False))
    if b.get("done") is not None:
        out["done"] = _flag(b, "done")
    _put(out, "cells", _cells(b))
    _put(out, "note", _text(b, "note", required=False))
    group = _text(b, "group", required=False)
    if group is not None and len(group) > ITEM_GROUP_MAX:
        raise _bad(f"group is a few words, at most {ITEM_GROUP_MAX} characters")
    _put(out, "group", group)
    # COMPOSITION.md 4: a checklist line's estimated cost, and the layer composed under it.
    if b.get("cost") is not None:
        cost = _number(b, "cost")
        if cost < 0:
            raise _bad("cost is an amount of zero or more")
        out["cost"] = cost
    currency = _text(b, "currency", required=False)
    if currency is not None:
        if currency.upper() not in CURRENCIES:
            raise _bad("currency is a code like EUR")
        out["currency"] = currency.upper()
    _put(out, "detail", _choice(b, "detail", ItemDetailKind, required=False))
    return out


_VALIDATORS = {
    "creator": _creator,
    "track": _track,
    "thread": _thread,
    "agreement": _agreement,
    "file": _file,
    "render": _render,
    "release": _release,
    "stat": _stat,
    "request": _request,
    "commitment": _commitment,
    "finding": _finding,
    "event": _event,
    "rsvp": _rsvp,
    "note": _note,
    "item": _item,
}


def no_such_kind(kind: object) -> str:
    return f"there is no record kind {str(kind)[:40]!r}; the kinds are {', '.join(KINDS)}"


def check_kind(kind: object) -> RecordKind:
    if kind not in KINDS:
        raise _bad(no_such_kind(kind))
    return kind


def validate(kind: RecordKind, body: dict[str, Any]) -> dict[str, Any]:
    """The body, cleaned, or ApiError("bad_request", <plain reason>)."""
    kind = check_kind(kind)
    if not isinstance(body, dict):
        raise _bad(f"a {kind} record's body must be an object")
    try:
        return _VALIDATORS[kind](body)
    except ApiError as e:
        raise _bad(f"a {kind} record: {e.reason}") from None


#: Who and when, the fields a request or a promise with no key of its own is known by beside its `what`.
_SAID_BY: dict[RecordKind, tuple[str, str]] = {
    "request": ("asked_by", "received_at"),
    "commitment": ("promised_by", "made_at"),
}
#: The field that tells two records of one older key apart (ADR NEXT-q).
_ABOUT: dict[RecordKind, str] = {"stat": "subject", "request": "what", "commitment": "what"}


def about(kind: RecordKind, body: dict[str, Any]) -> str:
    """What a reading is of, or what was asked or promised, as a key compares it: its spaces folded and
    its case dropped. Empty for any other kind, and for a reading that names no subject."""
    return " ".join(str(body.get(_ABOUT.get(kind, "")) or "").split()).casefold()


def _bounded(key: str) -> str:
    """A computed key that carries free words, within KEY_MAX: cut, with a digest of the whole."""
    if len(key) <= KEY_MAX:
        return key
    return f"{key[: KEY_MAX - 17]}~{hashlib.sha256(key.encode()).hexdigest()[:16]}"


def older_key(kind: RecordKind, body: dict[str, Any], qualifier: str = "") -> str | None:
    """The key this record had under the rule before ADR NEXT-q; None where the rule did not change."""
    if kind == "stat" and about(kind, body):
        key = f"{body['metric']}@{body['measured_at']}"
    elif kind in _SAID_BY and not str(body.get("key") or "").strip():
        who, when = _SAID_BY[kind]
        key = normalise_ref(f"{body[who]}@{body[when]}")
    else:
        return None
    return f"{qualifier}:{key}" if qualifier else key


def key_of(kind: RecordKind, body: dict[str, Any], qualifier: str = "") -> str:
    """The record's key under its kind's rule (track: url, stat: `<metric>@<measured_at>`, with
    `@<subject>` when it names one, ...).

    `body` is a cleaned body; a NAMED_KEY kind's key is not one of its fields and comes in
    `body["key"]` (record_put carries it), else: a thread's address when it has one, a request's
    `<asked_by>@<received_at>@<what>`, a commitment's `<promised_by>@<made_at>@<what>`, an event's
    `<title>@<starts_at>`, a note's title, an item's `<list>/<text>`.

    `qualifier`: another person's records are keyed `<qualifier>:<key>`, the qualifier being the first
    eight characters of their key's fingerprint (ADR 0066), so the same key from two people is two
    records, whatever the kind's rule; the body is never changed for it."""
    given = body.get("key") if kind in NAMED_KEY else None
    if isinstance(given, str) and given.strip() and kind != "thread":
        key = normalise_ref(given)
    elif kind in _SAID_BY:
        who, when = _SAID_BY[kind]
        key = _bounded(normalise_ref(f"{body[who]}@{body[when]}@{about(kind, body)}"))
    elif kind == "creator":
        key = str(body["channel_url"])
    elif kind == "track":
        key = str(body["url"])
    elif kind == "thread":
        given = body.get("key")
        if isinstance(given, str) and given.strip():
            key = normalise_ref(given)
        elif body.get("url"):
            key = str(body["url"])
        else:
            raise _bad("a thread record needs a key (a short name for the conversation)")
    elif kind == "agreement":
        key = str(body["creator_key"])
    elif kind == "file":
        key = str(body["file_id"])
    elif kind in ("render", "release"):
        key = str(body["track_key"])
    elif kind == "stat":
        key = f"{body['metric']}@{body['measured_at']}"
        if about(kind, body):
            key = _bounded(f"{key}@{about(kind, body)}")
    elif kind == "finding":
        key = normalise_ref(f"{body['source']}@{body['claim']}")
    elif kind == "event":
        key = f"{body['title']}@{body['starts_at']}"
    elif kind == "note":
        key = normalise_ref(str(body["title"]))
    elif kind == "rsvp":
        key = str(body["event_key"])
    elif kind == "item":
        key = normalise_ref(f"{body['list']}/{body['text']}")
    else:
        raise _bad(f"there is no record kind {kind!r}")
    if len(key) > KEY_MAX:
        raise _bad(f"a record's key is at most {KEY_MAX} characters")
    return f"{qualifier}:{key}" if qualifier else key
