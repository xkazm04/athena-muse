"""The words of a report part the window leaves out, and why (`report/validate.py`): the part named by its
title (data) or its kind, then the reason. Coded so far: the reasons the figures in panels added (a tile,
a trend's rows, a graph, a gauge, an evidence matrix, a map, a gallery); the older reasons read as
written (`common.text`). And a pin refused because a tile holds a part the person pinned
(`report/layouts.py`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # One part left out: who, then why.
    "report.reason": "{who}: {why}.",
    "report.who.title": "“{title}”",
    "report.who.part": "A part",
    "report.who.stat": "A stat part",
    "report.who.trend": "A trend part",
    "report.who.queue": "A queue part",
    "report.who.pipeline": "A pipeline part",
    "report.who.list": "A list part",
    "report.who.thread": "A thread part",
    "report.who.cards": "A cards part",
    "report.who.callout": "A callout part",
    "report.who.range": "A range part",
    "report.who.distribution": "A distribution part",
    "report.who.error_cost": "A error_cost part",
    "report.who.graph": "A graph part",
    "report.who.gauge": "A gauge part",
    "report.who.matrix": "A matrix part",
    "report.who.map": "A map part",
    "report.who.gallery": "A gallery part",
    "report.who.table": "A table part",
    "report.who.checklist": "A checklist part",
    "report.who.timeline": "A timeline part",
    # The tile a part fills.
    "report.tile.not_id": "its tile is not a tile's id",
    "report.tile.no_blueprint": "it fills the tile “{tile}”, but this project has no blueprint",
    "report.tile.unknown": "the blueprint has no tile “{tile}”",
    "report.tile.other": "its id is the tile “{id}”, yet it fills “{tile}”",
    "report.tile.taken": "another part already fills the tile “{tile}”; the first was kept",
    "report.tile.pinned": "the tile “{tile}” holds a part you pinned (“{title}”); unpin it first",
    # A trend's rows.
    "report.rows.count": "a trend's rows are 2 to {most}",
    "report.rows.not_row": "one of its rows is not a row",
    "report.rows.series": "each of a trend's rows draws a series",
    # Each figure's own contract.
    "report.graph.kind": "a graph draws promises or requests, which name what they wait on",
    "report.graph.label": "{kind} entries have no {field} to name their work by",
    "report.gauge.no_whole": "a gauge of a reading takes no whole: its range is its readings'",
    "report.gauge.whole": "a gauge of a count names the whole it is counted of (`of`)",
    "report.gauge.whole_count": "a gauge's whole is a count",
    "report.gauge.agg": "a gauge sets the last reading or a count on its range, not {agg}",
    "report.matrix.kind": "an evidence matrix reads findings",
    "report.map.kind": "a map draws readings, which name their place",
    "report.gallery.kind": "a gallery shows the project's files",
    "report.gallery.limit": "it asks to show {asked} pictures; a gallery shows 1 to {most}",
    "report.table.columns": "a table shows 1 to {most} columns, each named in words",
    "report.table.column": "{kind} entries have no {field} to show as a column",
    "report.table.heads": "a table's heads are words, one over each column",
    "report.table.sort": "a table sorts by one of its columns, up or down",
    "report.checklist.kind": "a checklist ticks the items of one list",
    "report.timeline.kind": "a timeline draws the items of one list, or events",
    # How a part is drawn for its situation (ADR NEXT-a, lumen.md).
    "report.variant.none": "a {kind} part is drawn one way and takes no variant",
    "report.variant.unknown": "a {kind} part is drawn as {ways}, not as “{variant}”",
}
