"""Closing through the develop signature (ADR 0081, ADR 0094): the archive keeps the decisions and the
receipts, removes the copies and caches, and ends every access the project had, with the retention stated.

- **Kept:** the signed cards, the receipts, the conversation, the records the person, Athena or the people
  it is shared with wrote, the project's own files, the report's versions, the memory the person keeps
  (What I'll remember), and the outcome as it stood when it was signed.
- **Removed (copies and caches):** every record revision copied from an outside source (a connected
  account, an app, a web page), through forgetting the source (ADR 0045), which takes the report's parts
  that read only it; the pages her browser read; the context of drafts waiting for a judgement (ADR 0053);
  the twin's voice previews.
- **Revoked:** her browser's sites for the project, its apps (and their sealed tokens), and what closing
  stops on its own (ADR 0049): outside agents and their leases, routines, the twin.

`preview` is pure. `remove` runs inside the signature's transaction, after the phase is closed (so no
report recomposes over the removal). `revoke` runs once it is committed, as closing does (ADR 0049); a
close cut off before it ends its agents is finished at the next start (`retention.finish_closes`).
"""

from __future__ import annotations

import logging
from dataclasses import replace
from typing import TYPE_CHECKING

from athena import copies, retention
from athena.codes import Said, codes, phrase, said, texts
from athena.contracts import ClosePreview, ForgetSourceBody, Retention
from athena.develop import words
from athena.develop.history import History

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

#: The caches closing deletes, by table; each says how many in its own words (`develop.remove.<table>`).
CACHE_WORDS = ("page_reads", "example_drafts", "twin_previews")


def keep(h: History) -> list[Said]:
    out: list[Said] = []
    decided = h.signed + h.declined
    if decided:
        out.append(said("develop.keep.decisions", n=decided))
    if h.receipts_total:
        out.append(said("develop.keep.receipts", n=h.receipts_total))
    out.append(said("develop.keep.outcome"))
    if h.turns:
        out.append(said("develop.keep.turns", n=h.turns))
    own = h.records - h.outside
    if own:
        out.append(said("develop.keep.records", n=own))
    if h.files:
        out.append(said("develop.keep.files", n=h.files))
    if h.report_versions:
        out.append(said("develop.keep.versions", n=h.report_versions))
    if h.held.facts:
        out.append(said("develop.keep.memories"))
    return out


def removes(h: History) -> list[Said]:
    out: list[Said] = []
    by_kind: dict[str, tuple[int, int]] = {}
    for c in h.copies:
        n, sources = by_kind.get(c.kind, (0, 0))
        by_kind[c.kind] = (n + c.revisions, sources + 1)
    for kind, (n, sources) in by_kind.items():
        out.append(
            said(
                "develop.remove.copied",
                n=n,
                origin=phrase(f"develop.origin.{kind}"),
                sources=words.counted("count.source", sources),
            )
        )
    for cache in CACHE_WORDS:
        n = h.caches.get(cache, 0)
        if n:
            out.append(said(f"develop.remove.{cache}", n=n))
    return out


def revokes(h: History) -> list[Said]:
    return [
        said("develop.revoke.twin") if a.kind == "twin" else said(f"develop.revoke.{a.kind}", label=a.label)
        for a in h.access
    ]


def _stopping(h: History) -> retention.Stopped:
    kinds = [a.kind for a in h.access]
    return retention.Stopped(
        agents=kinds.count("agent"), routines=kinds.count("routine"), twin="twin" in kinds
    )


def _ended(sites: int, apps: int) -> list[Said]:
    out: list[Said] = []
    if sites:
        out.append(said("develop.ended.sites", n=sites))
    if apps:
        out.append(said("develop.ended.apps", n=apps))
    return out


def after(h: History) -> Retention:
    """What the project will keep once closed, and what closing will stop: the retention it states."""
    held = replace(h.held, records=h.held.records - h.outside)
    kinds = [a.kind for a in h.access]
    stopped = retention.done_said(_stopping(h)) + _ended(kinds.count("site"), kinds.count("app"))
    return retention.build(h.space["id"], held, stopped)


def preview(h: History) -> ClosePreview:
    """Close: what stays, what is deleted, whose access ends, and the retention after it. Pure."""
    kept, removed, revoked = keep(h), removes(h), revokes(h)
    return {
        "keep": texts(kept),
        "remove": texts(removed),
        "revoke": texts(revoked),
        "retention": after(h),
        "keep_code": codes(kept),
        "remove_code": codes(removed),
        "revoke_code": codes(revoked),
    }


def remove(daemon: Daemon, h: History) -> None:
    """Deletes the copies and caches and her browser's sites, inside the caller's transaction, once the
    project is closed."""
    from athena.report import forget  # the report package reads the daemon this package is built on

    space_id = h.space["id"]
    for c in h.copies:
        body: ForgetSourceBody = {"origin": {"kind": c.kind, "ref": c.ref}}
        forget.forget_source(daemon, space_id, body)
    with daemon.store.tx() as db:
        copies.owe(daemon.store.data)  # whoever commits calls `Store.gone_for_good`
        for table in CACHE_WORDS:  # names from this module, never the person's words
            db.execute(f"DELETE FROM {table} WHERE space_id = ?", (space_id,))
        db.execute("DELETE FROM sites WHERE space_id = ?", (space_id,))


def revoke(daemon: Daemon, h: History) -> list[Said]:
    """Once committed: ends the agents, routines and twin (ADR 0049) and removes the project's apps; answers
    what it did, in plain words. An app that cannot be removed is logged and left for erase."""
    space_id = h.space["id"]
    stopped = retention.close(daemon, space_id)
    apps = 0
    for a in h.access:
        if a.kind != "app":
            continue
        try:
            daemon.apps.remove(space_id, a.ref)
            apps += 1
        except Exception:  # one app never keeps the rest of the close from finishing
            log.exception("removing the app %s of %s on close", a.ref, space_id)
    sites = sum(1 for a in h.access if a.kind == "site")
    return retention.done_said(stopped) + _ended(sites, apps)
