"""The questions put to others (ADR NEXT-co), one row each, their words as JSON in `body`: kept as long as the
project's turns, erased with it and carried by an export. A build-up that is not signed has no project yet:
its rows get one at the signature (`belongs`) and go with it when it is given up (`forget`)."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, cast

from athena.codes import said
from athena.contracts import Consult, ConsultSurface, KeyProvider
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store

CONSULT_PREFIX = "cst_"
#: What a row keeps beside the wire's fields: what the question said then (`packet.digest`).
Kept = dict[str, Any]


def add(daemon: Daemon, kept: Kept) -> None:
    daemon.store.run(
        "INSERT INTO consults(id, space_id, surface, ref, body, state, started) VALUES (?,?,?,?,?,?,?)",
        (
            kept["id"],
            kept["space_id"],
            kept["surface"],
            kept["ref"],
            json.dumps(kept, ensure_ascii=False),
            kept["state"],
            kept["started"],
        ),
    )


def put(daemon: Daemon, kept: Kept) -> None:
    """Writes it back; nothing when it was deleted, or its project erased, meanwhile."""
    daemon.store.run(
        "UPDATE consults SET body = ?, state = ? WHERE id = ?",
        (json.dumps(kept, ensure_ascii=False), kept["state"], kept["id"]),
    )


def _read(row: Any) -> Kept:
    kept = cast("Kept", json.loads(row["body"]))
    kept["space_id"] = row["space_id"]  # the project a signature gave it
    return kept


def get(daemon: Daemon, consult_id: str) -> Kept:
    rows = daemon.store.query("SELECT space_id, body FROM consults WHERE id = ?", (consult_id,))
    if not rows:
        raise ApiError("unknown_ref", said("consult.none"))
    return _read(rows[0])


def of(daemon: Daemon, surface: ConsultSurface, ref: str) -> list[Kept]:
    rows = daemon.store.query(
        "SELECT space_id, body FROM consults WHERE surface = ? AND ref = ? ORDER BY started DESC, rowid DESC",
        (surface, ref),
    )
    return [_read(r) for r in rows]


def delete(daemon: Daemon, consult_id: str) -> None:
    if daemon.store.run("DELETE FROM consults WHERE id = ?", (consult_id,)) == 0:
        raise ApiError("unknown_ref", said("consult.none"))


def counts(daemon: Daemon) -> dict[KeyProvider, tuple[int, int]]:
    """How many answers of its own each maker gave that the person took, and how many they left."""
    out: dict[KeyProvider, tuple[int, int]] = {}
    for row in daemon.store.query("SELECT body FROM consults"):
        for one in cast("Consult", json.loads(row["body"]))["said"]:
            came = one.get("came_of_it")
            if came is not None:
                taken, left = out.get(one["seat"]["maker"], (0, 0))
                out[one["seat"]["maker"]] = (taken + (came == "taken"), left + (came == "left"))
    return out


def belongs(store: Store, buildup_id: str, space_id: str) -> None:
    """A build-up was signed: what was asked in it is its project's from now on."""
    store.run(
        "UPDATE consults SET space_id = ? WHERE surface = 'interview' AND ref LIKE ? AND space_id = ''",
        (space_id, f"{buildup_id}:%"),
    )


def forget(store: Store, buildup_id: str) -> None:
    """A build-up was given up before it was signed."""
    store.run("DELETE FROM consults WHERE surface = 'interview' AND ref LIKE ?", (f"{buildup_id}:%",))
