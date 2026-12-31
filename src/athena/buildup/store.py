"""The build-ups table and the workspaces table (ADR 0091), following the drafts' pattern: one row per
build-up, its kept fields as JSON in `body`; the wire view is computed from them on every read. Both
tables are erased with the project (spaces.erase) and carried by an export."""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from typing import Any, cast

from athena.buildup import BUILDUP_PREFIX, older
from athena.clock import mint, now_iso
from athena.contracts import BRIEF_MAX, BuildUpPlan, WorkspaceSpec
from athena.errors import ApiError
from athena.store import Store

#: What a row keeps. The blueprint, the picture, the signature, the carry and the previews are computed.
Kept = dict[str, Any]


def brief_of(plan: BuildUpPlan, heard: Iterable[Mapping[str, str]] = ()) -> str:
    """The brief a signature writes for a plan: what it is for, and every fact they told in the talk, each
    whole and while there is room, so that nobody in the project asks for it again."""
    lines = [plan["request"], "", "Done when:", *(f"- {d}" for d in plan["done"])]
    out = "\n".join(lines)[:BRIEF_MAX]
    head = "\n\nTold in the first talk:"
    for h in heard:
        line = f"{head}\n- {h['what']}: {h['value']}"
        if len(out) + len(line) > BRIEF_MAX:
            break
        out, head = out + line, ""
    return out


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
        """The kept build-up, or ApiError("unknown_ref"). One not signed yet says whether the brief of the
        project it grows is the person's now (`brief_kept`), read each time."""
        rows = self._store.query("SELECT body FROM buildups WHERE id = ?", (buildup_id,))
        if not rows:
            raise ApiError("unknown_ref", "there is no such build-up")
        return self._read(rows[0]["body"])

    def _read(self, body: str) -> Kept:
        kept = older.kept(json.loads(body))
        if kept["state"] != "signed":
            kept["brief_kept"] = self.own_brief(kept) is not None
        return kept

    def own_brief(self, kept: Kept) -> str | None:
        """The brief of the project this build-up grows when the person changed it since the last
        signature, else None: it differs from what that signature wrote (ADR NEXT-y). One signed before
        that was kept is compared with what its plan would have written. A folder's onboarding writes its
        own brief."""
        grows = kept.get("grows")
        if not grows or kept.get("adopts"):
            return None
        rows = self._store.query("SELECT brief FROM spaces WHERE id = ?", (grows,))
        brief = str(rows[0]["brief"] or "") if rows else ""
        if not brief.strip():
            return None
        spec = self.workspace(grows)
        if spec is None:
            return brief  # no signature wrote it
        found = self._store.query("SELECT body FROM buildups WHERE id = ?", (spec["buildup_id"],))
        last = json.loads(found[0]["body"]) if found else {}
        written = last.get("brief_signed")
        if "brief_signed" not in last and last.get("plan") is not None:
            written = brief_of(last["plan"], last.get("heard", []))
        return None if written is not None and brief.strip() == written.strip() else brief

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

    def open(self, project: str | None = None) -> list[Kept]:
        """The build-ups not signed yet, newest first. `project` keeps those that grow that one; "" those
        that belong to none."""
        where: str = ""
        params: tuple[str, ...] = ()
        if project == "":
            where = " AND space_id IS NULL"
        elif project is not None:
            where, params = " AND space_id = ? AND json_extract(body, '$.grows') = ?", (project, project)
        rows = self._store.query(
            f"SELECT body FROM buildups WHERE state != 'signed'{where} ORDER BY updated DESC, rowid DESC",
            params,
        )
        return [self._read(r["body"]) for r in rows]

    def ready(self) -> list[Kept]:
        """Those whose talk is over and that nobody signed yet, in one read, for Home."""
        rows = self._store.query("SELECT body FROM buildups WHERE state = 'ready'")
        return [older.kept(json.loads(r["body"])) for r in rows]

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
