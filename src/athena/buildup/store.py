"""The build-ups table and the workspaces table (ADR 0091), following the drafts' pattern: one row per
build-up, its kept fields as JSON in `body`; the wire view is computed from them on every read. Both
tables are erased with the project (spaces.erase) and carried by an export."""

from __future__ import annotations

import json
import re
from typing import Any, cast

from athena.buildup import BUILDUP_PREFIX
from athena.clock import mint, now_iso
from athena.contracts import WorkspaceSpec
from athena.errors import ApiError
from athena.store import Store

BUILDUP_ID = re.compile(re.escape(BUILDUP_PREFIX) + r"[0-9a-f]{12}")

#: What a row keeps. The blueprint, the picture, the signature, the carry and the previews are computed.
Kept = dict[str, Any]


class BuildUps:
    def __init__(self, store: Store) -> None:
        self._store = store

    def create(self, kept: Kept) -> Kept:
        buildup_id = mint(BUILDUP_PREFIX)
        now = now_iso()
        row = {**kept, "id": buildup_id, "rev": 1, "created": now, "updated": now}
        self._store.run(
            "INSERT INTO buildups(id, space_id, state, body, created, updated) VALUES (?,?,?,?,?,?)",
            (buildup_id, row.get("space_id") or row.get("grows"), row["state"], json.dumps(row), now, now),
        )
        return row

    def get(self, buildup_id: str) -> Kept:
        """The kept build-up, or ApiError("unknown_ref")."""
        rows = self._store.query("SELECT body FROM buildups WHERE id = ?", (buildup_id,))
        if not rows:
            raise ApiError("unknown_ref", "there is no such build-up")
        return cast("Kept", json.loads(rows[0]["body"]))

    def put(self, kept: Kept, *, bump: bool = True) -> Kept:
        """Writes the build-up back, one revision on (`bump`) and `updated` stamped; answers it as kept."""
        row = dict(kept)
        if bump:
            row["rev"] = int(row["rev"]) + 1
        row["updated"] = now_iso()
        if (
            self._store.run(
                "UPDATE buildups SET space_id = ?, state = ?, body = ?, updated = ? WHERE id = ?",
                (
                    row.get("space_id") or row.get("grows"),
                    row["state"],
                    json.dumps(row),
                    row["updated"],
                    row["id"],
                ),
            )
            == 0
        ):
            raise ApiError("unknown_ref", "there is no such build-up")
        return row

    def open(self) -> list[Kept]:
        """The build-ups not signed yet, newest first."""
        rows = self._store.query(
            "SELECT body FROM buildups WHERE state != 'signed' ORDER BY updated DESC, rowid DESC"
        )
        return [cast("Kept", json.loads(r["body"])) for r in rows]

    def delete(self, buildup_id: str) -> None:
        if self._store.run("DELETE FROM buildups WHERE id = ?", (buildup_id,)) == 0:
            raise ApiError("unknown_ref", "there is no such build-up")

    def put_workspace(self, spec: WorkspaceSpec) -> None:
        self._store.run(
            "INSERT INTO workspaces(space_id, buildup_id, spec, signed) VALUES (?,?,?,?) "
            "ON CONFLICT(space_id) DO UPDATE SET buildup_id = excluded.buildup_id, spec = excluded.spec, "
            "signed = excluded.signed",
            (spec["space_id"], spec["buildup_id"], json.dumps(spec), spec["signed"]),
        )

    def workspace(self, space_id: str) -> WorkspaceSpec | None:
        rows = self._store.query("SELECT spec FROM workspaces WHERE space_id = ?", (space_id,))
        return cast("WorkspaceSpec", json.loads(rows[0]["spec"])) if rows else None
