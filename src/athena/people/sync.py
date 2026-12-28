"""What goes to each person next, and where their copy stands (ADR 0070).

There is one way to say anything to another person: a parcel, made here from what the log holds past
what they have. The two transports differ only in where they start. **Straight** to their computer, it
starts from what they last said they have, since they answer at once. **In a bundle**, which nobody
answers, it starts past what earlier bundles carried, so a series of files each holds something new;
``again`` starts over.

A person is spoken to only by the owner and only speaks to the owner. What a parcel says depends on who
its receiver is here at that moment: someone in gets everything they lack; someone waiting to be let in
gets nothing but the answer to their yes; someone out gets the word that they are out, and nothing else.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Literal, cast

from athena.contracts import SpaceSummary
from athena.people import blobs, links, log, members, parcel, roster, streams
from athena.people.keys import Keys
from athena.people.roster import GONE
from athena.people.wire import (
    BUNDLE_MAX_BYTES,
    Envelope,
    MissingFile,
    PersonSync,
    Role,
    SharedProject,
    SyncState,
)
from athena.store import Store

if TYPE_CHECKING:
    import sqlite3

    from athena.app import Daemon

HEAD_ROOM = 4_000  # a parcel's own words around what it carries
ROWS = 500  # log rows read at a time while a parcel fills
PIECE_MIN = 64_000  # no smaller piece of a file is started at the end of a parcel
PIECE_MAX = 16_000_000

Part = Literal["all", "leaving", "nothing"]


@dataclass
class Going:
    """A parcel ready to go, and what is true once it went."""

    share_id: str
    to: str
    sealed: bytes = b""
    envelopes: int = 0
    files: int = 0
    reached: dict[str, int] = field(default_factory=dict)
    owed: list[str] = field(default_factory=list)
    due: list[tuple[str, int, int]] = field(default_factory=list)
    more: bool = False
    said: bool = False  # it carries something besides what this side has
    accept: bool = False
    notice: bool = False


def _part(store: Store, row: sqlite3.Row | None, me: str, peer: str) -> Part:
    """How much of the project goes to ``peer`` in a parcel now."""
    if row is None:
        return "nothing"
    mine = roster.my_state(store, str(row["share_id"]), me)
    if roster.owns(row):
        return "all" if roster.my_state(store, str(row["share_id"]), peer) == "active" else "nothing"
    return "all" if mine == "active" else "leaving" if mine == "left" else "nothing"


def _pub(store: Store, share_id: str, peer: str) -> str | None:
    known = roster.member(store, share_id, peer)
    if known is not None:
        return str(known["pub"])
    offer = members.answered_offer(store, share_id)
    return str(members.invitation(offer)["owner_pub"]) if offer is not None else None


def compose(
    daemon: Daemon, share_id: str, peer: str, room: int, *, straight: bool, reach: str | None = None
) -> Going | None:
    """The next parcel to ``peer`` within ``room`` bytes; None when there is no key to seal it with."""
    store, keys = daemon.store, roster.keys_for(daemon)
    with store.tx():  # one view of the log: nothing is placed or removed while it is read
        row, pub = roster.project(store, share_id), _pub(store, share_id, peer)
        if pub is None:
            return None
        link, part = links.link(store, share_id, peer), _part(store, row, keys.fingerprint, peer)
        going = Going(share_id, peer)
        extra: dict[str, Any] = {}
        news = False
        if reach is not None:
            extra["reach"] = reach
        if link.accept is not None and (straight or not link.accept_out):
            extra["accept"], going.accept = link.accept, True
        if link.notice is not None and (not link.notice_out or (straight and part == "nothing")):
            extra["notice"], going.notice = link.notice, True
            # It goes with every bundle until they show they heard it, since the first may be lost or read
            # last; once one carried it, it is no reason by itself to make another.
            carried = links.seen(store, share_id, peer).get(keys.fingerprint, (0, 0))[1]
            news = straight or carried < link.notice["seq"]
        have: dict[str, tuple[int, str]] = {}
        want: list[tuple[str, int]] = []
        envelopes: list[Envelope] = []
        refused: list[str] = []
        pieces: list[tuple[str, int, bytes]] = []
        if row is not None:
            have = _have(store, keys, row, peer, part)
            space_id = str(row["space_id"])
            if part == "all":
                missing = list(links.wants(store, share_id))[: links.WANT_MAX]
                want = [(sha, blobs.here(daemon.files, space_id, sha)) for sha in missing]
                if forks := links.forks(store, share_id, peer):
                    extra["ids"] = forks
            left = (
                room - HEAD_ROOM - 100 * len(have) - sum(20 * len(v) for v in extra.get("ids", {}).values())
            )
            if part != "nothing":
                own = keys.fingerprint if part == "leaving" else None
                left = _fill(store, share_id, peer, left, straight, own, envelopes, refused, going)
            if part == "all" and not going.more:
                left = _ahead(store, row, peer, left, envelopes)
                pieces = _pieces(daemon, share_id, space_id, peer, left, envelopes, going)
    going.envelopes, going.files = len(envelopes), len({sha for sha, _, _ in pieces})
    going.said = bool(envelopes or pieces or going.accept or news)
    going.sealed = parcel.seal(
        keys,
        peer,
        pub,
        share_id,
        have=have,
        want=want,
        envelopes=envelopes,
        refused=refused if row is not None and roster.owns(row) else [],
        pieces=pieces,
        extra=extra,
    )
    return going


def _have(store: Store, keys: Keys, row: sqlite3.Row, peer: str, part: Part) -> dict[str, tuple[int, str]]:
    """What this side has, as far as ``peer`` may know it. The owner tells someone out only how far their
    own words came, which is how one who left learns that it was heard."""
    here = {fp: (h.top, h.ids) for fp, h in log.heads(store, str(row["share_id"])).items()}
    if part == "nothing" and roster.owns(row):
        return {fp: h for fp, h in here.items() if fp == peer}
    return here


def _fill(
    store: Store,
    share_id: str,
    peer: str,
    left: int,
    straight: bool,
    only: str | None,
    envelopes: list[Envelope],
    refused: list[str],
    going: Going,
) -> int:
    """Envelopes until the room is used: what was found missing between the two copies first, then
    everything past what ``peer`` has, in the order it happened here."""

    def add(row: sqlite3.Row) -> bool:
        nonlocal left
        size = len(row["envelope"].encode("utf-8")) + 1
        if size > left and envelopes:
            going.more = True
            return False
        left -= size
        env = cast(Envelope, json.loads(row["envelope"]))
        envelopes.append(env)
        if row["state"] == "refused":
            refused.append(env["id"])
        return True

    if only is None:
        for row in store.query(
            "SELECT l.envelope_id, l.envelope, l.state FROM people_owed o JOIN people_log l "
            "ON l.envelope_id = o.envelope_id WHERE o.share_id = ? AND o.peer_fp = ? ORDER BY l.turn",
            (share_id, peer),
        ):
            if not add(row):
                return left
            going.owed.append(str(row["envelope_id"]))
    known = links.seen(store, share_id, peer)
    behind = [
        fp
        for fp, here in log.heads(store, share_id).items()
        if here.top > known.get(fp, (0, 0))[0 if straight else 1] and only in (None, fp)
    ]
    if not behind:
        return left
    turn = 0
    while True:
        rows = store.query(
            "SELECT l.turn, l.author_fp, l.seq, l.envelope, l.state FROM people_log l "
            "LEFT JOIN people_seen s ON s.share_id = l.share_id AND s.peer_fp = ? "
            "AND s.author_fp = l.author_fp "
            f"WHERE l.share_id = ? AND l.turn > ? AND l.author_fp IN ({','.join('?' * len(behind))}) "
            f"AND l.seq > COALESCE(s.{'top' if straight else 'sent'}, 0) ORDER BY l.turn LIMIT ?",
            (peer, share_id, turn, *behind, ROWS),
        )
        for row in rows:
            if not add(row):
                return left
            author = str(row["author_fp"])
            going.reached[author] = max(going.reached.get(author, 0), int(row["seq"]))
            turn = int(row["turn"])
        if len(rows) < ROWS:
            return left


def _ahead(store: Store, row: sqlite3.Row, peer: str, left: int, envelopes: list[Envelope]) -> int:
    """What waits here for a missing one and ``peer`` does not have. Its author learns from it that a backup
    cost them the missing one, and closes the gap (``log.fill``). The owner shows it to its author alone:
    nobody else hears an envelope before the owner placed it. A member shows it to the owner."""
    known = links.seen(store, str(row["share_id"]), peer)
    for held in log.ahead(store, str(row["share_id"])):
        author, size = str(held["author_fp"]), len(held["envelope"].encode("utf-8")) + 1
        if roster.owns(row) and author != peer:
            continue
        if known.get(author, (0, 0))[0] < held["seq"] and (size <= left or not envelopes):
            envelopes.append(cast(Envelope, json.loads(held["envelope"])))
            left -= size
    return left


def _pieces(
    daemon: Daemon,
    share_id: str,
    space_id: str,
    peer: str,
    left: int,
    envelopes: list[Envelope],
    going: Going,
) -> list[tuple[str, int, bytes]]:
    """Bytes of the files ``peer`` still misses, those named just now included, until the room is used."""
    store = daemon.store
    due = links.due(store, share_id, peer)
    known = {sha for sha, _, _ in due}
    for env in envelopes:
        body = cast(dict[str, Any], env.get("body", {}))
        if env["type"] == "file" and body and env["author_fp"] != peer and body["sha256"] not in known:
            size = links.size_here(store, share_id, space_id, body["sha256"])
            if size is not None:
                due.append((body["sha256"], size, 0))
                known.add(body["sha256"])
    pieces: list[tuple[str, int, bytes]] = []
    for sha, size, at in due:
        while at < size:
            take = min(left, size - at, PIECE_MAX)
            if take < min(PIECE_MIN, size - at):
                going.more = True
                break
            path = blobs.kept(daemon.files, space_id, sha)
            if path is None:
                break
            pieces.append((sha, at, blobs.read(path, at, take)))
            at, left = at + take, left - take
        going.due.append((sha, size, at))
    return pieces


def went(store: Store, going: Going, *, straight: bool) -> None:
    """This parcel was handed over: remember what need not be said again unless they turn out to lack it."""
    share_id, peer = going.share_id, going.to
    with store.tx():
        links.sent(store, share_id, peer, going.reached)
        links.paid(store, share_id, peer, going.owed)
        for sha, size, at in going.due:
            links.owe(store, share_id, peer, sha, size, at)
        if going.accept:
            links.carried(store, share_id, peer)
        found = roster.member(store, share_id, peer)
        if going.notice and (found is None or found["state"] in GONE):
            links.told(store, share_id, peer)


# --- whom, and whether --------------------------------------------------------------------------------


def people(store: Store, me: str) -> list[tuple[str, str]]:
    """``(share_id, fingerprint)`` of everyone this side may have something to say to."""
    out: list[tuple[str, str]] = []
    for row in roster.projects(store):
        share_id = str(row["share_id"])
        if roster.owns(row):
            out += [(share_id, fp) for fp in roster.spoken_to(store, row, me)]
            for found in store.query(
                "SELECT l.fp FROM people_links l JOIN people_members m ON m.share_id = l.share_id "
                "AND m.fp = l.fp WHERE l.share_id = ? AND l.notice IS NOT NULL AND l.notice_out = 0 "
                "AND m.state IN ('removed', 'left')",
                (share_id,),
            ):
                out.append((share_id, str(found["fp"])))
            continue
        owner, mine = str(row["owner_fp"]), roster.my_state(store, share_id, me)
        if mine in ("active", "pending") or (mine == "left" and _leave_unheard(store, share_id, me, owner)):
            out.append((share_id, owner))
    for found in store.query(
        "SELECT share_id, fp FROM people_links WHERE accept IS NOT NULL "
        "AND share_id NOT IN (SELECT share_id FROM people_projects)"
    ):
        out.append((str(found["share_id"]), str(found["fp"])))
    return out


def _leave_unheard(store: Store, share_id: str, me: str, owner: str) -> bool:
    return log.head(store, share_id, me).top > links.seen(store, share_id, owner).get(me, (0, 0))[0]


def has_news(store: Store, share_id: str, peer: str) -> bool:
    """Whether this side has something for ``peer`` that they have not said they have, or misses a file."""
    link = links.link(store, share_id, peer)
    if link.accept is not None and not link.accept_out:
        return True
    if link.notice is not None and not link.notice_out:
        return True
    row = roster.project(store, share_id)
    if row is None or roster.my_state(store, share_id, peer) != "active":
        return False
    return bool(
        links.waiting(store, share_id, peer, unsent=False)
        or links.due(store, share_id, peer)
        or links.wants(store, share_id)
    )


# --- bundles ------------------------------------------------------------------------------------------


@dataclass
class Bundle:
    raw: bytes = b""
    envelopes: int = 0
    files: int = 0
    more: bool = False


def export(
    daemon: Daemon, to_fp: str | None, *, again: bool, reach: str | None = None, limit: int = BUNDLE_MAX_BYTES
) -> Bundle:
    """One bundle file of what everyone (or ``to_fp``) still has to be given. What does not fit waits for
    the next one."""
    store, me = daemon.store, roster.keys_for(daemon).fingerprint
    streams.publish_all(daemon)
    out, parcels, room = Bundle(), [], limit - len(parcel.BUNDLE_MAGIC)
    for share_id, peer in people(store, me):
        if to_fp not in (None, peer):
            continue
        if again:
            links.again(store, share_id, peer)
        if room < 2 * HEAD_ROOM:
            out.more = out.more or has_news(store, share_id, peer)
            continue
        going = compose(daemon, share_id, peer, room, straight=False, reach=reach)
        if going is None or not (going.said or _asks(store, share_id, peer)):
            continue
        went(store, going, straight=False)
        parcels.append(going.sealed)
        room -= len(going.sealed) + 4
        out.envelopes += going.envelopes + going.accept + going.notice
        out.files += going.files
        out.more = out.more or going.more
    out.raw = parcel.bundle(parcels) if parcels else b""
    return out


def _asks(store: Store, share_id: str, peer: str) -> bool:
    """Whether a parcel with nothing new in it still helps: it asks for a file, or settles a difference."""
    row = roster.project(store, share_id)
    if row is None or roster.my_state(store, share_id, peer) != "active":
        return False
    return bool(links.wants(store, share_id) or links.forks(store, share_id, peer))


# --- where things stand -------------------------------------------------------------------------------


def standing(store: Store, share_id: str, peer: str) -> tuple[SyncState, int, int]:
    """``(state, envelopes they have not said they have, files with bytes to go)``."""
    link = links.link(store, share_id, peer)
    waiting = links.waiting(store, share_id, peer, unsent=False)
    unsent = links.waiting(store, share_id, peer, unsent=True)
    files = len(links.due(store, share_id, peer))
    row = roster.project(store, share_id)
    # something waits here for an envelope of theirs that has not come, so this copy lacks it too
    ahead = [str(held["author_fp"]) for held in log.ahead(store, share_id)]
    if row is not None and roster.owns(row):
        ahead = [author for author in ahead if author in (peer, row["owner_fp"])]
    state: SyncState = "up_to_date"
    if link.refused:
        state = "refused"
    elif link.tries:
        state = "unreachable"
    elif link.heard is None and link.tried is None and unsent == waiting:
        state = "never"
    elif unsent or files or ahead:
        state = "waiting"
    elif waiting:
        state = "handed_over"
    return state, waiting, files


def _person(store: Store, share_id: str, row: sqlite3.Row) -> PersonSync:
    fp = str(row["fp"])
    link = links.link(store, share_id, fp)
    state, waiting, files = standing(store, share_id, fp)
    out = PersonSync(
        fp=fp,
        name=str(row["name"]),
        role=cast(Role, row["role"]),
        state=state,
        waiting=waiting,
        files_waiting=files,
    )
    if link.heard is not None:
        out["last_heard"] = link.heard
    if link.tried is not None:
        out["last_tried"] = link.tried
    if link.why is not None:
        out["why"] = link.why
    return out


def projects(daemon: Daemon) -> list[SharedProject]:
    """Every shared project of this install, and how each person's copy stands."""
    store = daemon.store
    rows = roster.projects(store)
    if not rows:
        return []  # nothing shared: the key is not even asked for
    streams.publish_all(daemon)
    me = roster.keys_for(daemon).fingerprint
    out: list[SharedProject] = []
    for row in rows:
        share_id, space_id = str(row["share_id"]), str(row["space_id"])
        mine = roster.member(store, share_id, me)
        assert mine is not None
        space: SpaceSummary = daemon.spaces.get(space_id)
        spoken = [roster.member(store, share_id, fp) for fp in roster.spoken_to(store, row, me)]
        item = SharedProject(
            share_id=share_id,
            space_id=space_id,
            name=space["name"],
            owner=roster.owns(row),
            owner_name=str(row["owner_name"]),
            role=cast(Role, mine["role"]),
            state=mine["state"],
            closed=bool(row["closed"]) or daemon.spaces.phase(space_id) == "closed",
            people=[_person(store, share_id, m) for m in spoken if m is not None],
            missing_files=[
                MissingFile(name=name, size=size, here=blobs.here(daemon.files, space_id, sha))
                for sha, (size, name) in links.wants(store, share_id).items()
            ],
        )
        if left := streams.left_out(store, space_id):
            item["left_out"] = left
        out.append(item)
    return out
