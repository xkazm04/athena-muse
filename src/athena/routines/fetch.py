"""The `fetch` routine (LIFECYCLE.md, 5): a static project's schedule.

It reads the schedule's page in her browser, on a site the project trusts, asks one tool-less model
call for the items that match what the person asked to keep, and keeps each one not found before as a
`note` tagged `found`, keyed by its address, else its title. It sends nothing and files no card.

What it keeps is another's words. Each note carries the site as its origin (ADR 0042), and a turn that
reads them is tainted like any turn that reads this project's records (ADR 0064): what such a turn
wants remembered or scheduled waits on a signature.

"Not found before" is remembered apart from the records, as a digest of the key, so a find the person
removed does not come back with the next run.
"""

from __future__ import annotations

import hashlib
from typing import Any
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
    answer = ctx.extract(pages.system(TASK), f"What to keep: {ask}\n\n{pages.fenced(page)}", "items")
    most = int(Params(daemon.settings).number("fetch_max_items"))
    refused = 0
    for raw in pages.items(answer, "items"):
        found = _item(page.url, raw)
        if found is None:
            continue
        ctx.found += 1
        key, body = found
        digest = digest_of(key)
        if daemon.store.query(
            "SELECT 1 FROM standing_found WHERE space_id = ? AND digest = ?", (space, digest)
        ):
            continue
        if not daemon.records.latest(space, "note", key):  # else kept already, by another hand
            if ctx.kept >= most:
                ctx.note = CAPPED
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
        daemon.store.run(
            "INSERT OR IGNORE INTO standing_found(space_id, digest, created) VALUES (?,?,?)",
            (space, digest, now_iso()),
        )
    if refused:
        raise Partial(f"{pages.plural(refused, 'item')} could not be kept.")
