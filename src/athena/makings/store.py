"""The making of an Athena and its steps (ADR 0192). A making is one row, everything in it as JSON in
`body` (`state.py` says what). A step is a row of its own, appended: what the person did, with how everything
stood before it, and what Athena did, with the words she used. A step is never deleted, only marked as taken
back, so the way she came to be can be told from the first question on. Both are erased with the project and
carried by an export."""

from __future__ import annotations

import json
from typing import Any, NamedTuple

from athena.clock import mint, now_iso
from athena.codes import said
from athena.errors import ApiError
from athena.store import Store

STEP_PREFIX = "k_"
#: What a making keeps; `rev` stands in its own column.
Kept = dict[str, Any]


class Step(NamedTuple):
    id: str
    n: int
    what: str
    body: dict[str, Any]


def none() -> ApiError:
    return ApiError("unknown_ref", said("makings.none"))


def _text(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


class Makings:
    def __init__(self, store: Store) -> None:
        self._store = store

    def create(self, space_id: str, kept: Kept) -> None:
        """The making and the project's mark."""
        now = now_iso()
        with self._store.tx():
            self._store.run(
                "INSERT INTO makings(space_id, rev, body, created, updated) VALUES (?,?,?,?,?)",
                (space_id, 1, _text(kept), now, now),
            )
            self._store.run("UPDATE spaces SET making = 1 WHERE id = ?", (space_id,))

    def get(self, space_id: str) -> tuple[int, Kept]:
        rows = self._store.query("SELECT rev, body FROM makings WHERE space_id = ?", (space_id,))
        if not rows:
            raise none()
        return rows[0]["rev"], json.loads(rows[0]["body"])

    def put(self, space_id: str, rev: int, kept: Kept) -> None:
        self._store.run(
            "UPDATE makings SET rev = ?, body = ?, updated = ? WHERE space_id = ?",
            (rev, _text(kept), now_iso(), space_id),
        )

    def standing(self) -> list[dict[str, Any]]:
        """Every making whose project is not closed, as it is kept: `space_id`, `body` as JSON, `updated`."""
        rows = self._store.query(
            "SELECT m.space_id, m.body, m.updated FROM makings m JOIN spaces s ON s.id = m.space_id "
            "WHERE s.phase IS NOT 'closed'"
        )
        return [dict(r) for r in rows]

    def next_n(self, space_id: str) -> int:
        rows = self._store.query("SELECT MAX(n) AS n FROM making_steps WHERE space_id = ?", (space_id,))
        return int(rows[0]["n"] or 0) + 1

    def add(self, space_id: str, n: int, rev: int, who: str, what: str, body: dict[str, Any]) -> None:
        self._store.run(
            "INSERT INTO making_steps(id, space_id, n, rev, who, what, body, created) "
            "VALUES (?,?,?,?,?,?,?,?)",
            (mint(STEP_PREFIX), space_id, n, rev, who, what, _text(body), now_iso()),
        )

    def last(self, space_id: str) -> Step | None:
        """The person's newest step that was not taken back."""
        return next(iter(self._persons(space_id, 0, "ORDER BY n DESC LIMIT 1")), None)

    def since(self, space_id: str, n: int) -> list[Step]:
        """The person's steps after `n` that were not taken back."""
        return self._persons(space_id, n, "ORDER BY n")

    def _persons(self, space_id: str, after: int, order: str) -> list[Step]:
        rows = self._store.query(
            "SELECT id, n, what, body FROM making_steps WHERE space_id = ? AND n > ? AND who = 'you' "
            f"AND json_extract(body, '$.back') IS NULL {order}",
            (space_id, after),
        )
        return [Step(r["id"], r["n"], r["what"], json.loads(r["body"])) for r in rows]

    def amend(self, step: Step, **said: Any) -> None:
        self._store.run(
            "UPDATE making_steps SET body = ? WHERE id = ?", (_text({**step.body, **said}), step.id)
        )

    def spent(self, space_id: str, after: int) -> float:
        """What pictures of this project cost since the ledger's row `after`, in US dollars."""
        rows = self._store.query(
            "SELECT SUM(cost_usd) AS usd FROM ledger WHERE id > ? AND space_id = ? AND tag = 'picture'",
            (after, space_id),
        )
        return round(float(rows[0]["usd"] or 0.0), 4)

    def ledger_at(self) -> int:
        return int(self._store.query("SELECT MAX(id) AS id FROM ledger")[0]["id"] or 0)
