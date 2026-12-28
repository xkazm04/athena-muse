"""Where each person's copy stands against this one, and what goes to them next (ADR 0070).

What someone **has** is only ever what they said they have (``people_seen.top``, from the ``have`` of
their last parcel). What was put in a bundle for them is remembered beside it (``sent``) so the next
bundle does not carry it again, but it is a guess until they say so. So nothing here can go missing for
good: a lost bundle, a refusal, a crash or a restored backup all show as a ``have`` that is behind, and
the next exchange starts from there.

``people_due`` holds how far each file's bytes went to someone; ``people_wants`` the files this copy
knows of and does not have whole.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import weakref
from collections.abc import Callable
from datetime import timedelta
from typing import NamedTuple, cast

from athena import clock
from athena.people import envelope, items, log
from athena.people.wire import Envelope
from athena.store import Store

WANT_MAX = 200  # files one parcel asks for
RETRY_FIRST_S = 60.0
RETRY_MAX_S = 3600.0


# --- the nudge: something may be on its way out now -----------------------------------------------------

_NUDGES: weakref.WeakKeyDictionary[Store, Callable[[], None]] = weakref.WeakKeyDictionary()
_NUDGES_LOCK = threading.Lock()


def on_nudge(store: Store, hear: Callable[[], None] | None) -> None:
    """``hear`` is called whenever this side has something new to say (None stops it). It must not block."""
    with _NUDGES_LOCK:
        if hear is None:
            _NUDGES.pop(store, None)
        else:
            _NUDGES[store] = hear


def nudge(store: Store) -> None:
    with _NUDGES_LOCK:
        hear = _NUDGES.get(store)
    if hear is not None:
        hear()


# --- the row per person ---------------------------------------------------------------------------------


class Link(NamedTuple):
    heard: str | None = None
    tried: str | None = None
    tries: int = 0
    next_at: str | None = None
    why: str | None = None
    refused: bool = False
    notice: Envelope | None = None  # the owner's last word about this very person
    notice_out: bool = False  # they showed they heard it, or a bundle carried it to someone gone
    accept: Envelope | None = None  # this side's yes, until the owner answers it
    accept_out: bool = False  # it reached the owner, who has not answered yet


def link(store: Store, share_id: str, fp: str) -> Link:
    rows = store.query(
        "SELECT heard, tried, tries, next_at, why, refused, notice, notice_out, accept, accept_out "
        "FROM people_links "
        "WHERE share_id = ? AND fp = ?",
        (share_id, fp),
    )
    if not rows:
        return Link()
    r = rows[0]

    def env(raw: str | None) -> Envelope | None:
        return cast(Envelope, json.loads(raw)) if raw else None

    return Link(
        r["heard"],
        r["tried"],
        r["tries"],
        r["next_at"],
        r["why"],
        bool(r["refused"]),
        env(r["notice"]),
        bool(r["notice_out"]),
        env(r["accept"]),
        bool(r["accept_out"]),
    )


def _set(store: Store, share_id: str, fp: str, **values: object) -> None:
    names = ", ".join(values)
    marks = ", ".join("?" * len(values))
    store.run(
        f"INSERT INTO people_links (share_id, fp, {names}) VALUES (?, ?, {marks}) "
        f"ON CONFLICT (share_id, fp) DO UPDATE SET {', '.join(f'{n} = excluded.{n}' for n in values)}",
        (share_id, fp, *values.values()),
    )


def tell(store: Store, share_id: str, fp: str, env: Envelope) -> None:
    """The owner's word about this very person (their welcome, or that they are out) goes ahead of its
    turn, with every parcel until they show they heard it."""
    _set(store, share_id, fp, notice=envelope.dump(env), notice_out=0, next_at=None, tries=0)


def answer(store: Store, share_id: str, owner_fp: str, env: Envelope) -> None:
    """This side's yes goes to the owner with every parcel until they answer it."""
    _set(
        store,
        share_id,
        owner_fp,
        accept=envelope.dump(env),
        accept_out=0,
        next_at=None,
        tries=0,
        refused=0,
        why=None,
    )


def told(store: Store, share_id: str, fp: str) -> None:
    store.run("UPDATE people_links SET notice_out = 1 WHERE share_id = ? AND fp = ?", (share_id, fp))


def carried(store: Store, share_id: str, fp: str) -> None:
    store.run("UPDATE people_links SET accept_out = 1 WHERE share_id = ? AND fp = ?", (share_id, fp))


def answered(store: Store, share_id: str) -> None:
    store.run("UPDATE people_links SET accept = NULL WHERE share_id = ?", (share_id,))


def heard(store: Store, share_id: str, fp: str) -> None:
    """They reached this side: whatever failed before is over."""
    _set(store, share_id, fp, heard=clock.now_iso(), tries=0, next_at=None, why=None, refused=0)


def failed(store: Store, share_id: str, fp: str, why: str, *, refused: bool) -> None:
    """A direct try that did not work. The next one waits twice as long, up to RETRY_MAX_S. Silence takes no
    refusal back: whoever shares nothing any more stops listening, so their no stands until they are heard."""
    was = link(store, share_id, fp)
    if was.refused and not refused:
        why, refused = was.why or why, True
    tries = was.tries + 1
    wait = min(RETRY_FIRST_S * 2 ** min(tries - 1, 10), RETRY_MAX_S)
    now = clock.now()
    _set(
        store,
        share_id,
        fp,
        tried=clock.iso(now),
        tries=tries,
        next_at=clock.iso(now + timedelta(seconds=wait)),
        why=why,
        refused=int(refused),
    )


def tried(store: Store, share_id: str, fp: str) -> None:
    _set(store, share_id, fp, tried=clock.now_iso())


def stop(store: Store, share_id: str, fp: str) -> None:
    """No more of the project goes to them."""
    store.run("DELETE FROM people_due WHERE share_id = ? AND peer_fp = ?", (share_id, fp))


# --- what they have ---------------------------------------------------------------------------------------


def seen(store: Store, share_id: str, peer: str) -> dict[str, tuple[int, int]]:
    """author -> (what they said they have, what was sent)."""
    rows = store.query(
        "SELECT author_fp, top, sent FROM people_seen WHERE share_id = ? AND peer_fp = ?", (share_id, peer)
    )
    return {str(r["author_fp"]): (int(r["top"]), int(r["sent"])) for r in rows}


def says(store: Store, share_id: str, peer: str, have: dict[str, tuple[int, str]]) -> None:
    """Take ``peer``'s word for what they have, over anything believed before. An author whose digest is
    not what this copy has up to the same number is marked: the two sides hold different envelopes of
    theirs (one of them was restored from a backup), so each sends the other the exact list."""
    with store.tx() as db:
        db.execute("DELETE FROM people_seen WHERE share_id = ? AND peer_fp = ?", (share_id, peer))
        for author, (top, ids) in have.items():
            here = log.head(store, share_id, author).top
            fork = top <= here and log.ids_to(store, share_id, author, top) != ids
            db.execute(
                "INSERT INTO people_seen (share_id, peer_fp, author_fp, top, sent, fork) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (share_id, peer, author, top, top, int(fork)),
            )
        if not any(r["fork"] for r in _forks(store, share_id, peer)):
            db.execute("DELETE FROM people_owed WHERE share_id = ? AND peer_fp = ?", (share_id, peer))


def _forks(store: Store, share_id: str, peer: str) -> list[sqlite3.Row]:
    return store.query(
        "SELECT author_fp, fork FROM people_seen WHERE share_id = ? AND peer_fp = ? AND fork = 1",
        (share_id, peer),
    )


def forks(store: Store, share_id: str, peer: str) -> dict[str, list[str]]:
    """Every id here of each author whose envelopes differ between the two copies."""
    return {
        str(r["author_fp"]): sorted(log.tags(store, share_id, str(r["author_fp"])))
        for r in _forks(store, share_id, peer)
    }


def compared(store: Store, share_id: str, peer: str, theirs: dict[str, list[str]]) -> None:
    """Take ``peer``'s exact list of an author's envelopes: what is here and not in it is owed to them."""
    known = seen(store, share_id, peer)
    with store.tx() as db:
        for author, tags in theirs.items():
            top = known.get(author, (0, 0))[0]
            missing = log.tags(store, share_id, author, top)
            for tag in tags:
                missing.pop(tag, None)
            db.executemany(
                "INSERT OR IGNORE INTO people_owed (share_id, peer_fp, envelope_id) VALUES (?, ?, ?)",
                [(share_id, peer, envelope_id) for envelope_id in missing.values()],
            )


def paid(store: Store, share_id: str, peer: str, envelope_ids: list[str]) -> None:
    with store.tx() as db:
        db.executemany(
            "DELETE FROM people_owed WHERE share_id = ? AND peer_fp = ? AND envelope_id = ?",
            [(share_id, peer, i) for i in envelope_ids],
        )


def standing_mark(store: Store, share_id: str, peer: str) -> tuple[object, ...]:
    """What is known of their copy, to tell whether an exchange moved anything."""
    rows = store.query(
        "SELECT author_fp, top, fork FROM people_seen WHERE share_id = ? AND peer_fp = ? ORDER BY author_fp",
        (share_id, peer),
    )
    owed = store.query(
        "SELECT COUNT(*) AS n FROM people_owed WHERE share_id = ? AND peer_fp = ?", (share_id, peer)
    )
    return (tuple(tuple(r) for r in rows), owed[0]["n"], tuple(due(store, share_id, peer)))


def sent(store: Store, share_id: str, peer: str, reached: dict[str, int]) -> None:
    """These went out, up to these numbers."""
    before = seen(store, share_id, peer)
    with store.tx() as db:
        for author, seq in reached.items():
            top, was = before.get(author, (0, 0))
            db.execute(
                "INSERT INTO people_seen (share_id, peer_fp, author_fp, top, sent) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT (share_id, peer_fp, author_fp) DO UPDATE SET sent = excluded.sent",
                (share_id, peer, author, top, max(was, seq)),
            )


def again(store: Store, share_id: str, peer: str) -> None:
    """A bundle was lost: go back to what they last said they have, bytes included."""
    with store.tx() as db:
        db.execute("UPDATE people_seen SET sent = top WHERE share_id = ? AND peer_fp = ?", (share_id, peer))
        db.execute("UPDATE people_due SET at = 0 WHERE share_id = ? AND peer_fp = ?", (share_id, peer))
        db.execute(
            "UPDATE people_links SET notice_out = 0, accept_out = 0 WHERE share_id = ? AND fp = ?",
            (share_id, peer),
        )


def waiting(store: Store, share_id: str, peer: str, *, unsent: bool) -> int:
    """How many envelopes they have not said they have (``unsent``: that were not even put in a bundle)."""
    known = seen(store, share_id, peer)
    count = int(
        store.query(
            "SELECT COUNT(*) AS n FROM people_owed WHERE share_id = ? AND peer_fp = ?", (share_id, peer)
        )[0]["n"]
    )
    for author, here in log.heads(store, share_id).items():
        top, out = known.get(author, (0, 0))
        after = out if unsent else top
        if here.top > after:
            count += store.query(
                "SELECT COUNT(*) AS n FROM people_log WHERE share_id = ? AND author_fp = ? AND seq > ? "
                "AND turn IS NOT NULL",
                (share_id, author, after),
            )[0]["n"]
    return count


# --- files -----------------------------------------------------------------------------------------------


def due(store: Store, share_id: str, peer: str) -> list[tuple[str, int, int]]:
    """``(sha256, size, bytes that went)`` of each file with bytes still to go to them."""
    rows = store.query(
        "SELECT sha256, size, at FROM people_due WHERE share_id = ? AND peer_fp = ? AND at < size "
        "ORDER BY rowid",
        (share_id, peer),
    )
    return [(str(r["sha256"]), int(r["size"]), int(r["at"])) for r in rows]


def owe(store: Store, share_id: str, peer: str, sha256: str, size: int, at: int = 0) -> None:
    store.run(
        "INSERT OR REPLACE INTO people_due (share_id, peer_fp, sha256, size, at) VALUES (?, ?, ?, ?, ?)",
        (share_id, peer, sha256, size, at),
    )


def wants(store: Store, share_id: str) -> dict[str, tuple[int, str]]:
    """The files this copy knows of and misses: sha256 -> (size, name)."""
    rows = store.query(
        "SELECT sha256, size, name FROM people_wants WHERE share_id = ? ORDER BY rowid", (share_id,)
    )
    return {str(r["sha256"]): (int(r["size"]), str(r["name"])) for r in rows}


def wanted(store: Store, share_id: str, space_id: str, peer: str, want: list[tuple[str, int]]) -> None:
    """Take ``peer``'s word for which bytes they still miss. One they know of and do not ask for is
    settled; one asked for from an earlier point starts there."""
    asked = dict(want)
    known = seen(store, share_id, peer)
    with store.tx() as db:
        for sha256, _, _ in _all_due(store, share_id, peer):
            if sha256 in asked:
                continue
            row = items.get(store, share_id, items.file_item(sha256))
            if row is None or row.gone or _reached(store, row.envelope_id, known):
                db.execute(
                    "DELETE FROM people_due WHERE share_id = ? AND peer_fp = ? AND sha256 = ?",
                    (share_id, peer, sha256),
                )
        for sha256, at in asked.items():
            size = size_here(store, share_id, space_id, sha256)
            if size is not None:
                owe(store, share_id, peer, sha256, size, min(at, size))


def _all_due(store: Store, share_id: str, peer: str) -> list[tuple[str, int, int]]:
    rows = store.query(
        "SELECT sha256, size, at FROM people_due WHERE share_id = ? AND peer_fp = ?", (share_id, peer)
    )
    return [(str(r["sha256"]), int(r["size"]), int(r["at"])) for r in rows]


def _reached(store: Store, envelope_id: str, known: dict[str, tuple[int, int]]) -> bool:
    rows = store.query("SELECT author_fp, seq FROM people_log WHERE envelope_id = ?", (envelope_id,))
    return not rows or known.get(str(rows[0]["author_fp"]), (0, 0))[0] >= rows[0]["seq"]


def size_here(store: Store, share_id: str, space_id: str, sha256: str) -> int | None:
    """The size of a file of this project whose bytes are here and may go to the others; None otherwise.
    Only a file the project shares: a hash someone asks for is never a way to any other file."""
    row = items.get(store, share_id, items.file_item(sha256))
    if row is None or row.gone:
        return None
    rows = store.query("SELECT size FROM files WHERE space_id = ? AND sha256 = ?", (space_id, sha256))
    return int(rows[0]["size"]) if rows else None
