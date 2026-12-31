"""The review at delivery: what a delivered project would keep in memory, and the person's call on each
(read and signed at `/spaces/{id}/develop`).

The twin's keep-or-drop slip, for a project: each of its facts (newest first, up to REVIEW_FACTS_MAX)
and its newest exchanges (REVIEW_EPISODES), each with where it came from (ADR 0039), a suggestion and
why. `suggest` is pure: a fact is suggested kept, an exchange dropped from her recall (the conversation
itself stays readable). Applying drops the rows named in `drop` (into the trash, restorable for a day,
ADR 0039), moves the facts named in `core` to core (ADR 0038: only a fact, never an exchange) and keeps
everything else as it is. The review is open once the project is delivered, and stays open once it is
closed (tidying is still allowed there).

A call applies to the words the person reviewed (ADR 0058). Each item carries `rev`, the revision of
its words as listed; a decision names the revision of each id it drops or makes core (`revs`). One
whose words changed since, or that names none (an older window), refuses the whole decision with
409 `review_stale` and the review as it stands now. The decision is checked and applied in one
transaction, so it lands whole or not at all.
"""

from __future__ import annotations

from typing import Any

from starlette.responses import JSONResponse

from athena.app import Daemon
from athena.contracts import (
    REVIEW_EPISODES,
    REVIEW_FACTS_MAX,
    FactSuggest,
    KeepApplied,
    KeepItem,
    KeepReview,
    KeepStale,
    MemoryRow,
)
from athena.develop import decisions
from athena.errors import ApiError
from athena.memory import memory_sha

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
#: Why a decision was refused as stale (ADR 0058), in plain words.
STALE_REASON = (
    "Some of these memories changed since you reviewed them, or the call did not say which version you "
    "reviewed: read the review again. Nothing was changed."
)
#: How many hex characters of the words' digest a revision keeps: enough to tell any change apart.
REV_LEN = 16


def rev(text: str) -> str:
    """The revision of a memory's words, as the review lists it (ADR 0058). Pure: equal words, equal
    revision, whatever was stamped in between."""
    return memory_sha(text)[:REV_LEN]


class Stale(ApiError):
    """409 `review_stale`: the answer carries which calls were stale and the current review (KeepStale)."""

    def __init__(self, stale: list[str], current: KeepReview) -> None:
        super().__init__("review_stale", STALE_REASON, status=409)
        self.stale = stale
        self.current = current

    def response(self) -> JSONResponse:
        body: KeepStale = {
            "error": self.error,
            "reason": self.reason,
            "stale": self.stale,
            "review": self.current,
        }
        return JSONResponse(body, status_code=self.status)


def suggest(row: MemoryRow) -> tuple[FactSuggest, str]:
    """Athena's suggestion for one memory and why: a fact is kept, an exchange dropped. Pure."""
    if row["kind"] == "episode":
        return "drop", EPISODE_REASON
    return "keep", FACT_REASONS.get(row.get("by", ""), FACT_UNKNOWN)


def _item(row: MemoryRow, words: dict[str, str]) -> KeepItem:
    said, why = suggest(row)
    return {"memory": row, "suggest": said, "reason": why, "rev": rev(words[row["id"]])}


def _open(daemon: Daemon, space_id: str) -> None:
    """ApiError unless the project has been delivered (delivered or closed)."""
    if space_id == "":
        raise ApiError("bad_request", "core is never delivered; its memory is corrected on its own page")
    phase = daemon.spaces.get(space_id).get("phase", "active")  # unknown_ref first
    if phase == "active":
        raise ApiError("bad_request", "The review comes at delivery: deliver the project first.")


def review(daemon: Daemon, space_id: str) -> KeepReview:
    """What the project would keep: its facts, newest first, then its newest exchanges, each with the
    revision of its words, all read in one snapshot; and the decisions it carries (`decisions.listed`)."""
    with daemon.store.tx() as db:
        _open(daemon, space_id)
        facts = daemon.memory.page(space_id, "fact", REVIEW_FACTS_MAX)
        episodes = daemon.memory.page(space_id, "episode", REVIEW_EPISODES)
        listed = [r["id"] for r in (*facts["rows"], *episodes["rows"])]
        marks = ",".join("?" * len(listed))  # at most REVIEW_FACTS_MAX + REVIEW_EPISODES
        words = {
            r["id"]: r["text"]
            for r in db.execute(f"SELECT id, text FROM memory WHERE id IN ({marks})", listed)
        }
    out: KeepReview = {
        "space_id": space_id,
        "items": [_item(r, words) for r in facts["rows"]] + [_item(r, words) for r in episodes["rows"]],
        "facts": facts["total"],
        "episodes": episodes["total"],
        "decisions": decisions.listed(daemon, space_id),
    }
    days = daemon.settings.episode_days()
    if days is not None:
        out["episode_days"] = days
    return out


#: The most one call names: every memory listed, and every answer a plan can hold.
CALLS_MAX = REVIEW_FACTS_MAX + REVIEW_EPISODES + decisions.ANSWERS_MAX
FIXED = "A signed card or a rule is not forgotten: a signature stays on record and a rule holds."


def _ids(raw: Any, side: str) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list) or not all(isinstance(i, str) for i in raw):
        raise ApiError("bad_request", f"send {side} as a list of memory ids")
    if len(raw) > CALLS_MAX:
        raise ApiError("bad_request", f"a review names at most {CALLS_MAX} {side}")
    return list(dict.fromkeys(raw))


def _revs(raw: Any) -> dict[str, str]:
    if raw is None:
        return {}
    if not isinstance(raw, dict) or not all(isinstance(v, str) for v in raw.values()):
        raise ApiError("bad_request", "send revs as an object: each memory id to the revision you reviewed")
    if len(raw) > CALLS_MAX:
        raise ApiError("bad_request", f"revs names at most {CALLS_MAX} memories")
    return {str(k): v for k, v in raw.items()}


def _shown(raw: Any) -> int | None:
    if raw is None:
        return None
    if isinstance(raw, bool) or not isinstance(raw, int) or raw < 0:
        raise ApiError("bad_request", "send drop_exchanges as the number of exchanges you were shown")
    return raw


def apply(daemon: Daemon, space_id: str, body: dict[str, Any]) -> KeepApplied:
    """The person's calls, in one transaction: every id is checked first (this project's own memory or
    decision; `core` names facts only; a decision dropped is an answer, never a card or a rule; nothing
    in both; the words as reviewed, ADR 0058), then `drop` goes to the trash (an answer is forgotten)
    and `core` moves to core. Nothing changes when one call does not read, is stale, or the work stops
    halfway. With `drop_exchanges`, the number of exchanges the person was shown, every exchange of the
    project goes, the unlisted ones too, and the pages she wrote about them stay; another number now is
    stale."""
    with daemon.store.tx() as db:
        _open(daemon, space_id)
        drop, core = _ids(body.get("drop"), "drop"), _ids(body.get("core"), "core")
        revs = _revs(body.get("revs"))
        shown = _shown(body.get("drop_exchanges"))
        both = set(drop) & set(core)
        if both:
            raise ApiError("bad_request", "a memory is either dropped or made core, not both")
        if any(decisions.is_decision(i) for i in core):
            raise ApiError("bad_request", "only a fact goes to core; a decision stays with its project")
        asked = [i for i in drop if decisions.is_decision(i)]
        drop = [i for i in drop if not decisions.is_decision(i)]
        stale: list[str] = []
        if asked:
            carried = {d["id"]: d for d in decisions.listed(daemon, space_id)}
            for item_id in asked:
                d = carried.get(item_id)
                if d is None:
                    raise ApiError("unknown_ref", "no such decision in this project")
                if d["fixed"]:
                    raise ApiError("bad_request", FIXED)
                if revs.get(item_id) != d["rev"]:
                    stale.append(item_id)
        for mem_id in (*drop, *core):
            row = db.execute("SELECT space_id, kind, text FROM memory WHERE id = ?", (mem_id,)).fetchone()
            if row is None or row["space_id"] != space_id:
                raise ApiError("unknown_ref", "no such memory in this project")
            if mem_id in core and row["kind"] != "fact":
                raise ApiError("bad_request", "only a fact goes to core; an exchange stays in its project")
            if revs.get(mem_id) != rev(row["text"]):
                stale.append(mem_id)
        every = shown is not None and shown != daemon.memory.counts(space_id)["episodes"]
        if stale or every:
            raise Stale(stale, review(daemon, space_id))
        # first: one that is named in `drop` too goes with all the others, and is not forgotten by itself
        cleared = daemon.memory.clear_exchanges(space_id) if shown is not None else []
        for mem_id in drop:
            if mem_id not in cleared:
                daemon.memory.delete(space_id, mem_id)
        drop = list(dict.fromkeys([*drop, *cleared]))
        for mem_id in core:
            daemon.memory.make_core(space_id, mem_id)
        if asked:
            spec, _ = decisions.signed(daemon, space_id)
            assert spec is not None  # an answer is listed only from a signed build-up
            asked_ids = [i.removeprefix(decisions.ANSWER) for i in asked]
            decisions.forget(daemon, space_id, spec["buildup_id"], asked_ids)
    dropped = [*drop, *asked]
    return {"space_id": space_id, "dropped": dropped, "made_core": core, "review": review(daemon, space_id)}
