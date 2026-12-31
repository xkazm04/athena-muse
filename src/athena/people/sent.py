"""The reports other people sent (ADR 0066): each version of the report of a project somebody else owns.

What crosses is the layout: a title and parts, each bound to records. The records cross by themselves, so
the figures are worked out here, from this copy, when a version is opened: they are never the sender's words
about a number. An old version therefore shows today's figures in its old arrangement, and says so."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

from athena.clock import now_iso
from athena.contracts import VOCAB, ReportView, SentReport, SentReports, SentReportView
from athena.errors import ApiError

if TYPE_CHECKING:
    import sqlite3

    from athena.app import Daemon

_COLUMNS = (
    "SELECT r.share_id, r.version, r.title, r.blocks, r.received, p.space_id, p.owner_name, s.name AS project"
    " FROM people_reports AS r JOIN people_projects AS p ON p.share_id = r.share_id"
    " JOIN spaces AS s ON s.id = p.space_id"
)


def _report(row: sqlite3.Row) -> SentReport:
    return {
        "share_id": str(row["share_id"]),
        "space_id": str(row["space_id"]),
        "project": str(row["project"]),
        "owner_name": str(row["owner_name"]),
        "version": int(row["version"]),
        "title": str(row["title"]),
        "parts": len(json.loads(row["blocks"])),
        "received": str(row["received"]),
    }


def every(daemon: Daemon) -> SentReports:
    """Every version of every project, the newest first."""
    rows = daemon.store.query(f"{_COLUMNS} ORDER BY r.received DESC, r.version DESC")
    return {"items": [_report(r) for r in rows]}


def one(daemon: Daemon, share_id: str, version: int) -> SentReportView:
    """One version with its figures, worked out from this copy's records now."""
    # the report reads the projects' parts, which read the people: imported when it is asked for
    from athena.records.store import ReadOnce
    from athena.report import compose, compute, validate

    rows = daemon.store.query(f"{_COLUMNS} WHERE r.share_id = ? AND r.version = ?", (share_id, version))
    if not rows:
        raise ApiError("unknown_ref", "no such report was sent here")
    report = _report(rows[0])
    space_id = report["space_id"]
    raw = {"v": 1, "vocab": VOCAB, "title": report["title"], "blocks": json.loads(rows[0]["blocks"])}
    checked = validate.check(raw, compose.kinds_of(daemon, space_id), report["project"])
    records, files = ReadOnce(daemon.records), compose.files_of(daemon, space_id, checked.spec["blocks"])
    view: ReportView = {
        "spec": checked.spec,
        "default": checked.default,
        "rendered_at": now_iso(),
        "dropped": len(checked.reasons),
        "reasons": checked.reasons,
        "values": {
            b["id"]: compute.value(records, space_id, b, [], files=files) for b in checked.spec["blocks"]
        },
        "pinned": [],
        "version": version,
        "made": {b["id"]: "composed" for b in checked.spec["blocks"]},
    }
    return {"report": report, "view": view}
