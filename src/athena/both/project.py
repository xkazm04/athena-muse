"""The project's own words and look, and which records it keeps: one thing for each field, so that a name
changed on one computer and a brief changed on another both stand.

How it is worked stays on each computer: its phase, its engine, its limits, who may read it."""

from __future__ import annotations

import json
from collections.abc import Iterable
from typing import TYPE_CHECKING, Any

from athena.both.parts import Body, Part, Unfit
from athena.contracts import HUE_MAX, SPACE_PREFIX
from athena.records.kinds import KINDS
from athena.spaces import character_of

if TYPE_CHECKING:
    import sqlite3

    from athena.app import Daemon


def _row(daemon: Daemon, space_id: str) -> sqlite3.Row | None:
    rows = daemon.store.query("SELECT * FROM spaces WHERE id = ?", (space_id,))
    return rows[0] if rows else None


class Words(Part):
    """Its name and its brief. They are always there, so neither is ever removed."""

    kind = "space"
    keeps = True

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        if (row := _row(daemon, space_id)) is not None:
            yield "name", {"name": row["name"]}
            yield "brief", {"brief": row["brief"]}

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        if key not in ("name", "brief"):
            raise Unfit("a project has no such words")
        daemon.spaces.update(space_id, {key: body[key]})

    def words(self, body: Body) -> tuple[str, str]:
        return "", str(body.get("name") or body.get("brief") or "")


def _own_hue(space_id: str) -> int:
    """The colour a project has when nobody chose one (`Spaces.create`)."""
    return int(space_id[len(SPACE_PREFIX) :], 16) % (HUE_MAX + 1)


class Look(Part):
    """Its colour, its character, the records it keeps, and that its road is open. What nobody chose is not
    there: a copy that was just made would otherwise answer its defaults as something chosen, and later than
    what was chosen before it."""

    kind = "look"

    def scan(self, daemon: Daemon, space_id: str) -> Iterable[tuple[str, Body]]:
        if (row := _row(daemon, space_id)) is None:
            return
        if row["hue"] != _own_hue(space_id):
            yield "hue", {"hue": row["hue"]}
        if row["character"]:
            yield "character", {"character": json.loads(row["character"])}
        if kinds := json.loads(row["kinds"] or "[]"):
            yield "kinds", {"kinds": kinds}
        if row["life"] == "open":
            yield "open", {"open": True}

    def write(self, daemon: Daemon, space_id: str, key: str, body: Body, device: str) -> None:
        value = body[key]
        if key == "hue":
            daemon.spaces.update(space_id, {"hue": value})
        elif key == "character":
            by = "athena" if isinstance(value, dict) and value.get("by") == "athena" else "person"
            checked = character_of(value, "athena" if by == "athena" else "person")
            self._set(daemon, space_id, "character", json.dumps(checked))
        elif key == "kinds":
            if not isinstance(value, list) or any(k not in KINDS for k in value):
                raise Unfit("it keeps records of a kind that is not known here")
            self._set(daemon, space_id, "kinds", json.dumps(list(dict.fromkeys(value))))
        elif key == "open" and value is True:
            self._set(daemon, space_id, "life", "open")
        else:
            raise Unfit("a project has no such look")

    def drop(self, daemon: Daemon, space_id: str, key: str) -> None:
        if key == "hue":
            daemon.spaces.update(space_id, {"hue": _own_hue(space_id)})
        elif key in ("character", "kinds"):
            self._set(daemon, space_id, key, None)

    @staticmethod
    def _set(daemon: Daemon, space_id: str, column: str, value: Any) -> None:
        daemon.store.run(f"UPDATE spaces SET {column} = ? WHERE id = ?", (value, space_id))


PARTS: tuple[Part, ...] = (Words(), Look())
