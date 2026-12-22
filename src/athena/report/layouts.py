"""Keeping what worked, and taking it along.

- **A reply's part, pinned onto the report.** A report part she showed in a reply (ADR 0022) can be pinned
  onto the project's report. It passes the report's door again over the kinds kept now, joins the report
  as its last part, is pinned, and saves a version (ADR 0045). A part the report already shows is
  pinned where it stands rather than shown twice. The figures in the reply stay the ones of that moment;
  on the report they are computed now. A part that fills a blueprint tile takes that tile on the
  report: the part that filled it leaves, unless the person pinned it, which refuses the pin.
- **Layouts and preferences to take along** (`GET /export/layouts`). Each project's report as a layout,
  emptied as a pattern is (no title, no callout, no part whose filter names a record's own words), its
  pins and its empty patterns; and the person's look and Athena's manner. No figure, record, brief,
  memory, conversation or key: the full bundle is `GET /export`."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from athena import regions
from athena.clock import now_iso
from athena.contracts import (
    BLOCKS_MAX,
    LAYOUTS_SCHEMA,
    VERSION,
    Block,
    BlockMade,
    ExportLeftOut,
    LayoutsExport,
    PinPartBody,
    ProjectLayout,
    ReportSpec,
    ReportView,
)
from athena.errors import ApiError
from athena.report import patterns, tiles, versions
from athena.report.validate import check

if TYPE_CHECKING:
    from athena.app import Daemon

#: What a layouts export never carries, said in its manifest.
LEFT_OUT: tuple[ExportLeftOut, ...] = (
    {"what": "every figure", "why": "a layout holds none; the figures are counted from records when shown"},
    {
        "what": "parts whose filter names a record's own words, and each report's title and callout",
        "why": "they speak of one project's records, not of how its report is laid out",
    },
    {
        "what": "records, briefs, memory, conversations, files, accounts and keys",
        "why": "layouts and preferences only; the full bundle is GET /export, and keys never leave",
    },
)


def _shown_part(daemon: Daemon, space_id: str, turn_id: str, part_id: str) -> Block:
    turn = daemon.conversation.get(space_id, turn_id)
    if turn is None:
        raise ApiError("unknown_ref", "there is no such reply in this project")
    for part in turn.get("parts") or []:
        if part.get("kind") != "blocks":
            continue
        for block in part["shown"]["blocks"]:  # type: ignore[typeddict-item]
            if block.get("id") == part_id:
                return block
    raise ApiError("unknown_ref", f"that reply shows no part “{part_id}”")


def pin_part(daemon: Daemon, space_id: str, body: PinPartBody) -> ReportView:
    """Pins a reply's part onto the report: it joins as the last part (or is the part already there that
    shows the same), is pinned, and a version is saved."""
    from athena.report import compose

    turn_id = body.get("turn_id") if isinstance(body, dict) else None
    part_id = body.get("part_id") if isinstance(body, dict) else None
    if not isinstance(turn_id, str) or not isinstance(part_id, str):
        raise ApiError("bad_request", "send turn_id and part_id")
    kinds = compose.kinds_of(daemon, space_id)
    shown = _shown_part(daemon, space_id, turn_id, part_id)
    held = tiles.ids(daemon, space_id)
    checked = check({"v": 1, "blocks": [{**shown, "id": f"reply-{turn_id}-{part_id}"}]}, kinds, tiles=held)
    if checked.default:
        why = " ".join(checked.reasons) or "it cannot be shown on the report"
        raise ApiError("bad_request", f"that part cannot join the report now: {why}")
    part = checked.spec["blocks"][0]
    tile = part.get("tile")
    with daemon.store.tx() as db:
        current, _, _ = compose._current(daemon, space_id, kinds)
        same = next(
            (
                b
                for b in current["blocks"]
                if versions.signature(b) == versions.signature(part) and b.get("tile") == tile
            ),
            None,
        )
        made = compose._made_now(daemon, space_id, current)
        holder = next((b for b in current["blocks"] if tile is not None and b.get("tile") == tile), None)
        if same is not None:
            spec: ReportSpec = current
            block_id = same["id"]
        elif holder is not None:  # the reply's part takes the tile; the part that filled it leaves
            if holder["id"] in compose._pins(daemon, space_id):
                raise ApiError(
                    "bad_request",
                    f"the tile “{tile}” holds a part you pinned (“{holder['title']}”); unpin it first",
                )
            spec = {**current, "blocks": [part if b is holder else b for b in current["blocks"]]}
            block_id = part["id"]
            made = {**made, block_id: "reused"}
        else:
            if len(current["blocks"]) >= BLOCKS_MAX:
                raise ApiError(
                    "bad_request", f"the report holds at most {BLOCKS_MAX} parts; take one off first"
                )
            spec = {**current, "blocks": [*current["blocks"], part]}
            block_id = part["id"]
            made = {**made, block_id: "reused"}  # carried from the reply, not composed for this report
        db.execute(
            "INSERT OR IGNORE INTO report_pins(space_id, block_id, pinned_at) VALUES (?,?,?)",
            (space_id, block_id, now_iso()),
        )
        marks: dict[str, BlockMade] = {b["id"]: made.get(b["id"], "composed") for b in spec["blocks"]}
        versions.save(db, space_id, spec, by="person", saved="pinned", made=marks, pinned=True)
    regions.report_arranged(daemon.events, daemon.store, space_id)
    return compose._view(daemon, space_id, kinds)


def _project(daemon: Daemon, space: dict[str, Any]) -> ProjectLayout | None:
    from athena.report import compose

    kinds = daemon.records.kinds(space["id"])
    if not kinds:
        return None
    current, default, _ = compose._current(daemon, space["id"], kinds)
    spec, _ = patterns.empty(current)
    ids = {b["id"] for b in spec["blocks"]}
    return {
        "id": space["id"],
        "name": space["name"],
        "kinds": kinds,
        "default": default,
        "spec": spec,
        "pinned": [p for p in compose._pins(daemon, space["id"]) if p in ids],
        "patterns": patterns.patterns(daemon, space["id"])["patterns"],
    }


def export_layouts(daemon: Daemon, now: datetime | None = None) -> LayoutsExport:
    """Every project's report layout, its pins and empty patterns, and the person's look and manner."""
    projects = [p for p in (_project(daemon, dict(s)) for s in daemon.spaces.list()) if p is not None]
    stamp = (now or datetime.now(UTC)).astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
    return {
        "manifest": {
            "format": "athena-layouts",
            "schema": LAYOUTS_SCHEMA,
            "version": VERSION,
            "exported": stamp,
            "left_out": list(LEFT_OUT),
        },
        "preferences": {"look": daemon.settings.look(), "manner": daemon.settings.manner()},
        "projects": projects,
    }
