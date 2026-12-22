"""The layout catalogue and empty patterns (ADR 0045).

Every saved version of a report is an entry of the catalogue, keyed by the question it answers, the
record kinds its parts bind and the vocabulary it was written in. When the person names a question,
a saved layout that answers it is reused before any model is asked, so an exact hit spends no tokens
on layout:

- **exact**: the layout binds exactly the kinds the project keeps;
- **compatible**: it binds a part of them, so every binding still reads here.

This project's own versions are looked at first. Another project's layouts are looked at only when the
person names that project, and then only as empty patterns: no values (there never are any in a
layout), no report title or callout (they speak of that project), and no part whose filter names a
record's own words, such as one creator's key. A filter on the kit's own words (a verdict, a state, a
metric's name) or on yes, no or absent stays, since it says what to count, not what was counted."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from athena import regions
from athena.contracts import (
    VOCAB,
    Block,
    BlockMade,
    PatternFit,
    RecordBy,
    RecordKind,
    ReportPattern,
    ReportPatternList,
    ReportReuse,
    ReportSpec,
    ReportView,
)
from athena.errors import ApiError
from athena.report import versions
from athena.report.tiles import ids as tiles_of
from athena.report.validate import check, key_in, rules

if TYPE_CHECKING:
    from athena.app import Daemon

#: The fields whose filter values are the kit's own words (an enumeration, a metric's name, a unit),
#: never a record's; an empty pattern keeps a filter on them.
KIT_WORDS: dict[str, frozenset[str]] = {
    "track": frozenset({"verdict"}),
    "thread": frozenset({"channel"}),
    "agreement": frozenset({"state", "plan"}),
    "render": frozenset({"state"}),
    "stat": frozenset({"metric", "unit"}),
    "request": frozenset({"status"}),
    "commitment": frozenset({"status"}),
    "event": frozenset({"status"}),
    "rsvp": frozenset({"answer"}),
}


class Hit(NamedTuple):
    space_id: str
    version: int
    fit: PatternFit
    spec: ReportSpec


def _said(question: str) -> str:
    """A question as the catalogue compares it: case, spacing and a closing mark do not count."""
    return " ".join(question.casefold().split()).rstrip("?").strip()


def holds_values(binding: dict[str, Any]) -> bool:
    """Whether a binding's filter names a record's own words (a key, a title, a name)."""
    words = KIT_WORDS.get(str(binding.get("kind")), frozenset())
    filt = binding.get("filter") or {}
    return any(isinstance(v, str) and field not in words for field, v in filt.items())


def empty(spec: ReportSpec) -> tuple[ReportSpec, list[str]]:
    """The layout as an empty pattern, and the ids of the parts it could not carry."""
    kept, dropped = [], []
    for block in spec["blocks"]:
        if block["kind"] == "callout" or any(holds_values(b) for b in versions.bindings(block)):
            dropped.append(block["id"])
        else:  # a tile is one project's blueprint: a pattern carries none
            kept.append(cast("Block", {k: v for k, v in block.items() if k != "tile"}))
    out: ReportSpec = {"v": 1, "vocab": spec.get("vocab", VOCAB), "title": "", "blocks": kept}
    if isinstance(spec.get("question"), str) and spec.get("question"):
        out["question"] = spec["question"]
        if spec.get("question_key"):
            out["question_key"] = spec["question_key"]
    return out, dropped


def _rows(daemon: Daemon, space_id: str) -> list[tuple[int, str, ReportSpec]]:
    """(version, question, spec) of every version that names a question, newest first."""
    out = []
    for row in daemon.store.query(
        "SELECT version, question, spec FROM reports WHERE space_id = ? ORDER BY version DESC", (space_id,)
    ):
        try:
            spec = json.loads(row["spec"])
        except ValueError:
            continue
        if not isinstance(spec, dict) or not isinstance(spec.get("blocks"), list):
            continue
        question = row["question"] or spec.get("question")
        if isinstance(question, str) and question:
            out.append((int(row["version"]), question, cast("ReportSpec", spec)))
    return out


def _layout(spec: ReportSpec) -> list[str]:
    return [versions.signature(b) for b in spec["blocks"]]


def lookup(
    daemon: Daemon,
    source: str,
    question: str,
    kinds: list[RecordKind],
    *,
    emptied: bool,
    unlike: ReportSpec | None = None,
    tiles: list[str] | None = None,
) -> Hit | None:
    """The newest layout of `source` that answers `question` over `kinds` (exact first, then compatible)
    and passes the door and the design rules whole here; never one that shows what `unlike` shows."""
    want, kept = _said(question), set(kinds)
    compatible: Hit | None = None
    for version, asked, raw in _rows(daemon, source):
        if _said(asked) != want or raw.get("vocab") != VOCAB:
            continue
        spec = empty(raw)[0] if emptied else raw
        bound = set(versions.bound_kinds(spec))
        if not bound or not bound <= kept:
            continue
        checked = check(spec, kinds, tiles=tiles)
        if checked.default or checked.reasons or rules({**checked.spec, "question": asked}):
            continue
        if unlike is not None and _layout(checked.spec) == _layout(unlike):
            continue  # the layout on the page now: reusing it would change nothing
        if bound == kept:
            return Hit(source, version, "exact", checked.spec)
        if compatible is None:
            compatible = Hit(source, version, "compatible", checked.spec)
    return compatible


def reuse(
    daemon: Daemon, space_id: str, question: str | None, reuse_from: str | None, by: RecordBy = "person"
) -> ReportView | None:
    """A saved layout for the person's question, saved as the newest version before any model is asked;
    None when none fits. This project's versions first, then the empty patterns of `reuse_from`."""
    from athena.report import compose  # compose's view and pins; it reaches this module only lazily

    kinds = compose.kinds_of(daemon, space_id)
    name = daemon.spaces.get(space_id)["name"]
    current, _, _ = compose._current(daemon, space_id, kinds)
    asked = question or current.get("question")
    other = reuse_from if reuse_from and reuse_from != space_id else None
    if other is not None:
        daemon.spaces.get(other)  # unknown_ref for a project that is not there
    if not asked:
        if other is not None:
            raise ApiError("bad_request", "name the question the layout should answer")
        return None
    held = tiles_of(daemon, space_id)
    hit = lookup(daemon, space_id, asked, kinds, emptied=False, unlike=current, tiles=held)
    if hit is None and other is not None:
        hit = lookup(daemon, other, asked, kinds, emptied=True, unlike=current, tiles=held)
    if hit is None:
        return None
    spec: ReportSpec = {**hit.spec, "question": asked}
    if spec.get("question_key") and key_in(spec["question_key"], asked) is None:
        del spec["question_key"]  # the saved layout's key words are not in this question
    if hit.space_id != space_id or not spec["title"]:
        spec["title"] = name  # another project's title speaks of that project
    with daemon.store.tx() as db:
        current, _, _ = compose._current(daemon, space_id, kinds)
        spec = compose._carry_pins(spec, current, compose._pins(daemon, space_id))
        made: dict[str, BlockMade] = {b["id"]: "reused" for b in spec["blocks"]}
        reused: ReportReuse = {"space_id": hit.space_id, "version": hit.version, "fit": hit.fit}
        versions.save(db, space_id, spec, by=by, saved="reused", made=made, reused=reused)
    regions.report_arranged(daemon.events, daemon.store, space_id)
    return compose._view(daemon, space_id, kinds)


def patterns(daemon: Daemon, space_id: str) -> ReportPatternList:
    """The project's layouts as empty patterns, newest first, one per question and kind set: what the
    person may take to another project, given only when asked for."""
    daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
    out: list[ReportPattern] = []
    seen: set[tuple[str, tuple[str, ...], int]] = set()
    for version, asked, raw in _rows(daemon, space_id):
        spec = empty(raw)[0]
        if not spec["blocks"]:
            continue
        kinds = versions.bound_kinds(spec)
        vocab = int(raw.get("vocab", VOCAB))
        key = (_said(asked), tuple(kinds), vocab)
        if key in seen:
            continue
        seen.add(key)
        out.append({"question": asked, "kinds": kinds, "vocab": vocab, "version": version, "spec": spec})
    return {"patterns": out}
