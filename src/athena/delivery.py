"""The review at delivery: what a delivered project would keep in memory, and the person's call on each
(`GET/POST /spaces/{id}/review`).

The twin's keep-or-drop slip, for a project: each of its facts (newest first, up to REVIEW_FACTS_MAX)
and its newest exchanges (REVIEW_EPISODES), each with where it came from (ADR 0039), a suggestion and
why. `suggest` is pure: a fact is suggested kept, an exchange dropped from her recall (the conversation
itself stays readable). Applying drops the rows named in `drop` (into the trash, restorable for a day,
ADR 0039), moves the facts named in `core` to core (ADR 0038: only a fact, never an exchange) and keeps
everything else as it is. The review is open once the project is delivered, and stays open once it is
closed (tidying is still allowed there).
"""

from __future__ import annotations

from typing import Any

from athena.app import Daemon
from athena.contracts import (
    REVIEW_EPISODES,
    REVIEW_FACTS_MAX,
    FactSuggest,
    KeepApplied,
    KeepItem,
    KeepReview,
    MemoryRow,
)
from athena.errors import ApiError

#: Why each suggestion is made, by kind and by who wrote it, in plain words.
FACT_REASONS = {
    "person": "You wrote it; a fact stays until you delete it.",
    "athena": "She noted it in this project; a fact stays until you delete it.",
    "twin": "The twin noted it; a fact stays until you delete it.",
    "agent": "An outside agent wrote it: check it before it stays.",
    "device": "It came from a paired device; a fact stays until you delete it.",
}
FACT_UNKNOWN = "A fact stays until you delete it."
EPISODE_REASON = (
    "An exchange of this project. The conversation stays readable either way; dropped, it no longer "
    "comes back in her recall."
)


def suggest(row: MemoryRow) -> tuple[FactSuggest, str]:
    """Athena's suggestion for one memory and why: a fact is kept, an exchange dropped. Pure."""
    if row["kind"] == "episode":
        return "drop", EPISODE_REASON
    return "keep", FACT_REASONS.get(row.get("by", ""), FACT_UNKNOWN)


def _item(row: MemoryRow) -> KeepItem:
    said, why = suggest(row)
    return {"memory": row, "suggest": said, "reason": why}


def _open(daemon: Daemon, space_id: str) -> None:
    """ApiError unless the project has been delivered (delivered or closed)."""
    if space_id == "":
        raise ApiError("bad_request", "core is never delivered; its memory is corrected on its own page")
    phase = daemon.spaces.get(space_id).get("phase", "active")  # unknown_ref first
    if phase == "active":
        raise ApiError("bad_request", "The review comes at delivery: deliver the project first.")


def review(daemon: Daemon, space_id: str) -> KeepReview:
    """What the project would keep: its facts, newest first, then its newest exchanges."""
    _open(daemon, space_id)
    facts = daemon.memory.page(space_id, "fact", REVIEW_FACTS_MAX)
    episodes = daemon.memory.page(space_id, "episode", REVIEW_EPISODES)
    out: KeepReview = {
        "space_id": space_id,
        "items": [_item(r) for r in facts["rows"]] + [_item(r) for r in episodes["rows"]],
        "facts": facts["total"],
        "episodes": episodes["total"],
    }
    days = daemon.settings.episode_days()
    if days is not None:
        out["episode_days"] = days
    return out


def _ids(raw: Any, side: str) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list) or not all(isinstance(i, str) for i in raw):
        raise ApiError("bad_request", f"send {side} as a list of memory ids")
    if len(raw) > REVIEW_FACTS_MAX + REVIEW_EPISODES:
        raise ApiError("bad_request", f"a review names at most {REVIEW_FACTS_MAX + REVIEW_EPISODES} {side}")
    return list(dict.fromkeys(raw))


def apply(daemon: Daemon, space_id: str, body: dict[str, Any]) -> KeepApplied:
    """The person's calls: every id is checked first (this project's own memory; `core` names facts
    only; nothing in both), then `drop` goes to the trash and `core` moves to core. Nothing changes
    when one id does not read."""
    _open(daemon, space_id)
    drop, core = _ids(body.get("drop"), "drop"), _ids(body.get("core"), "core")
    both = set(drop) & set(core)
    if both:
        raise ApiError("bad_request", "a memory is either dropped or made core, not both")
    for mem_id in (*drop, *core):
        rows = daemon.store.query("SELECT space_id, kind FROM memory WHERE id = ?", (mem_id,))
        if not rows or rows[0]["space_id"] != space_id:
            raise ApiError("unknown_ref", "no such memory in this project")
        if mem_id in core and rows[0]["kind"] != "fact":
            raise ApiError("bad_request", "only a fact goes to core; an exchange stays in its project")
    for mem_id in drop:
        daemon.memory.delete(space_id, mem_id)
    for mem_id in core:
        daemon.memory.make_core(space_id, mem_id)
    return {"space_id": space_id, "dropped": drop, "made_core": core, "review": review(daemon, space_id)}
