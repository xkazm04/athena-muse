"""The report's versions (ADR 0045): every change to a project's report is a new version, never an edit
of one. A version is saved when Athena composes, when a saved layout is reused, when the person pins,
edits or rolls back, and when forgetting a source takes parts off the report.

Each version keeps the key of the layout catalogue (its question and the record kinds its parts bind;
the vocabulary is in the spec), how each part came to be there (`BlockMade`), why it was saved, and,
for a reused or rolled-back one, the layout it came from. Pruning keeps the current version, every
version a pin saved, and the newest VERSIONS_KEPT others, so the version before the current one is
always there to roll back to. A version saved before this ADR reads as a composition."""

from __future__ import annotations

import json
import sqlite3
from typing import Any, cast

from athena.clock import now_iso
from athena.contracts import (
    VERSIONS_KEPT,
    Block,
    BlockMade,
    RecordBy,
    RecordKind,
    ReportReuse,
    ReportSaved,
    ReportSpec,
    ReportVersion,
)
from athena.store import Store

_MADE: frozenset[str] = frozenset(("composed", "reused", "edited"))
_SAVED: frozenset[str] = frozenset(("composed", "reused", "pinned", "edited", "rollback", "forgot"))


#: The config list whose entries each carry a binding: a pipeline's stages, an error-cost part's sides, a
#: trend's rows.
SUBPARTS: dict[str, str] = {"pipeline": "stages", "error_cost": "sides", "trend": "rows"}


def bindings(block: Block) -> list[dict[str, Any]]:
    """Every binding a part reads: its own, each of its stages, sides or rows, and a gauge's whole."""
    out: list[dict[str, Any]] = []
    if isinstance(block.get("binding"), dict):
        out.append(cast("dict[str, Any]", block["binding"]))
    if isinstance(block["config"].get("of"), dict):
        out.append(block["config"]["of"])
    for sub in block["config"].get(SUBPARTS.get(block["kind"], ""), None) or []:
        if isinstance(sub, dict) and isinstance(sub.get("binding"), dict):
            out.append(sub["binding"])
    return out


def bound_kinds(spec: ReportSpec) -> list[RecordKind]:
    """The record kinds a layout's parts bind, sorted: the catalogue's key, with question and vocabulary."""
    kinds = {b["kind"] for block in spec["blocks"] for b in bindings(block) if isinstance(b.get("kind"), str)}
    return cast("list[RecordKind]", sorted(kinds))


def signature(block: Block) -> str:
    """What a part shows: its kind, what it reads and how, and how it is drawn (its variant, when it names
    one: a part without one keeps the signature it always had); never its id, title, width or place."""
    shown: list[Any] = [block["kind"], block.get("binding"), block["config"]]
    if block.get("variant") is not None:
        shown.append(block["variant"])
    return json.dumps(shown, sort_keys=True)


def marks(
    spec: ReportSpec, before: ReportSpec | None, before_made: dict[str, BlockMade], fresh: BlockMade
) -> dict[str, BlockMade]:
    """How each part of `spec` came to be there: a part the version before held, by id and unchanged,
    keeps its mark (reused when it had none); any other is `fresh`."""
    old = {b["id"]: b for b in before["blocks"]} if before else {}
    out: dict[str, BlockMade] = {}
    for block in spec["blocks"]:
        was = old.get(block["id"])
        if was is not None and signature(was) == signature(block):
            out[block["id"]] = before_made.get(block["id"], "reused")
        else:
            out[block["id"]] = fresh
    return out


def made_of(raw: Any) -> dict[str, BlockMade]:
    """A stored `made` column read back; empty when absent or unreadable."""
    try:
        made = json.loads(raw) if isinstance(raw, str) else None
    except ValueError:
        made = None
    if not isinstance(made, dict):
        return {}
    return {k: cast("BlockMade", v) for k, v in made.items() if isinstance(k, str) and v in _MADE}


def save(
    db: sqlite3.Connection,
    space_id: str,
    spec: ReportSpec,
    *,
    by: RecordBy,
    saved: ReportSaved,
    made: dict[str, BlockMade],
    pinned: bool = False,
    reused: ReportReuse | None = None,
) -> int:
    """Appends one version inside the caller's transaction, prunes, and answers its number."""
    version = int(
        db.execute(
            "SELECT COALESCE(MAX(version), 0) + 1 AS v FROM reports WHERE space_id = ?", (space_id,)
        ).fetchone()["v"]
    )
    db.execute(
        "INSERT INTO reports(space_id, version, spec, composed_at, by, question, kinds, made, saved, pinned,"
        " reused) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        (
            space_id,
            version,
            json.dumps(spec, ensure_ascii=False),
            now_iso(),
            by,
            spec.get("question"),
            json.dumps(bound_kinds(spec)),
            json.dumps({b["id"]: made.get(b["id"], "composed") for b in spec["blocks"]}),
            saved,
            1 if pinned else 0,
            json.dumps(reused) if reused is not None else None,
        ),
    )
    prune(db, space_id)
    return version


def prune(db: sqlite3.Connection, space_id: str) -> int:
    """Drops the unpinned versions past the newest VERSIONS_KEPT; never the current one or a pinned one."""
    return db.execute(
        "DELETE FROM reports WHERE space_id = ? AND COALESCE(pinned, 0) = 0 AND version NOT IN ("
        "  SELECT version FROM reports WHERE space_id = ? AND COALESCE(pinned, 0) = 0"
        "  ORDER BY version DESC LIMIT ?"
        ") AND version < (SELECT MAX(version) FROM reports WHERE space_id = ?)",
        (space_id, space_id, VERSIONS_KEPT, space_id),
    ).rowcount


def _spec(raw: Any) -> ReportSpec | None:
    try:
        spec = json.loads(raw)
    except (TypeError, ValueError):
        return None
    return (
        cast("ReportSpec", spec) if isinstance(spec, dict) and isinstance(spec.get("blocks"), list) else None
    )


def _reuse(raw: Any) -> ReportReuse | None:
    try:
        reused = json.loads(raw) if isinstance(raw, str) else None
    except ValueError:
        return None
    if not isinstance(reused, dict):
        return None
    ok = isinstance(reused.get("space_id"), str) and isinstance(reused.get("version"), int)
    return cast("ReportReuse", reused) if ok else None


def _listed(row: sqlite3.Row, current: int) -> ReportVersion | None:
    spec = _spec(row["spec"])
    if spec is None:
        return None
    kinds = row["kinds"]
    out: ReportVersion = {
        "version": row["version"],
        "saved_at": row["composed_at"],
        "by": row["by"],
        "saved": row["saved"] if row["saved"] in _SAVED else "composed",
        "title": spec.get("title") if isinstance(spec.get("title"), str) else "",
        "blocks": len(spec["blocks"]),
        "kinds": json.loads(kinds) if isinstance(kinds, str) else bound_kinds(spec),
        "pinned": bool(row["pinned"]),
        "current": row["version"] == current,
    }
    question = row["question"] if row["question"] is not None else spec.get("question")
    if isinstance(question, str) and question:
        out["question"] = question
    reused = _reuse(row["reused"])
    if reused is not None:
        out["reused"] = reused
    return out


def listing(store: Store, space_id: str) -> list[ReportVersion]:
    """Every kept version of the project's report, newest first."""
    rows = store.query("SELECT * FROM reports WHERE space_id = ? ORDER BY version DESC", (space_id,))
    current = rows[0]["version"] if rows else 0
    return [v for v in (_listed(r, current) for r in rows) if v is not None]


def one(store: Store, space_id: str, version: int) -> sqlite3.Row | None:
    rows = store.query("SELECT * FROM reports WHERE space_id = ? AND version = ?", (space_id, version))
    return rows[0] if rows else None
