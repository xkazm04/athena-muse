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

from athena import retention
from athena.contracts import ClosePreview, ForgetSourceBody, Retention
from athena.develop import words
from athena.develop.history import History
from athena.develop.playbook import SOURCES

if TYPE_CHECKING:
    from athena.app import Daemon

log = logging.getLogger(__name__)

CACHE_WORDS = {
    "page_reads": ("page her browser read, kept as a cache", "pages her browser read, kept as a cache"),
    "example_drafts": (
        "draft's context, waiting for your judgement",
        "drafts' context, waiting for your judgement",
    ),
    "twin_previews": ("preview of its twin's voice", "previews of its twin's voice"),
}
ACCESS_WORDS = {
    "site": "{label}: her browser's access",
    "app": "{label}: the app and its token",
    "agent": "{label}: an outside agent's access",
    "routine": "{label}: a routine, stopped",
    "twin": "Its twin: paused, it sends nothing",
    "grant": "{label}: read access",
}


def keep(h: History) -> list[str]:
    out: list[str] = []
    decided = h.signed + h.declined
    if decided:
        out.append(f"{words.count(decided, 'decision')} you signed or declined, with what each was")
    if h.receipts_total:
        out.append(f"{words.count(h.receipts_total, 'receipt')} of what was done")
    out.append("The outcome as it stands, with its facts")
    if h.turns:
        out.append(f"The conversation: {words.count(h.turns, 'message')}")
    own = h.records - h.outside
    if own:
        out.append(f"{words.count(own, 'record revision')} you, Athena or your people wrote")
    if h.files:
        out.append(f"{words.count(h.files, 'file')}, on this computer")
    if h.report_versions:
        out.append(f"The report's {words.count(h.report_versions, 'version')}")
    if h.held.facts:
        out.append("The memories you keep in What I'll remember")
    return out


def removes(h: History) -> list[str]:
    out: list[str] = []
    by_kind: dict[str, tuple[int, int]] = {}
    for c in h.copies:
        n, sources = by_kind.get(c.kind, (0, 0))
        by_kind[c.kind] = (n + c.revisions, sources + 1)
    for kind, (n, sources) in by_kind.items():
        label = SOURCES[kind][1].lower()
        out.append(
            f"{words.count(n, 'record revision')} copied from {label} ({words.count(sources, 'source')})"
        )
    for cache, (one, many) in CACHE_WORDS.items():
        n = h.caches.get(cache, 0)
        if n:
            out.append(f"{n:,} {one if n == 1 else many}")
    return out


def revokes(h: History) -> list[str]:
    return [ACCESS_WORDS[a.kind].format(label=a.label) for a in h.access]


def _stopping(h: History) -> retention.Stopped:
    kinds = [a.kind for a in h.access]
    return retention.Stopped(
        agents=kinds.count("agent"), routines=kinds.count("routine"), twin="twin" in kinds
    )


def _ended(sites: int, apps: int) -> list[str]:
    out: list[str] = []
    if sites:
        out.append(f"Took {words.count(sites, 'site')} off her browser's list for it.")
    if apps:
        out.append(f"Removed {words.count(apps, 'app')} and {'its token' if apps == 1 else 'their tokens'}.")
    return out


def after(h: History) -> Retention:
    """What the project will keep once closed, and what closing will stop: the retention it states."""
    held = replace(h.held, records=h.held.records - h.outside)
    kinds = [a.kind for a in h.access]
    stopped = retention.done_lines(_stopping(h)) + _ended(kinds.count("site"), kinds.count("app"))
    return retention.build(h.space["id"], held, stopped)


def preview(h: History) -> ClosePreview:
    """Close: what stays, what is deleted, whose access ends, and the retention after it. Pure."""
    return {"keep": keep(h), "remove": removes(h), "revoke": revokes(h), "retention": after(h)}


def remove(daemon: Daemon, h: History) -> None:
    """Deletes the copies and caches and her browser's sites, inside the caller's transaction, once the
    project is closed."""
    from athena.report import forget  # the report package reads the daemon this package is built on

    space_id = h.space["id"]
    for c in h.copies:
        body: ForgetSourceBody = {"origin": {"kind": c.kind, "ref": c.ref}}
        forget.forget_source(daemon, space_id, body)
    with daemon.store.tx() as db:
        for table in CACHE_WORDS:  # names from this module, never the person's words
            db.execute(f"DELETE FROM {table} WHERE space_id = ?", (space_id,))
        db.execute("DELETE FROM sites WHERE space_id = ?", (space_id,))


def revoke(daemon: Daemon, h: History) -> list[str]:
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
    return retention.done_lines(stopped) + _ended(sites, apps)
