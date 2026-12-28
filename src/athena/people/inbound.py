"""The one door for what other people's Athenas send (ADR 0066, ADR 0070).

``receive`` takes a sealed parcel, however it came. In this order: it opens with this install's key; it
is proven to be from who it says, by the key the roster, the yes it carries or the invitation this
install answered gives; what the sender may say follows from who they are here, never from the parcel.

- **On the owner's side** a yes is taken from anyone who holds an invitation; everything else only from
  someone who is in. Each envelope is judged by its author's role now, and the verdict goes to every
  other copy with it.
- **On a member's side** only the owner is heard, and the owner's verdict stands: a copy that judged for
  itself would judge by a roster that has moved on since, and drift.

An envelope takes effect in its author's order, once, and in the same transaction as its place in the
log: a crash between two leaves both undone. They are taken in batches, since one transaction each costs
more than all the rest. When something unexpected breaks a batch it is taken again one by one, so what
is wrong with one envelope never costs another. A fault of this computer (a full disk, a locked file)
stops the parcel instead: nothing after it is placed, so it is all sent again.

One this side cannot prove, or whose author it does not know, is not placed: it is no one's word.
"""

from __future__ import annotations

import sqlite3
import threading
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, cast

from athena.errors import ApiError
from athena.people import apply, blobs, envelope, links, log, members, parcel, roster, streams, write
from athena.people.envelope import BROKEN, MALFORMED, refuse
from athena.people.wire import CEREMONY, CONTENT, OWNER_ONLY, Envelope, Parcel, Refusal

if TYPE_CHECKING:
    from athena.app import Daemon

BATCH = 100
_DISK = threading.Lock()  # one parcel's pieces at a time: two would interleave in one file


@dataclass
class Received:
    """What a parcel did."""

    share_id: str = ""
    sender: str = ""
    placed: int = 0
    skipped: int = 0
    held: int = 0
    files: int = 0  # completed
    grew: bool = False  # bytes of a file arrived
    refused: list[Refusal] = field(default_factory=list)


def receive(daemon: Daemon, sealed: bytes) -> Received | Refusal | None:
    """One sealed parcel through the door. None when it was not sealed for this install."""
    keys = roster.keys_for(daemon)
    opened = parcel.unseal(keys, sealed)
    if opened is None:
        return None
    p, raw = opened
    store, share_id, sender = daemon.store, p["share_id"], p["sender"]
    row = roster.project(store, share_id)
    pub = _pub(daemon, p, row)
    if not isinstance(pub, str):
        return pub
    if not parcel.proven(p, raw, pub):
        return refuse("bad_signature")
    links.heard(store, share_id, sender)
    done = Received(share_id, sender)
    if row is not None and roster.owns(row):
        refusal = _from_member(daemon, p, raw, row, done)
    else:
        refusal = _from_owner(daemon, p, raw, row, pub, done)
    if refusal is not None:
        return refusal
    if done.placed or done.files:
        links.nudge(store)
    return done


def _pub(daemon: Daemon, p: Parcel, row: sqlite3.Row | None) -> str | Refusal:
    """The key this parcel must be signed with."""
    share_id, sender = p["share_id"], p["sender"]
    if row is not None:
        known = roster.member(daemon.store, share_id, sender)
        if known is not None:
            return str(known["pub"])
        yes = p.get("accept")
        if yes is None:
            return refuse("unknown_member")
        return str(yes["body"]["pub"]) if _yes_ok(p, yes) else refuse("bad_signature", MALFORMED)
    offer = members.answered_offer(daemon.store, share_id)
    if offer is None:
        return refuse("wrong_project")
    return (
        str(members.invitation(offer)["owner_pub"])
        if offer["owner_fp"] == sender
        else refuse("unknown_member")
    )


def _yes_ok(p: Parcel, yes: object) -> bool:
    """Whether the yes in this parcel is its sender's, to this project, and whole."""
    if not envelope.shaped(yes):
        return False
    e = cast(Envelope, yes)
    return (
        e["type"] == "accept"
        and e["author_fp"] == p["sender"]
        and e["share_id"] == p["share_id"]
        and members.accept_ok(e)
        and envelope.check(e, str(e["body"]["pub"])) is None
    )


# --- the two sides ------------------------------------------------------------------------------------------


def _from_member(daemon: Daemon, p: Parcel, raw: bytes, row: sqlite3.Row, done: Received) -> Refusal | None:
    store, keys = daemon.store, roster.keys_for(daemon)
    share_id, sender = p["share_id"], p["sender"]
    yes = p.get("accept")
    if yes is not None:
        if not _yes_ok(p, yes):
            return refuse("bad_signature", MALFORMED)
        was = roster.member(store, share_id, sender)
        if (no := members.on_accept(daemon, keys, yes)) is not None:
            return no
        if was is None or was["invite_id"] != yes["body"]["invite_id"]:
            done.placed += 1  # a yes not heard before: something new came
    if roster.my_state(store, share_id, sender) == "active":
        _reached(daemon, p)
        _take(daemon, p, raw, row, done)
    _heard_have(daemon, p, row)
    return None


def _from_owner(
    daemon: Daemon, p: Parcel, raw: bytes, row: sqlite3.Row | None, pub: str, done: Received
) -> Refusal | None:
    store, keys = daemon.store, roster.keys_for(daemon)
    share_id, me = p["share_id"], keys.fingerprint
    if row is not None and p["sender"] != row["owner_fp"]:
        return refuse("not_allowed", "only the owner passes a project on")
    notice = p.get("notice")
    if notice is not None:
        if (
            not envelope.shaped(notice)
            or notice["share_id"] != share_id
            or notice["author_fp"] != p["sender"]
            or envelope.check(notice, pub) is not None
            or envelope.is_husk(notice)
        ):
            return refuse("bad_signature", MALFORMED)
        with store.tx():  # the same word may be coming by another way: one of the two makes the project
            row = roster.project(store, share_id)
            if row is not None and p["sender"] != row["owner_fp"]:
                return refuse("not_allowed", "only the owner passes a project on")
            row = _notice(daemon, notice, row, pub)
    if row is None:
        return None
    if roster.my_state(store, share_id, me) == "active":
        _reached(daemon, p)
        _take(daemon, p, raw, row, done)
    _heard_have(daemon, p, row)
    return None


def _reached(daemon: Daemon, p: Parcel) -> None:
    if "reach" in p:
        daemon.store.run(
            "UPDATE people_members SET reach = ? WHERE share_id = ? AND fp = ? AND reach IS NOT ?",
            (p["reach"], p["share_id"], p["sender"], p["reach"]),
        )


def _heard_have(daemon: Daemon, p: Parcel, row: sqlite3.Row) -> None:
    """What the sender has now, asked after this parcel took effect, so both digests speak of the same."""
    store, share_id, sender = daemon.store, p["share_id"], p["sender"]
    have = {author: (int(v[0]), str(v[1])) for author, v in p["have"].items()}
    with store.tx():
        links.says(store, share_id, sender, have)
        links.compared(store, share_id, sender, p.get("ids", {}))
        if roster.my_state(store, share_id, sender) == "active":
            links.wanted(store, share_id, str(row["space_id"]), sender, [(w[0], w[1]) for w in p["want"]])
        said = links.link(store, share_id, sender).notice
        mine = have.get(roster.keys_for(daemon).fingerprint)
        # someone who still brings their yes has not heard the answer, whatever numbers they hold
        if said is not None and "accept" not in p and mine is not None and mine[0] >= said["seq"]:
            links.told(store, share_id, sender)


def _notice(daemon: Daemon, notice: Envelope, row: sqlite3.Row | None, pub: str) -> sqlite3.Row | None:
    """The owner's word about this very install, ahead of its turn: in, or out. It is not logged; the
    same envelope comes in its place in the owner's stream."""
    store, keys = daemon.store, roster.keys_for(daemon)
    share_id, me, body = notice["share_id"], keys.fingerprint, cast(dict[str, Any], notice["body"])
    if notice["type"] == "remove" and apply.remove_ok(body) and body["fp"] == me:
        with store.tx() as db:
            if row is not None:
                roster.on_remove(store, share_id, me, body, notice["seq"])
            if body["why"] == "declined":
                db.execute(
                    "UPDATE people_offers SET declined = ? WHERE share_id = ? AND answered IS NOT NULL "
                    "AND declined IS NULL",
                    (notice["created"], share_id),
                )
                links.answered(store, share_id)
        return row
    if notice["type"] != "welcome" or not apply.welcome_ok(body) or body["admitted"] != me:
        return row
    offers = store.query(
        "SELECT * FROM people_offers WHERE share_id = ? AND invite_id = ? AND answered IS NOT NULL",
        (share_id, body["invite_id"]),
    )
    mine = next((m for m in body["members"] if m["fp"] == me), None)
    if not offers or mine is None:
        return row
    with store.tx() as db:
        if row is None:
            space_id = daemon.spaces.create({"name": body["project_name"]})["id"]
            offer = members.invitation(offers[0])
            roster.link(
                store, space_id, share_id, notice["author_fp"], str(offer["owner_name"]), mine["role"]
            )
            db.execute(
                "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, invite_id) "
                "VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)",
                (
                    share_id,
                    me,
                    mine["name"],
                    keys.public_b64,
                    mine["role"],
                    notice["created"],
                    body["invite_id"],
                ),
            )
            db.execute(
                "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, reach) "
                "VALUES (?, ?, ?, ?, 'contributor', 'active', ?, ?)",
                (
                    share_id,
                    notice["author_fp"],
                    offer["owner_name"],
                    pub,
                    notice["created"],
                    offer.get("reach"),
                ),
            )
            row = roster.project(store, share_id)
        db.execute("UPDATE people_offers SET declined = NULL WHERE invite_id = ?", (body["invite_id"],))
        apply.on_welcome(_copy(daemon, cast(sqlite3.Row, row)), notice)
    return roster.project(store, share_id)


def _copy(daemon: Daemon, row: sqlite3.Row) -> apply.Copy:
    return apply.Copy(
        daemon,
        roster.keys_for(daemon),
        str(row["share_id"]),
        str(row["space_id"]),
        str(row["owner_fp"]),
        roster.owns(row),
    )


# --- what a parcel carries ----------------------------------------------------------------------------------


def _take(daemon: Daemon, p: Parcel, raw: bytes, row: sqlite3.Row, done: Received) -> None:
    copy = _copy(daemon, row)
    copy.known = int(p["have"].get(copy.me, (0, ""))[0])
    with _DISK:
        try:
            with daemon.records.batch():
                _pieces(copy, p, raw, done)
                refused = set() if copy.owns else set(p["refused"])
                for start in range(0, len(p["envelopes"]), BATCH):
                    _batch(copy, p["envelopes"][start : start + BATCH], refused, done)
                _waited(copy, refused, done)
                _whole(copy)
        finally:
            _tidy(copy, p)
    done.files = len(copy.arrived)


def _pieces(copy: apply.Copy, p: Parcel, raw: bytes, done: Received) -> None:
    """The bytes this parcel carries, beside the project's downloads, before anything of it is applied:
    writing and hashing them holds no one up."""
    files, space_id = copy.daemon.files, copy.space_id
    sizes = {sha: size for sha, (size, _) in links.wants(copy.daemon.store, copy.share_id).items()}
    # bytes that were whole when this computer stopped before taking them in
    touched = {sha for sha, size in sizes.items() if blobs.here(files, space_id, sha) >= size}
    for env in p["envelopes"]:
        body = env.get("body") if isinstance(env, dict) and env.get("type") == "file" else None
        sha, size = (body.get("sha256"), body.get("size")) if isinstance(body, dict) else (None, None)
        if isinstance(sha, str) and isinstance(size, int):
            sizes.setdefault(sha, size)
    at = 0
    touched |= {sha for sha, size in sizes.items() if size == 0 and parcel.hex_ok(sha, 64)}
    for sha, offset, length in p["pieces"]:
        if sha in sizes:
            done.grew = (
                blobs.add(files, space_id, sha, sizes[sha], offset, raw[at : at + length]) or done.grew
            )
            touched.add(sha)
        at += length
    for sha in touched:
        if (path := blobs.whole(files, space_id, sha, sizes[sha])) is not None:
            copy.ready[sha] = path


def _whole(copy: apply.Copy) -> None:
    """Take in the files this parcel completed that this copy knew of before, then what names them."""
    store = copy.daemon.store
    with store.tx():
        for sha, (_, name) in links.wants(store, copy.share_id).items():
            if sha in copy.ready:
                held = store.query(
                    "SELECT author_fp FROM people_wants WHERE share_id = ? AND sha256 = ?",
                    (copy.share_id, sha),
                )
                apply.keep_file(copy, sha, name, str(held[0]["author_fp"]))
        write.fill(copy.daemon, copy.me, copy.share_id, copy.space_id, copy.arrived)


def _tidy(copy: apply.Copy, p: Parcel) -> None:
    """Delete what a removal left, and bytes that came for no file of this project."""
    store = copy.daemon.store
    for path in copy.unlink:  # unless the same parcel brought it back
        if not store.query(
            "SELECT 1 FROM files WHERE space_id = ? AND sha256 = ?", (copy.space_id, path.name)
        ):
            path.unlink(missing_ok=True)
    wanted = links.wants(store, copy.share_id)
    for sha in {piece[0] for piece in p["pieces"]} - set(wanted):
        blobs.drop(copy.daemon.files, copy.space_id, sha)


def _batch(copy: apply.Copy, envelopes: list[Envelope], refused: set[str], done: Received) -> None:
    before = (done.placed, done.skipped, done.held, len(done.refused))
    arrived, unlink = set(copy.arrived), len(copy.unlink)

    def undo() -> None:
        done.placed, done.skipped, done.held = before[:3]
        del done.refused[before[3] :]
        copy.arrived = set(arrived)
        del copy.unlink[unlink:]

    try:
        with copy.daemon.store.tx():
            # what the person wrote here meanwhile goes first, so its version is the one they saw
            streams.publish(copy.daemon, copy.space_id)
            for env in envelopes:
                _one(copy, env, refused, done)
    except (OSError, sqlite3.Error):
        undo()
        raise
    except Exception:
        undo()
        for env in envelopes:
            _alone(copy, env, refused, done)


def _alone(copy: apply.Copy, env: Envelope, refused: set[str], done: Received) -> None:
    """One envelope in its own transaction. One that breaks its handler is undone, then placed as
    refused, so it is never asked for again and never in the way of the next."""
    broken = set(refused)
    while True:
        before = (done.placed, done.skipped, done.held, len(done.refused))
        try:
            with copy.daemon.store.tx():
                _one(copy, env, broken, done)
            return
        except (OSError, sqlite3.Error):
            raise
        except _Broken as e:
            done.placed, done.skipped, done.held = before[:3]
            del done.refused[before[3] :]
            broken.add(e.envelope_id)


def _one(copy: apply.Copy, env: Envelope, refused: set[str], done: Received) -> None:
    """Place one envelope, and every one that waited for it."""
    store = copy.daemon.store
    if not envelope.shaped(env):
        done.refused.append(refuse("bad_signature", MALFORMED))
        return
    if log.placed(store, env["id"]):
        done.skipped += 1
        return
    if env["share_id"] != copy.share_id:
        done.refused.append(refuse("wrong_project"))
        return
    author = roster.member(store, copy.share_id, env["author_fp"])
    if author is None:
        done.refused.append(refuse("unknown_member"))
        return
    if env["type"] in CEREMONY:
        done.refused.append(refuse("not_allowed"))
        return
    if (bad := envelope.check(env, str(author["pub"]))) is not None:
        done.refused.append(bad)
        return
    if env["author_fp"] == copy.me and env["seq"] > copy.known:
        # this side's own, waiting at the sender too: what came between was lost with this side's disk
        log.fill(store, copy.keys, copy.share_id, env["seq"])
    until = _not_known_yet(copy, env)
    if env["seq"] > log.head(store, copy.share_id, env["author_fp"]).top + 1:
        if log.hold(store, env, refused=env["id"] in refused, until=until):
            done.held += 1
        return
    if until is not None:
        log.hold(store, env, refused=False, until=until)
        done.refused.append(refuse("unknown_member", "it changes a record of someone not known here yet"))
        return
    _settle(copy, env, env["id"] in refused, done)
    while (waited := log.released(store, copy.share_id, env["author_fp"])) is not None:
        _settle(copy, waited[0], waited[1] or waited[0]["id"] in refused, done)


def _waited(copy: apply.Copy, refused: set[str], done: Received) -> None:
    """Place what waited and need not any more, though nothing of its author's came: this side's own, once
    it wrote as far itself, and then whatever waited for someone a welcome named."""
    store = copy.daemon.store
    authors = [str(held["author_fp"]) for held in log.ahead(store, copy.share_id)]
    for author in sorted(authors, key=lambda fp: fp != copy.me):
        if (waited := log.released(store, copy.share_id, author)) is not None:
            _alone(copy, waited[0], refused | ({waited[0]["id"]} if waited[1] else set()), done)


def _not_known_yet(copy: apply.Copy, env: Envelope) -> str | None:
    """Whose record this envelope changes, when the owner's copy has not heard of them. An owner put back
    from a backup may hear the change before the welcome that names them, and a verdict is for good: so it
    is not judged yet, like the words of someone unknown. Its author's stream waits with it, up to
    ``HELD_MAX`` of theirs, and nobody else's. A member never asks: the owner knew when judging it."""
    of = apply.changes(env)
    if not copy.owns or of is None or _judge(copy, env, False) is not None:
        return None
    return of if roster.member(copy.daemon.store, copy.share_id, of) is None else None


def _settle(copy: apply.Copy, env: Envelope, refused: bool, done: Received) -> None:
    store = copy.daemon.store
    no = _judge(copy, env, refused)
    kept = apply.Kept()
    if no is None and not envelope.is_husk(env):
        try:
            kept = apply.HANDLERS[env["type"]](copy, env)
        except write.Refused as e:
            no = refuse("not_allowed", str(e))
        except (*BROKEN, AttributeError, ApiError) as e:  # it may have written something: undo it all
            raise _Broken(env["id"]) from e
    if no is not None:
        done.refused.append(no)
        log.place(store, envelope.husk(env), "refused")
    else:
        log.place(store, env if kept.words else envelope.husk(env), "applied", kept.item)
        if env["type"] == "leave" and copy.owns:
            members.on_leave(store, copy.keys, copy.share_id, env["author_fp"])
        if env["type"] == "welcome" and copy.owns and not envelope.is_husk(env):
            members.on_returned(store, copy.keys, copy.share_id, env["body"], env["seq"])
        if env["type"] == "remove" and copy.owns and not envelope.is_husk(env):
            members.on_removal_returned(store, copy.keys, copy.share_id, env["body"], env["seq"])
    done.placed += 1


class _Broken(Exception):
    """An envelope whose content broke its handler."""

    def __init__(self, envelope_id: str) -> None:
        super().__init__(envelope_id)
        self.envelope_id = envelope_id


def _judge(copy: apply.Copy, env: Envelope, refused: bool) -> Refusal | None:
    """Whether the author may say this. The owner decides, and everyone else follows the owner."""
    author, kind = env["author_fp"], env["type"]
    if refused:
        return refuse("not_allowed")
    if kind in OWNER_ONLY and author != copy.owner_fp:
        return refuse("not_allowed")
    if not copy.owns or author == copy.me or kind not in CONTENT:
        return None
    who = roster.member(copy.daemon.store, copy.share_id, author)
    if who is None or who["role"] != "contributor":
        return refuse("not_allowed")
    return refuse("closed") if copy.daemon.spaces.phase(copy.space_id) == "closed" else None
