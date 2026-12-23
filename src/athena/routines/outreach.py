"""The outreach routine (business Phase 2): an offer drafted to each creator of a kept track not yet asked.

A creator is eligible when one of their tracks has the verdict keep, and they were never written to
(ADR NEXT-s): no `thread` record, no `agreement` record, and no `twin_send_web` card of theirs that
is waiting, was sent or may have been. A declined offer rests until the person keeps another song of
theirs. Every record and card is looked at, not one page of them.

The channel is the most direct one the creator record allows: mail when it has an email address, else
a bio message when it has bio links, else a comment on the kept track. A creator the twin cannot
reach on it is named and passed over; when none can be reached the run is skipped `no_channel`. Each
offer is drafted in the project's twin's voice as a card the person signs; at most one per creator
and five per run.
"""

from __future__ import annotations

from typing import Any

from athena.contracts import ChannelKind, RecordItem
from athena.errors import ApiError
from athena.records.kinds import normalise_ref
from athena.routines import pages
from athena.routines.context import RunContext, Skip
from athena.twins import web

PER_RUN = 5
NAMED = 3  # creators named in a note; the rest are counted
NAME_SHOWN = 40  # of a creator's name (their page's words) in a note
WORDS: dict[ChannelKind, str] = {"mail_web": "business mail", "bio": "bio link", "comment": "comment"}

#: The project's web cards with what their receipts say: whether anything went or may have (`went`),
#: or a send surely did not (`failed`).
CARDS = (
    "SELECT c.state, c.resolved, json_extract(c.args, '$.creator_key') AS who,"
    " json_extract(c.args, '$.purpose') AS purpose,"
    " SUM(r.outcome IN ('ok', 'unknown')) AS went, SUM(r.outcome = 'failed') AS failed"
    " FROM cards c LEFT JOIN receipts r ON r.card_id = c.id AND r.space_id = c.space_id"
    " WHERE c.space_id = ? AND c.action = 'twin_send_web' GROUP BY c.id"
)
FIRST_KEPT = (
    "SELECT MIN(created) AS at FROM records WHERE space_id = ? AND kind = 'track' AND key = ?"
    " AND json_extract(body, '$.verdict') = 'keep'"
)


def channel_for(creator: dict[str, Any]) -> ChannelKind:
    """Mail when they have an email address, else a bio message, else a comment on the track."""
    if creator.get("emails"):
        return "mail_web"
    if creator.get("bio_links"):
        return "bio"
    return "comment"


def run(ctx: RunContext) -> None:
    records = ctx.daemon.records
    space = ctx.space_id
    asked = {normalise_ref(str(r["body"].get("creator_key", ""))) for r in records.every(space, "thread")}
    asked |= {normalise_ref(str(r["body"].get("creator_key", ""))) for r in records.every(space, "agreement")}
    written, declined = _cards(ctx)
    asked |= written
    creators = {r["key"]: r["body"] for r in records.every(space, "creator")}

    picked: dict[str, RecordItem] = {}  # creator key -> their newest kept track
    for track in records.every(space, "track"):
        if track["body"].get("verdict") != "keep":
            continue
        who = normalise_ref(str(track["body"].get("creator_key", "")))
        if not who or who in asked or who in picked:
            continue
        # A declined offer rests until a song of theirs is kept that was not kept when it was declined.
        if who in declined and _first_kept(ctx, track["key"]) <= declined[who]:
            continue
        picked[who] = track
    if not picked:
        raise Skip("nothing_to_do", "no creator of a kept track needs an offer now")

    ctx.found = len(picked)
    basics = _basics(ctx)
    drafted = 0
    silent: list[tuple[str, ChannelKind]] = []  # the twin does not speak on their channel
    bare: list[tuple[str, ChannelKind]] = []  # they have nothing to be reached on
    for who, track in picked.items():
        if drafted == PER_RUN:
            break
        creator = creators.get(who) or {"channel_url": who}
        channel = channel_for(creator)
        name = str(creator.get("name") or who)[:NAME_SHOWN]
        try:
            card = ctx.draft(channel, who, "offer", context=_context(creator, track, channel, basics))
        except web.NoChannel:
            silent.append((name, channel))
            continue
        except web.Unreachable:
            bare.append((name, channel))
            continue
        if card is None:
            raise Skip("no_twin", "set up the project's twin to draft offers")
        drafted += 1
    if not drafted:
        raise Skip("no_channel", _unreached(silent, bare))
    ctx.note = f"Drafted {pages.plural(drafted, 'offer')} for the person to sign."
    waiting = len(picked) - drafted - len(silent) - len(bare)
    if waiting:
        ctx.note += f" {pages.plural(waiting, 'more creator')} wait for the next run."
    if silent or bare:
        ctx.note += f" {_unreached(silent, bare)}"


def _cards(ctx: RunContext) -> tuple[set[str], dict[str, str]]:
    """(who has been written to or has an offer waiting, who declined an offer and when) from the
    project's web cards and their receipts, however many and however old.

    A card was sent when a receipt says it went or may have gone, or when it is signed and no receipt
    says it did not. A waiting card is the offer itself, to sign again after a failed send. A card set
    aside with nothing gone leaves them to be offered."""
    written: set[str] = set()
    declined: dict[str, str] = {}
    for row in ctx.daemon.store.query(CARDS, (ctx.space_id,)):
        who = normalise_ref(str(row["who"] or ""))
        if row["went"] or row["state"] == "waiting" or (row["state"] == "approved" and not row["failed"]):
            written.add(who)
        elif row["state"] == "declined" and row["purpose"] != "reply":
            declined[who] = max(declined.get(who, ""), str(row["resolved"] or ""))
    return written, declined


def _first_kept(ctx: RunContext, track_key: str) -> str:
    """When the person first kept this track."""
    found = ctx.daemon.store.query(FIRST_KEPT, (ctx.space_id, track_key))
    return str(found[0]["at"] or "")


def _unreached(silent: list[tuple[str, ChannelKind]], bare: list[tuple[str, ChannelKind]]) -> str:
    """Who was passed over and, for the twin's channels, what to add."""
    parts: list[str] = []
    if silent:
        add = sorted({WORDS[c] for _, c in silent})
        parts.append(f"The twin cannot reach {_names(silent)}: add {' and '.join(add)} to its channels.")
    if bare:
        parts.append(f"Nothing is kept to reach {_names(bare)} on.")
    return " ".join(parts)


def _names(who: list[tuple[str, ChannelKind]]) -> str:
    said = ", ".join(f"{name} ({WORDS[channel]})" for name, channel in who[:NAMED])
    return f"{said} and {len(who) - NAMED} more" if len(who) > NAMED else said


def _basics(ctx: RunContext) -> str:
    try:
        space = ctx.daemon.spaces.get(ctx.space_id)
    except ApiError:
        return ""
    brief = str(space.get("brief") or "").strip()
    return f"Our channel: {space['name']}." + (f" {brief}" if brief else "")


def _context(creator: dict[str, Any], track: RecordItem, channel: ChannelKind, basics: str) -> str:
    body = track["body"]
    lines = [
        f'Their song: "{body.get("title", "")}" at {body.get("url", track["key"])}.',
        f"The creator: {creator.get('name', 'unnamed')} ({creator['channel_url']}).",
    ]
    if channel == "mail_web":
        lines.append(f"Write to: {', '.join(creator.get('emails') or [])}.")
    elif channel == "bio":
        lines.append(f"Their bio links: {', '.join(creator.get('bio_links') or [])}.")
    else:
        lines.append(f"Post as a comment under the song at {body.get('url', track['key'])}.")
    if basics:
        lines.append(basics)
    return "\n".join(lines)
