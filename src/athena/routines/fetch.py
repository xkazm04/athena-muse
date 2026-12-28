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

from typing import TYPE_CHECKING, Any
from urllib.parse import urljoin

from athena.browser.sites import host_of, origin_of
from athena.clock import now_iso
from athena.codes import Said, said, sentence
from athena.contracts import RecordKind
from athena.errors import ApiError
from athena.records.actions import put_as
from athena.records.kinds import FIGURE_MAX, KEY_MAX, normalise_ref, normalise_url
from athena.routines import address, figures, marks, pages
from athena.routines.context import Failed, Moved, PageText, Partial, RunContext, Skip
from athena.routines.marks import digest_of
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon

TASK = (
    "You read a web page and list the items on it that match what the person wants to keep. Answer "
    '{"items": [{"title": "...", "url": "...", "text": "...", "figure": "..."}]}: one entry per '
    "matching item, its title "
    "as the page shows it, its address as the page links it (omit url when the item has none; never "
    "invent one), and text: what the page says about it, in at most two lines. Where what to keep asks "
    "about one figure (a price, a rent, a count, a date), add figure: that figure as the page writes "
    "it, and omit it when the page shows none. Nothing matching: an empty list."
)
TAG = "found"
#: Kept at once by a schedule, with no card: what `ask` names is the person's own wish.
FINDS: frozenset[RecordKind] = frozenset({"note"})
NO_NOTES = "This project keeps no notes any more, so nothing was kept."
CAPPED = "Only the first ones were kept; the limit for one run is a setting."
UNTRUSTED = "This project does not trust that site, so nothing was read."
CUT = "Part of this page was not read, so something on it may be missing."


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
    key = normalise_ref(address.without_tracking(url) if url else title)[:KEY_MAX].strip()
    body: dict[str, Any] = {"title": title, "text": pages.text(raw.get("text")) or title, "tags": [TAG]}
    if url:
        body["url"] = url
    figure = raw.get("figure")
    if isinstance(figure, int | float) and not isinstance(figure, bool):
        figure = str(figure)
    if figure := " ".join(pages.text(figure).split())[:FIGURE_MAX].strip():
        body["figure"] = figure
    return key, body


def named(body: dict[str, Any]) -> str:
    """A find in one line: its title, with the figure the person asked about where the title lacks it."""
    title, figure = body["title"], body.get("figure", "")
    return title if not figure or figure in title else f"{title}, {figure}"


def _plain(text: str) -> str:
    return " ".join(text.split()).casefold()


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
        while marks.seen(daemon, space, digest_of(key if not found else f"{key}\0{found + 1}")):
            found += 1
        kept = daemon.records.latest(space, "note", key)
        texts = {_plain(str(kept[0]["body"].get("text", "")))} if kept else set()
        unseen = [
            (text, body)
            for text, body in by_text.items()
            if text not in texts and not marks.seen(daemon, space, digest_of(f"{key}\0\0{text}"))
        ]
        more = max(0, len(by_text) - found)
        for n, (text, body) in enumerate(unseen[:more], start=found + 1):
            mine = digest_of(f"{key}\0\0{text}")
            record_key = key if n == 1 else f"{key[: KEY_MAX - 10].strip()} #{mine[:8]}"
            new[id(body)] = (record_key, [digest_of(key if n == 1 else f"{key}\0{n}"), mine])
        for text, _ in unseen[more:]:
            marks.mark(
                daemon, space, digest_of(f"{key}\0\0{text}"), now_iso()
            )  # one found before, worded anew
    out: list[tuple[str, dict[str, Any], list[str]]] = []
    for key, body in listed:
        if "url" in body:
            out.append((key, body, [digest_of(key)]))
        elif id(body) in new:
            out.append((new[id(body)][0], body, new[id(body)][1]))
    return out


def _digests_of(url: str, key: str) -> list[str]:
    """What an item with an address is remembered by: its key, its place however it is reached, and the
    whole address, which is what was kept before session parts were dropped."""
    return [digest_of(key), digest_of("place", address.place(url)), digest_of(normalise_ref(url)[:KEY_MAX])]


def _kept(daemon: Daemon, space: str) -> dict[str, str]:
    """The key of each find kept with an address, by the address's place."""
    out: dict[str, str] = {}
    for record in daemon.records.every(space, "note"):
        url, tags = record["body"].get("url"), record["body"].get("tags") or []
        if url and TAG in tags:
            out.setdefault(address.place(str(url)), record["key"])
    return out


def _refigure(ctx: RunContext, key: str, seen: dict[str, Any]) -> bool | None:
    """The find under `key` was listed again with `seen`'s figure. Another value is a new revision of its
    note, the old one in `figure_was`, its text renewed unless a person wrote the note's words; the first
    figure read is recorded without a word. True when the figure changed; None when it could not be
    kept."""
    daemon, space = ctx.daemon, ctx.space_id
    figure = seen.get("figure")
    found = daemon.records.latest(space, "note", key)
    if not figure or not found:  # none this time is no change; a removed find does not come back
        return False
    body = dict(found[0]["body"])
    was = body.get("figure")
    if was and figures.same(str(was), figure):
        return False
    revisions = daemon.store.query(
        "SELECT by, origin_kind, origin_ref FROM records WHERE space_id = ? AND kind = 'note' AND key = ?"
        " ORDER BY rev",
        (space, key),
    )
    site = next(
        (r["origin_ref"] for r in revisions if r["by"] == "routine" and r["origin_kind"] == "site"), None
    )
    if site is None:  # not a schedule's note: its fields are not a schedule's to change
        return False
    body["figure"] = figure
    if was:
        body["figure_was"] = was
        if all(r["by"] == "routine" for r in revisions):
            body["text"] = seen["text"]
    try:
        daemon.records.put(space, "note", body, "routine", {"kind": "site", "ref": site}, at=key)
    except ApiError:
        return None
    return bool(was)


def _first_look(ctx: RunContext) -> bool:
    """No run of the schedule has listed its page yet, so what is there now was there already."""
    daemon, routine = ctx.daemon, ctx.routine["id"]
    again = digest_of("again", routine)
    if marks.seen(daemon, ctx.space_id, again):  # its page moved to another host
        marks.drop(daemon, ctx.space_id, again)
        return True
    if marks.seen(daemon, ctx.space_id, digest_of("started", routine)):
        return False
    return not daemon.routines.recent(routine, 1, looked=True)


def follow(daemon: Daemon, space: str, routine_id: str, was: str, now: str) -> None:
    """Points a schedule at the address its page moved to. On another host the items have other addresses,
    so the next look is a first one: they were there already. Between www and https they are known."""
    daemon.routines.change(routine_id, {"url": now})
    if not address.same_host(was, now):
        marks.mark(daemon, space, digest_of("again", routine_id), now_iso())


def _listed_mark(routine_id: str) -> str:
    return digest_of("listed", routine_id)


def _blind(ctx: RunContext) -> Said | None:
    """What to say when this run listed nothing, as did the ones before it, on a page that used to list
    items. Counted are the runs that listed their page: one that could not read it is said as failed."""
    daemon, routine = ctx.daemon, ctx.routine["id"]
    if ctx.found:
        marks.mark(daemon, ctx.space_id, _listed_mark(routine), now_iso())
        return None
    n = int(Params(daemon.settings).number("blind_after_runs"))
    before = daemon.routines.recent(routine, n - 1, looked=True)
    if len(before) < n - 1 or any(r["found"] for r in before):
        return None
    ever = marks.seen(daemon, ctx.space_id, _listed_mark(routine)) or daemon.routines.ever_found(routine)
    return said("routines.fetch.blind", n=n) if ever else None


def _moved(ctx: RunContext, url: str, to: str) -> PageText:
    """The page's site moved to `to`. On a site the project already trusts the schedule follows;
    else nothing is read there, one card asks for it, and the run says where it went."""
    from athena.standing import trust

    daemon = ctx.daemon
    if daemon.sites.trusted(ctx.space_id, origin_of(to)):
        follow(daemon, ctx.space_id, ctx.routine["id"], url, to)
        return ctx.read(to)
    trust.moved(daemon, ctx.routine, to)
    words = said("routines.fetch.moved", was=host_of(origin_of(url)), to=host_of(origin_of(to)))
    raise Failed(words.text, words, moved=url)


def _read(ctx: RunContext, url: str) -> PageText:
    """The schedule's page. Nothing of it read is a failed run, which is tried once more."""
    try:
        try:
            page = ctx.read(url)
        except Moved as e:
            page = _moved(ctx, url, e.address)
    except Partial as e:
        raise Failed(str(e), unread=True) from e
    return page


def _sentences(ctx: RunContext, parts: list[Said]) -> None:
    """The run's note: its sentences, each worded by its code in the window."""
    ctx.note = " ".join(p.text for p in parts)
    if parts:
        codes = [p.code for p in parts]
        ctx.extra["run"]["note_code"] = (
            codes[0] if len(codes) == 1 else {"code": "common.sentences", "values": {"sentences": codes}}
        )


def _fixed(words: str) -> Said:
    code = sentence(words)
    assert code is not None  # every fixed note of a schedule is one of the registry's sentences
    return Said(words, code)


def run(ctx: RunContext) -> None:
    url, ask = ctx.routine.get("url"), ctx.routine.get("ask")
    if not url or not ask:
        raise Skip("nothing_to_do", "This schedule names no page or nothing to keep.")
    daemon, space = ctx.daemon, ctx.space_id
    if not daemon.sites.trusted(space, origin_of(url)):
        raise Skip("nothing_to_do", UNTRUSTED)  # asked by hand: a tick does not admit it
    if "note" not in daemon.records.kinds(space):
        raise Partial(NO_NOTES)  # the person took the kind away: theirs to give back
    run_keeps: dict[str, Any] = ctx.extra.setdefault("run", {"looked": False})
    page = pages.checked(_read(ctx, url))
    from athena.standing import trust

    trust.unmoved(daemon, ctx.routine)
    notes: list[Said] = [_fixed(CUT)] if page.cut else []
    _sentences(ctx, notes)
    answer = ctx.extract(
        pages.system(TASK), f"What to keep: {ask}\n\n{pages.fenced(page)}", "items", bare_list=True
    )
    if not isinstance(answer.get("items"), list):
        raise Partial("Athena did not answer in the shape asked, so the run stopped there.")
    most = int(Params(daemon.settings).number("fetch_max_items"))
    listed = [found for raw in pages.items(answer, "items") if (found := _item(page.url, raw))]
    ctx.found = len(listed)
    first = _first_look(ctx)
    marks.mark(daemon, space, digest_of("started", ctx.routine["id"]), now_iso())
    run_keeps.update(looked=True, start=first)
    if blind := _blind(ctx):
        notes.append(blind)
        _sentences(ctx, notes)
    refused = 0
    kept = _kept(daemon, space)
    titles = [key for key, body in listed if "url" not in body]
    compared: set[str] = set()

    def compare(key: str, body: dict[str, Any]) -> None:
        nonlocal refused
        if key in compared:  # one item listed twice: the first says its figure
            return
        compared.add(key)
        changed = _refigure(ctx, key, body)
        if changed is None:
            refused += 1
        elif changed:
            run_keeps["changed"] = run_keeps.get("changed", 0) + 1
            run_keeps.setdefault("newest", named(body))

    for key, body in listed:  # an item found before, listed with its figure; one title may name several
        if "url" in body:
            compare(kept.get(address.place(body["url"]), key), body)
        elif titles.count(key) == 1:
            compare(key, body)
    for key, body, digests in _unfound(daemon, space, listed):
        if "url" in body:
            digests = _digests_of(body["url"], key)
            if address.place(body["url"]) in kept or any(marks.seen(daemon, space, d) for d in digests):
                continue
        elif marks.seen(daemon, space, digests[0]):
            continue
        if not daemon.records.latest(space, "note", key):  # else kept already, by another hand
            if ctx.kept >= most:
                if first:  # there already, though it is kept later
                    marks.mark(daemon, space, digest_of("there", digests[0]), now_iso())
                if CAPPED not in ctx.note:
                    notes.append(_fixed(CAPPED))
                    _sentences(ctx, notes)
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
            if first or marks.seen(daemon, space, digest_of("there", digests[0])):
                marks.mark(daemon, space, digest_of("start", done.item["id"]), now_iso())
            else:
                run_keeps["new"] = run_keeps.get("new", 0) + 1
                if run_keeps["new"] == 1:  # a page lists its newest first; a new one goes before a change
                    run_keeps["newest"] = named(body)
            if "url" in body:
                kept[address.place(body["url"])] = key
        for digest in digests:
            marks.mark(daemon, space, digest, now_iso())
    if refused:
        raise Partial(f"{pages.plural(refused, 'item')} could not be kept.")
