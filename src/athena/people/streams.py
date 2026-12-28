"""What this side of a shared project says to the others (ADR 0066, ADR 0070): its own stream.

What travels, and nothing else:

- **records** of the kinds in ``items.TRAVELS``, as the person, Athena, a routine or the daemon wrote
  them, every revision in the order written. Never one whose origin is a site or a connected account
  (the person's rule: what a site says stays home, what the project makes of it is the project's), and
  never one another person wrote, which their own stream carries.
- **files** of the project, all of them, up to ``FILE_MAX_BYTES`` each; a larger one stays here and is
  named in the status.
- **removals**, of a record or a file, by whoever may add.
- from the owner alone: each new **report** version, and the project's **character** (its name, the
  kinds of record it keeps, whether it is closed), which every copy takes on.

``test_people_streams`` proves no projection carries a field its row in ``FIELDS`` does not name.

Nothing is sent from a store's hook. A row is marked on itself once considered (``shared``), so
``publish`` picks up exactly what no one has considered yet, whenever it runs: a second later, after a
crash, or once a project that held things for months is shared. A side that may not add now (a viewer,
someone who left, a closed project) leaves its rows unmarked, and they go out if it ever may again.
Only a removal is written at once, in its own transaction, since the row that would remember it is gone.
One made while this install's key does not open (ADR NEXT-wpc) is said once it does: the project is
remembered (``UNSAID``), and ``publish`` compares what is here with what the others were sent.
"""

from __future__ import annotations

import json
import logging
import sqlite3
from typing import TYPE_CHECKING, Any

from athena import clock
from athena.contracts import FileItem, RecordBy, RecordItem, RecordKind, RecordOrigin
from athena.errors import ApiError
from athena.people import envelope, items, links, log, members, roster, write
from athena.people.items import EDITED_BY_ALL, FILE, KEYED_BY, Item
from athena.people.keys import Keys
from athena.people.wire import FILE_MAX_BYTES

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.contracts import AppEvent
    from athena.store import Store

logger = logging.getLogger(__name__)

#: The fields each content envelope's body may carry.
FIELDS: dict[str, frozenset[str]] = {
    "record": frozenset({"kind", "key", "of", "clock", "by", "body"}),
    "file": frozenset({"name", "sha256", "size", "clock"}),
    "gone": frozenset({"item", "clock"}),
    "report": frozenset({"version", "title", "blocks"}),
    "project": frozenset({"name", "kinds", "closed"}),
}
#: Who writes a revision this side sends as its own.
SENT_BY: frozenset[RecordBy] = frozenset({"person", "athena", "routine", "daemon"})
#: Where a record came from, for one that stays home.
STAYS: frozenset[str] = frozenset({"site", "connector", "member"})
ASK_MAX = 2000  # a request, in characters
BATCH = 200  # rows considered in one transaction
#: The setting row: the shares something was removed or declined in while the key did not open.
UNSAID = "people_unsaid"


def sent_home(item: RecordItem) -> bool:
    """Whether this revision stays on this computer, whatever the project."""
    return (
        item["kind"] not in items.TRAVELS
        or item["by"] not in SENT_BY
        or item.get("origin", {}).get("kind") in STAYS
    )


def publish(daemon: Daemon, space_id: str) -> bool:
    """Everything of this project no one has considered yet, into this side's stream. Whether anything
    was written."""
    store = daemon.store
    wrote = False
    while True:
        with store.tx():
            row = roster.project_of_space(store, space_id)
            if row is None:
                return wrote
            keys = roster.keys_for(daemon)
            if not roster.may_add(store, row, keys.fingerprint):
                return wrote
            done = _said_late(daemon, keys, row)
            done = _files(daemon, keys, row) or done
            revisions = daemon.records.unshared(space_id, BATCH)
            for item in revisions:
                done = _record(store, keys, row, item) or done
            daemon.records.considered([i["id"] for i in revisions])
            if len(revisions) < BATCH:
                if roster.owns(row):
                    done = _report(store, keys, row) or done
                    done = _character(daemon, keys, row) or done
                return wrote or done
            wrote = wrote or done


def _unsaid(daemon: Daemon) -> set[str]:
    return set(filter(None, daemon.settings.get(UNSAID).split(",")))


def _remember_unsaid(daemon: Daemon, share_id: str) -> None:
    with daemon.store.tx():
        daemon.settings.set(UNSAID, ",".join(sorted(_unsaid(daemon) | {share_id})))


def _said_late(daemon: Daemon, keys: Keys, row: sqlite3.Row) -> bool:
    """What was removed or declined here while the key did not open, now that it does."""
    share_id, unsaid = str(row["share_id"]), _unsaid(daemon)
    if share_id not in unsaid:
        return False
    catch_up(daemon.store, keys, row)
    if roster.owns(row):
        members.declined_meanwhile(daemon, keys, share_id)
    daemon.settings.set(UNSAID, ",".join(sorted(unsaid - {share_id})))
    return True


def publish_all(daemon: Daemon) -> None:
    for row in roster.projects(daemon.store):
        publish(daemon, str(row["space_id"]))


# --- one of each -----------------------------------------------------------------------------------------


def _record(store: Store, keys: Keys, row: sqlite3.Row, item: RecordItem) -> bool:
    if sent_home(item):
        return False
    share_id, space_id, me = str(row["share_id"]), str(row["space_id"]), keys.fingerprint
    kind = item["kind"]
    if kind == "own":  # a kind the project keeps for itself stays on this computer; nobody else reads it
        return False
    body = items.to_wire(store, share_id, space_id, me, kind, dict(item["body"]))
    if body is None:  # a record of a file that stays here
        return False
    held = items.by_key(store, share_id, kind, item["key"])
    if held is not None and held.of != me and kind not in EDITED_BY_ALL:
        return False  # what this side made of someone else's own record stays in this copy
    if held is None:
        wire_key = str(body[KEYED_BY[kind]]) if kind in KEYED_BY else item["key"]
        of, item_id = me, items.record_item(me, kind, wire_key)
        held = items.get(store, share_id, item_id)  # one that was removed: this brings it back
    else:
        of, wire_key, item_id = held.of, held.wire_key, held.item
    version = held.clock + 1 if held is not None else 1
    out: dict[str, object] = {
        "kind": kind,
        "key": wire_key,
        "clock": version,
        "by": item["by"],
        "body": body,
    }
    if of != me:
        out["of"] = of
    if not envelope.fits(out):
        logger.warning("a %s of %s stays in this copy: larger than one envelope", kind, share_id)
        return False
    env = log.write(store, keys, share_id, "record", out, item_id)
    items.keep(
        store, share_id, Item(item_id, kind, item["key"], of, wire_key, version, me, env["id"], gone=False)
    )
    return True


def _files(daemon: Daemon, keys: Keys, row: sqlite3.Row) -> bool:
    store, share_id, wrote = daemon.store, str(row["share_id"]), False
    space_id, me = str(row["space_id"]), keys.fingerprint
    fresh = daemon.files.unshared(space_id)
    write.fill(daemon, me, share_id, space_id, [i["sha256"] for i in fresh])  # it may have been awaited
    for item in fresh:
        daemon.files.considered(item["id"])
        if item["size"] > FILE_MAX_BYTES:
            logger.warning("file %s of %s stays here: too large to travel", item["id"], share_id)
            continue
        item_id = items.file_item(item["sha256"])
        held = items.get(store, share_id, item_id)
        if held is not None and not held.gone:  # the same bytes are in the project already
            if store.run(
                "DELETE FROM people_wants WHERE share_id = ? AND sha256 = ?", (share_id, item["sha256"])
            ):
                for fp in roster.spoken_to(store, row, me):  # nobody else had them yet
                    links.owe(store, share_id, fp, item["sha256"], item["size"])
            continue
        version = held.clock + 1 if held is not None else 1
        env = log.write(store, keys, share_id, "file", file_body(item, version), item_id)
        items.keep(
            store,
            share_id,
            Item(
                item_id,
                FILE,
                item["sha256"],
                keys.fingerprint,
                "",
                version,
                env["author_fp"],
                env["id"],
                False,
            ),
        )
        wrote = True
    return wrote


def file_body(item: FileItem, version: int) -> dict[str, object]:
    return {"name": item["name"], "sha256": item["sha256"], "size": item["size"], "clock": version}


def _report(store: Store, keys: Keys, row: sqlite3.Row) -> bool:
    found = store.query(
        "SELECT version, spec FROM reports WHERE space_id = ? AND version > ? ORDER BY version DESC LIMIT 1",
        (row["space_id"], row["reported"]),
    )
    if not found:
        return False
    version, spec = int(found[0]["version"]), json.loads(found[0]["spec"])
    store.run("UPDATE people_projects SET reported = ? WHERE share_id = ?", (version, row["share_id"]))
    title = spec.get("title")
    body: dict[str, object] = {
        "version": version,
        "title": title if isinstance(title, str) else "",
        "blocks": list(spec["blocks"]),
    }
    if not envelope.fits(body):
        logger.warning("report %d of %s stays here: larger than one envelope", version, row["share_id"])
        return False
    log.write(store, keys, str(row["share_id"]), "report", body)
    return True


def character(daemon: Daemon, space_id: str) -> dict[str, object]:
    space = daemon.spaces.get(space_id)
    return {
        "name": space["name"],
        "kinds": sorted(k for k in daemon.records.kinds(space_id) if k in items.TRAVELS),
        "closed": daemon.spaces.phase(space_id) == "closed",
    }


def _character(daemon: Daemon, keys: Keys, row: sqlite3.Row) -> bool:
    body = character(daemon, str(row["space_id"]))
    told = envelope.canonical(body).decode("utf-8")
    if row["told"] == told:
        return False
    daemon.store.run("UPDATE people_projects SET told = ? WHERE share_id = ?", (told, row["share_id"]))
    log.write(daemon.store, keys, str(row["share_id"]), "project", body)
    return True


# --- removals -----------------------------------------------------------------------------------------------


def gone(store: Store, keys: Keys, row: sqlite3.Row, held: Item) -> None:
    """This side removed an item: say so in its stream, and forget its words here."""
    share_id, version = str(row["share_id"]), held.clock + 1
    env = log.write(store, keys, share_id, "gone", {"item": held.item, "clock": version}, held.item)
    buried(store, share_id, held._replace(clock=version, author=env["author_fp"], envelope_id=env["id"]))


def buried(store: Store, share_id: str, held: Item) -> None:
    """An item is gone: what is left of it here is its identity and its version."""
    items.keep(store, share_id, held._replace(local_key="", wire_key="", gone=True))
    log.strip(store, log.of_item(store, share_id, held.item))
    if held.kind == FILE and held.local_key:
        for table in ("people_due", "people_wants"):
            store.run(f"DELETE FROM {table} WHERE share_id = ? AND sha256 = ?", (share_id, held.local_key))


def catch_up(store: Store, keys: Keys, row: sqlite3.Row) -> None:
    """Say what was removed here while this side could not (it had left, and is in again)."""
    share_id = str(row["share_id"])
    missing = store.query(
        "SELECT i.item FROM people_items i WHERE i.share_id = ? AND i.gone = 0 AND i.kind != '' "
        "AND i.local_key != '' AND NOT EXISTS (SELECT 1 FROM records r WHERE r.space_id = ? "
        "AND r.kind = i.kind AND r.key = i.local_key)",
        (share_id, row["space_id"]),
    ) + store.query(
        "SELECT i.item FROM people_items i WHERE i.share_id = ? AND i.gone = 0 AND i.kind = '' "
        "AND NOT EXISTS (SELECT 1 FROM files f WHERE f.space_id = ? AND f.sha256 = i.local_key) "
        "AND NOT EXISTS (SELECT 1 FROM people_wants w WHERE w.share_id = i.share_id "
        "AND w.sha256 = i.local_key)",
        (share_id, row["space_id"]),
    )
    for found in missing:
        held = items.get(store, share_id, str(found["item"]))
        if held is not None:
            gone(store, keys, row, held)


# --- the person's own acts, and the hooks -----------------------------------------------------------------


def share(daemon: Daemon, space_id: str, my_name: str, reach: str | None = None) -> str:
    """Share a project. What it already holds goes into this side's stream at once, so whoever is let in
    later has it all."""
    share_id = members.share(daemon.store, roster.keys_for(daemon), space_id, my_name, reach)
    publish(daemon, space_id)
    return share_id


def left_out(store: Store, space_id: str) -> list[str]:
    """The names of the project's files that stay here: each is over ``FILE_MAX_BYTES``."""
    rows = store.query(
        "SELECT name FROM files WHERE space_id = ? AND size > ? ORDER BY rowid", (space_id, FILE_MAX_BYTES)
    )
    return [str(r["name"]) for r in rows]


def attach(daemon: Daemon) -> None:
    """Hear the daemon's stores: a removal is written with the row it removes; anything else only wakes
    the deliverer, which publishes it (``publish``). Neither costs the write it follows."""
    store = daemon.store

    def ours(space_id: str) -> tuple[Keys, sqlite3.Row] | None:
        row = roster.project_of_space(store, space_id)
        if row is None:
            return None
        keys = roster.opened(daemon)
        if keys is None:  # the removal stands here, and the others hear of it once the key opens
            _remember_unsaid(daemon, str(row["share_id"]))
            return None
        return (keys, row) if roster.may_add(store, row, keys.fingerprint) else None

    def record_removed(space_id: str, kind: RecordKind, key: str) -> None:
        if (mine := ours(space_id)) is not None:
            held = items.by_key(store, str(mine[1]["share_id"]), kind, key)
            if held is not None:
                gone(store, *mine, held)
                links.nudge(store)

    def file_removed(space_id: str, sha256: str) -> None:
        if (mine := ours(space_id)) is not None:
            held = items.by_key(store, str(mine[1]["share_id"]), FILE, sha256)
            if held is not None:
                gone(store, *mine, held)
                links.nudge(store)

    def forgotten(space_id: str, origin: RecordOrigin) -> None:
        """A person's words were forgotten here: they go from this copy's envelopes too."""
        row = roster.project_of_space(store, space_id)
        if row is None or origin["kind"] != "member":
            return
        share_id = str(row["share_id"])
        log.strip(store, log.by_author(store, share_id, origin["ref"]))
        store.run(
            "UPDATE people_items SET local_key = '' WHERE share_id = ? AND kind != '' AND NOT EXISTS "
            "(SELECT 1 FROM records r WHERE r.space_id = ? AND r.kind = people_items.kind "
            "AND r.key = people_items.local_key)",
            (share_id, space_id),
        )

    def kept(_: FileItem) -> None:
        links.nudge(store)

    def heard(event: AppEvent) -> None:
        kind = event.get("type")
        if kind == "card_resolved":
            card: Any = event.get("card")
            if card["action"] == "people_admit" and card["state"] == "declined":
                if roster.opened(daemon) is None:
                    _remember_unsaid(daemon, str(card["args"]["share_id"]))
                else:
                    members.on_declined(daemon, card)
        elif kind in ("records_changed", "report", "space_changed"):
            links.nudge(store)

    daemon.records.on_removed = record_removed
    daemon.records.on_forgotten = forgotten
    daemon.files.on_removed = file_removed
    daemon.files.on_ingest = kept
    daemon.events.listen(heard)


def ask(daemon: Daemon, share_id: str, text: str) -> RecordItem:
    """A request to the people of a shared project, in the person's own hand. It is a record like any
    other: their Athenas read it as words from this person, and act on it only through their cards."""
    row = roster.project(daemon.store, share_id)
    keys = roster.keys_for(daemon)
    if row is None:
        raise ApiError("unknown_ref", "no such shared project")
    if not roster.may_add(daemon.store, row, keys.fingerprint):
        raise ApiError("bad_request", "You can see this project, not add to it.")
    words = text.strip()
    if not words or len(words) > ASK_MAX:
        raise ApiError("bad_request", f"A request is 1 to {ASK_MAX} characters.")
    me = roster.member(daemon.store, share_id, keys.fingerprint)
    return daemon.records.put(
        str(row["space_id"]),
        "request",
        {
            "key": clock.mint("ask_"),
            "asked_by": str(me["name"]) if me is not None else "",
            "what": words,
            "received_at": clock.now_iso(),
            "status": "open",
        },
        "person",
    )
