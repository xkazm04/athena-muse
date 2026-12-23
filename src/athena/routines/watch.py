"""The watch routine (business Phase 2): every followed creator's uploads, kept as new tracks.

For each creator the project follows it reads `<channel>/videos` in her browser, asks one tool-less
model call for the uploads on that page, and keeps each upload it has not kept before as a `track`
(found now, by that creator). A track already kept is left alone, so finding it again appends nothing
and never touches the person's verdict.

A run starts with the creators read longest ago, so a ceiling never keeps the last of them unread. A
page that is signed out, unreadable or answered in the wrong shape is one unread page and the rest go
on; the run ends partial, saying which and why. When every page asked to sign in, the run is skipped
`signed_out`. A spending limit or a stopped engine ends the run.
"""

from __future__ import annotations

from urllib.parse import urljoin

from athena.errors import ApiError
from athena.records.kinds import normalise_url
from athena.routines import marks, pages
from athena.routines.context import Partial, RunContext, Skip

TASK = (
    "You read a creator's videos page and list the uploads it shows. Answer "
    '{"tracks": [{"url": "...", "title": "...", "published": "YYYY-MM-DD"}]}: one entry per upload, '
    "its address as the page links it, its title as shown, and published only when the page shows a "
    "date (omit it otherwise; never guess). No upload on the page: an empty list."
)


NAMED = 3  # pages named for one reason; the rest are counted
NAME_SHOWN = 40  # of a creator's name (their page's words) in a note


def videos_url(channel_url: str) -> str:
    return channel_url.rstrip("/") + "/videos"


def run(ctx: RunContext) -> None:
    creators = [
        c["body"] for c in ctx.daemon.records.every(ctx.space_id, "creator") if c["body"].get("followed")
    ]
    if not creators:
        raise Skip("nothing_to_do", "no creator is followed yet")
    ctx.of = len(creators)
    # Read longest ago first (never read before them all), so under any ceiling all come in turn.
    turns = marks.stamps(ctx.daemon, ctx.space_id)
    creators.sort(key=lambda c: turns.get(_turn(str(c["channel_url"])), ""))
    last = max((turns.get(_turn(str(c["channel_url"])), "") for c in creators), default="")
    turn = int(last or 0)
    failed: list[tuple[str, str, str]] = []  # (who, the skip reason or "", why)
    new = 0
    for creator in creators:
        channel = str(creator["channel_url"])
        name = str(creator.get("name") or channel)[:NAME_SHOWN]
        try:
            page = pages.checked(ctx.read(videos_url(channel)))
            answer = ctx.extract(
                pages.system(TASK), f"The creator: {name}.\n\n{pages.fenced(page)}", "tracks"
            )
        except Skip as e:
            if e.reason != "signed_out":
                raise
            failed.append((name, e.reason, e.note or "it asked to sign in again"))
        except Partial as e:
            failed.append((name, "", str(e)))
        else:
            for upload in pages.items(answer, "tracks"):
                ctx.found += 1
                if _keep(ctx, page.url, channel, upload):
                    new += 1
        turn += 1
        marks.mark(ctx.daemon, ctx.space_id, _turn(channel), f"{turn:012d}")
    ctx.note = (
        f"Read {len(creators) - len(failed)} of {pages.plural(len(creators), 'followed creator')}: "
        f"{pages.plural(ctx.found, 'upload')} seen, {pages.plural(new, 'new track')}."
    )
    if not failed:
        return
    if len(failed) == len(creators) and {reason for _, reason, _ in failed} == {"signed_out"}:
        raise Skip("signed_out", failed[0][2])
    raise Partial(_unread(failed))


def _turn(channel_url: str) -> str:
    return marks.digest_of("watch-read", channel_url)


def _unread(failed: list[tuple[str, str, str]]) -> str:
    """Which pages could not be read, told together by why."""
    by_why: dict[str, list[str]] = {}
    for name, reason, why in failed:
        by_why.setdefault("signed out: " + why if reason else why, []).append(name)
    said = []
    for why, names in by_why.items():
        who = ", ".join(names[:NAMED])
        if len(names) > NAMED:
            who += f" and {len(names) - NAMED} more"
        said.append(f"{who} ({why.rstrip('.')})")
    return f"{pages.plural(len(failed), 'creator page')} could not be read: {'; '.join(said)}."


def _keep(ctx: RunContext, page_url: str, creator_key: str, upload: dict[str, object]) -> bool:
    """Keeps one upload as a new track; False when it is known already or not a usable upload."""
    raw = pages.text(upload.get("url"))
    title = pages.text(upload.get("title"))
    if not raw or not title:
        return False
    try:
        url = normalise_url(urljoin(page_url, raw))
    except ApiError:
        return False
    if ctx.daemon.records.latest(ctx.space_id, "track", url):
        return False  # known: the key dedups by address, and a known track appends nothing
    body = {"url": url, "title": title, "creator_key": creator_key, "found_at": pages.iso(pages.now())}
    return ctx.put("track", body) is not None
