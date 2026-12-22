"""Forgetting a source (ADR 0045): the person takes back what one source told a project. Its revisions
are removed, and the report's parts that read only that source go with them, so nothing on the page
keeps standing on what was forgotten.

A part "reads only" the source when every record it reads now (the latest revision of each key it
matches) came from that source. A pipeline (or an error-cost part, ADR 0046) loses only the stages
(sides) that read only it, and goes whole when none is left. A part that also reads records from
anyone else stays: its figures are computed again without the forgotten ones. The report saves a
version without those parts first, so a shape change that follows does not recompose over them."""

from __future__ import annotations

import typing
from typing import TYPE_CHECKING, Any, cast

from athena import regions
from athena.contracts import (
    Binding,
    Block,
    ForgetSourceBody,
    OriginKind,
    RecordOrigin,
    ReportSpec,
    SourceForgotten,
)
from athena.errors import ApiError
from athena.records.store import origin_for
from athena.report import compute, versions
from athena.report.validate import answer_first

if TYPE_CHECKING:
    from athena.app import Daemon


def _origin(body: Any) -> RecordOrigin:
    raw = body.get("origin") if isinstance(body, dict) else None
    kinds: tuple[OriginKind, ...] = typing.get_args(OriginKind)
    if not isinstance(raw, dict) or raw.get("kind") not in kinds:
        raise ApiError(
            "bad_request", f"name the source to forget as origin: one of {', '.join(kinds)}, and its ref"
        )
    return origin_for("person", {"kind": raw["kind"], "ref": raw.get("ref", "")})


def _only(daemon: Daemon, space_id: str, binding: dict[str, Any], origin: RecordOrigin) -> bool:
    items = compute.matching(daemon.records, space_id, cast("Binding", binding))
    return bool(items) and all(i.get("origin") == origin for i in items)


def _without(
    daemon: Daemon, space_id: str, spec: ReportSpec, origin: RecordOrigin
) -> tuple[list[Block], list[str]]:
    """The report's parts once the source is forgotten, and the ids of those taken off."""
    kept: list[Block] = []
    dropped: list[str] = []
    for block in spec["blocks"]:
        key = versions.SUBPARTS.get(block["kind"])
        subs = block["config"].get(key) if key else None
        if key and isinstance(subs, list):  # a pipeline's stages, an error-cost part's sides
            left = [s for s in subs if not _only(daemon, space_id, s["binding"], origin)]
            if not left or (block["kind"] == "trend" and len(left) < 2):  # a trend's rows are two or more
                dropped.append(block["id"])
            elif len(left) < len(subs):
                kept.append({**block, "config": {**block["config"], key: left}})
            else:
                kept.append(block)
            continue
        binding = block.get("binding")
        if isinstance(binding, dict) and _only(daemon, space_id, dict(binding), origin):
            dropped.append(block["id"])
        else:
            kept.append(block)
    return kept, dropped


def forget_source(daemon: Daemon, space_id: str, body: ForgetSourceBody) -> SourceForgotten:
    """Removes the source's revisions and the report's parts that read only them."""
    from athena.report import compose

    daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
    origin = _origin(body)
    held = daemon.store.query(
        "SELECT COUNT(*) AS n FROM records WHERE space_id = ? AND origin_kind = ? AND origin_ref = ?",
        (space_id, origin["kind"], origin["ref"]),
    )[0]["n"]
    if not held:
        raise ApiError("bad_request", "nothing this project keeps came from that source")
    out: SourceForgotten = {"revisions": 0, "dropped": []}
    kinds = daemon.records.kinds(space_id)
    if kinds:
        with daemon.store.tx() as db:
            current, _, _ = compose._current(daemon, space_id, kinds)
            kept, dropped = _without(daemon, space_id, current, origin)
            if kept != current["blocks"]:
                spec: ReportSpec = {**current, "blocks": answer_first(kept)}
                made = versions.marks(spec, current, compose._made_now(daemon, space_id, current), "edited")
                out["version"] = versions.save(db, space_id, spec, by="person", saved="forgot", made=made)
                if dropped:
                    marks = ",".join("?" * len(dropped))
                    db.execute(
                        f"DELETE FROM report_pins WHERE space_id = ? AND block_id IN ({marks})",
                        (space_id, *dropped),
                    )
            out["dropped"] = dropped
    out["revisions"] = daemon.records.forget_source(space_id, origin)
    if "version" in out:
        regions.report_arranged(daemon.events, daemon.store, space_id)
    return out
