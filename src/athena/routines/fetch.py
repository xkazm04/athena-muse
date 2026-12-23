"""The `fetch` routine (LIFECYCLE.md, 5): a static project's schedule.

It reads the schedule's page in her browser, on a site the project trusts, asks one tool-less model
call for the items that match what the person asked to keep, and keeps each one not found before as a
`note` tagged `found`, keyed by its address, else its title. It sends nothing and files no card. Where
part of the page was not read, the run says so.

Entries with no address and one title are told apart by their text (`_unfound`).

What it keeps is another's words. Each note carries the site as its origin (ADR 0042), and a turn that
reads them is tainted like any turn that reads this project's records (ADR 0064): what such a turn
wants remembered or scheduled waits on a signature.

"Not found before" is remembered apart from the records, as a digest of the key, so a find the person
removed does not come back with the next run.
"""

from __future__ import annotations

import hashlib
from typing import TYPE_CHECKING, Any
from urllib.parse import urljoin

from athena.browser.sites import origin_of
from athena.clock import now_iso
from athena.contracts import RecordKind
from athena.errors import ApiError
from athena.records.actions import put_as
from athena.records.kinds import KEY_MAX, normalise_ref, normalise_url
from athena.routines import pages
from athena.routines.context import Partial, RunContext, Skip
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

TASK = (
    "You read a web page and list the items on it that match what the person wants to keep. Answer "
    '{"items": [{"title": "...", "url": "...", "text": "..."}]}: one entry per matching item, its title '
    "as the page shows it, its address as the page links it (omit url when the item has none; never "
    "invent one), and text: what the page says about it, in at most two lines. Nothing matching: an "
    "empty list."
)
TAG = "found"
#: Kept at once by a schedule, with no card: what `ask` names is the person's own wish.
FINDS: frozenset[RecordKind] = frozenset({"note"})
NO_NOTES = "This project keeps no notes any more, so nothing was kept."
CAPPED = "Only the first ones were kept; the limit for one run is a setting."
UNTRUSTED = "This project does not trust that site, so nothing was read."
CUT = "Part of this page was not read, so something on it may be missing."


def digest_of(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def _item(page_url: str, raw: dict[str, Any]) -> tuple[str, dict[str, Any]] | None:
    """(key, note body) of one entry the model listed; None when it has no title."""
    title = pages.text(raw.get("title"))
    if not title:
        return None
    url = ""
    link = pages.text(raw.get("url"))
    if link:
        try:
            url = normalise_url(urljoin(page_url, link))
        except (ApiError, ValueError):
            url = ""
    key = normalise_ref(url or title)[:KEY_MAX].strip()
    body: dict[str, Any] = {"title": title, "text": pages.text(raw.get("text")) or title, "tags": [TAG]}
    if url:
        body["url"] = url
    return key, body


def _plain(text: str) -> str:
    return " ".join(text.split()).casefold()


def _seen(daemon: Daemon, space: str, digest: str) -> bool:
    sql = "SELECT 1 FROM standing_found WHERE space_id = ? AND digest = ?"
    return bool(daemon.store.query(sql, (space, digest)))


def _mark(daemon: Daemon, space: str, digest: str) -> None:
    daemon.store.run(
        "INSERT OR IGNORE INTO standing_found(space_id, digest, created) VALUES (?,?,?)",
        (space, digest, now_iso()),
    )


def _unfound(
    daemon: Daemon, space: str, listed: list[tuple[str, dict[str, Any]]]
) -> list[tuple[str, dict[str, Any], list[str]]]:
    """(record key, note body, digests to remember it by) of the entries that may be new, in the
    page's order. An entry with an address is its address. Entries with none that share a title are
    counted: there is a new one only when the page lists more of them than were found before, and it
    is one whose text was not seen. So a reworded entry is not found again (ADR NEXT-F)."""
    groups: dict[str, dict[str, dict[str, Any]]] = {}
    for key, body in listed:
        if "url" not in body:
            groups.setdefault(key, {}).setdefault(_plain(body["text"]), body)
    new: dict[int, tuple[str, list[str]]] = {}
    for key, by_text in groups.items():
        # the first of a title is remembered by the title alone, the next ones by their number
        found = 0
        while _seen(daemon, space, digest_of(key if not found else f"{key}\0{found + 1}")):
            found += 1
        kept = daemon.records.latest(space, "note", key)
        texts = {_plain(str(kept[0]["body"].get("text", "")))} if kept else set()
        unseen = [
            (text, body)
            for text, body in by_text.items()
            if text not in texts and not _seen(daemon, space, digest_of(f"{key}\0\0{text}"))
        ]
        more = max(0, len(by_text) - found)
        for n, (text, body) in enumerate(unseen[:more], start=found + 1):
            mine = digest_of(f"{key}\0\0{text}")
            record_key = key if n == 1 else f"{key[: KEY_MAX - 10].strip()} #{mine[:8]}"
            new[id(body)] = (record_key, [digest_of(key if n == 1 else f"{key}\0{n}"), mine])
        for text, _ in unseen[more:]:
            _mark(daemon, space, digest_of(f"{key}\0\0{text}"))  # one found before, worded anew
    out: list[tuple[str, dict[str, Any], list[str]]] = []
    for key, body in listed:
        if "url" in body:
            out.append((key, body, [digest_of(key)]))
        elif id(body) in new:
            out.append((new[id(body)][0], body, new[id(body)][1]))
    return out


def run(ctx: RunContext) -> None:
    url, ask = ctx.routine.get("url"), ctx.routine.get("ask")
    if not url or not ask:
        raise Skip("nothing_to_do", "This schedule names no page or nothing to keep.")
    daemon, space = ctx.daemon, ctx.space_id
    if not daemon.sites.trusted(space, origin_of(url)):
        raise Skip("nothing_to_do", UNTRUSTED)  # asked by hand: a tick does not admit it
    if "note" not in daemon.records.kinds(space):
        raise Partial(NO_NOTES)  # the person took the kind away: theirs to give back
    page = pages.checked(ctx.read(url))
    if page.cut:
        ctx.note = CUT
    answer = ctx.extract(pages.system(TASK), f"What to keep: {ask}\n\n{pages.fenced(page)}", "items")
    most = int(Params(daemon.settings).number("fetch_max_items"))
    listed = [found for raw in pages.items(answer, "items") if (found := _item(page.url, raw))]
    ctx.found = len(listed)
    refused = 0
    for key, body, digests in _unfound(daemon, space, listed):
        if _seen(daemon, space, digests[0]):
            continue
        if not daemon.records.latest(space, "note", key):  # else kept already, by another hand
            if ctx.kept >= most:
                if CAPPED not in ctx.note:
                    ctx.note = f"{ctx.note} {CAPPED}".strip()
                continue  # not marked: the next run takes it
            done = put_as(
                daemon,
                space,
                "note",
                body,
                key=key,
                by="routine",
                finds=FINDS,
                origin={"kind": "site", "ref": ctx.source},
            )
            if done.item is None:
                refused += 1
                continue
            ctx.kept += 1
        for digest in digests:
            _mark(daemon, space, digest)
    if refused:
        raise Partial(f"{pages.plural(refused, 'item')} could not be kept.")
