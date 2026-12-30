"""How someone comes into a shared project and goes out of it (ADR 0066, ADR 0070): share, invite, accept,
admit, remove, leave. Who is in, and what an owner's envelope does to that, is ``roster.py``.

The invitation is a ceremony in four steps, and each side says yes once. The owner ``invite``s (a
single-use, signed invitation with an expiry); the invitee ``import_offer``s it, which stores it and
does nothing else; the invitee's ``accept_offer`` sends their key and name to the owner; the owner's
door files a ``people_admit`` card naming the person, the role, the project and the short code to read
aloud, and only the signed card (``admit_member``) lets anything of the project go to them.

Someone who left or was removed comes back the same way, over the copy they kept: what they wrote in it
meanwhile goes out once they are in again, and they are sent what they missed. The same steps mend a
project whose two sides disagree on who is in, which a computer put back from a backup can cause: a new
invitation always starts over, and someone the owner already counts in is answered without a card.

A role is fixed by the invitation: to change it, invite the person again after removing them.
"""

from __future__ import annotations

import json
import secrets
import sqlite3
from datetime import timedelta
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.codes import closed, said
from athena.contracts import NAME_MAX
from athena.errors import ApiError
from athena.gate import SetAside
from athena.people import envelope, links, log, roster
from athena.people.items import QUALIFIER
from athena.people.keys import Keys, code_of
from athena.people.roster import GONE, OWNER, clean_name, name_ok, pub_matches, reach_ok
from athena.people.wire import (
    INVITE_ID_PREFIX,
    INVITE_MAX_DAYS,
    ROLES,
    SHARE_ID_PREFIX,
    Envelope,
    HoldCounts,
    InviteAnswer,
    InviteItem,
    MemberItem,
    MembersAnswer,
    MemberState,
    OfferItem,
    Refusal,
    RemoveAnswer,
    Role,
)
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.contracts import Card

#: What a person may do as each role, in the words of the card that lets them in.
ROLE_WORDS: dict[str, str] = {
    "viewer": "viewer, who sees its records, files and reports",
    "contributor": "contributor, who also adds, changes and removes records and files",
}
BAD_NAME = f"Your name is 1 to {NAME_MAX} characters on one line."
BAD_REACH = "reach is an address like host:port"


def expired(when: str) -> bool:
    found = clock.parse_iso(when)
    return found is None or found <= clock.now()


def space_name(store: Store, space_id: str) -> str:
    rows = store.query("SELECT name FROM spaces WHERE id = ?", (space_id,))
    return str(rows[0]["name"]) if rows else ""


def _ensure_open(store: Store, space_id: str, doing: str) -> None:
    rows = store.query("SELECT phase FROM spaces WHERE id = ?", (space_id,))
    if not rows:
        raise ApiError("unknown_ref", "that project is not there")
    if rows[0]["phase"] == "closed":
        raise ApiError("space_closed", closed(doing))


# --- shapes -----------------------------------------------------------------------------------------


def _keys_ok(body: dict[str, Any], required: set[str], optional: set[str]) -> bool:
    return required <= set(body) <= required | optional


def _invite_id_ok(raw: object) -> bool:
    return isinstance(raw, str) and raw.startswith(INVITE_ID_PREFIX) and len(raw) <= 40


def invite_ok(body: dict[str, Any]) -> bool:
    return (
        _keys_ok(body, {"invite_id", "project_name", "role", "expires", "owner_name", "owner_pub"}, {"reach"})
        and _invite_id_ok(body["invite_id"])
        and name_ok(body["project_name"])
        and body["role"] in ROLES
        and isinstance(body["expires"], str)
        and clock.parse_iso(body["expires"]) is not None
        and name_ok(body["owner_name"])
        and isinstance(body["owner_pub"], str)
        and len(body["owner_pub"]) <= 100
        and ("reach" not in body or reach_ok(body["reach"]))
    )


def accept_ok(env: Envelope) -> bool:
    body = env["body"]
    return (
        _keys_ok(body, {"invite_id", "name", "pub"}, {"reach"})
        and _invite_id_ok(body["invite_id"])
        and name_ok(body["name"])
        and pub_matches(env["author_fp"], body["pub"])
        and ("reach" not in body or reach_ok(body["reach"]))
    )


# --- the owner's side -------------------------------------------------------------------------------


def share(store: Store, keys: Keys, space_id: str, my_name: str, reach: str | None = None) -> str:
    """Make the project shareable and answer its ``share_id``; the same id again when it already is.
    The owner is on the roster as a contributor: the owner's authority comes from ``owner_fp``, never
    from a role."""
    name = clean_name(my_name)
    if name is None:
        raise ApiError("bad_request", BAD_NAME)
    if reach is not None and not reach_ok(reach):
        raise ApiError("bad_request", BAD_REACH)
    if not space_id:
        raise ApiError("bad_request", "Core is yours alone; share a project instead.")
    _ensure_open(store, space_id, "it cannot be shared")
    if store.query("SELECT 1 FROM spaces WHERE id = ? AND life = 'once'", (space_id,)):
        raise ApiError("bad_request", said("needs.not_shared"))
    if store.query("SELECT 1 FROM both_projects WHERE space_id = ?", (space_id,)):
        raise ApiError("bad_request", said("both.no_people"))
    with store.tx() as db:
        held = roster.project_of_space(store, space_id)
        if held is not None:
            if not roster.owns(held):
                raise ApiError("bad_request", "This project was shared with you; only its owner shares it.")
            return str(held["share_id"])
        share_id = SHARE_ID_PREFIX + secrets.token_hex(8)
        roster.link(store, space_id, share_id, keys.fingerprint, name, OWNER)
        db.execute(
            "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, reach) "
            "VALUES (?, ?, ?, ?, 'contributor', 'active', ?, ?)",
            (share_id, keys.fingerprint, name, keys.public_b64, clock.now_iso(), reach),
        )
    return share_id


def invite(
    store: Store, keys: Keys, share_id: str, role: str, days: int, reach: str | None = None
) -> InviteAnswer:
    """A single-use invitation, signed, for ``days`` (1 to INVITE_MAX_DAYS). It travels by any channel
    as it is; it names no one, so whoever brings it back is shown on the card before anything leaves."""
    row = roster.ensure_owned(store, keys, share_id)
    if role not in ROLES:
        raise ApiError("bad_request", "role must be viewer or contributor")
    if not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= INVITE_MAX_DAYS:
        raise ApiError("bad_request", f"An invitation lasts 1 to {INVITE_MAX_DAYS} days.")
    if reach is not None and not reach_ok(reach):
        raise ApiError("bad_request", BAD_REACH)
    space_id = str(row["space_id"])
    _ensure_open(store, space_id, "nobody new is invited to it")
    invite_id = clock.mint(INVITE_ID_PREFIX)
    expires = clock.iso(clock.now() + timedelta(days=days))
    body: dict[str, object] = {
        "invite_id": invite_id,
        "project_name": space_name(store, space_id),
        "role": role,
        "expires": expires,
        "owner_name": str(row["owner_name"]),
        "owner_pub": keys.public_b64,
    }
    if reach is not None:
        body["reach"] = reach
    env = envelope.make(keys, type="invite", share_id=share_id, seq=0, body=body)
    store.run(
        "INSERT INTO people_invites (invite_id, share_id, role, expires, created, reach) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (invite_id, share_id, role, expires, clock.now_iso(), reach),
    )
    return InviteAnswer(invite_id=invite_id, share_id=share_id, expires=expires, envelope=env)


def invites(store: Store) -> list[InviteItem]:
    """The invitations of yours nobody used, that still could be, newest first."""
    rows = store.query(
        "SELECT * FROM people_invites WHERE used IS NULL AND expires > ? ORDER BY rowid DESC",
        (clock.now_iso(),),
    )
    return [
        InviteItem(
            invite_id=str(r["invite_id"]),
            share_id=str(r["share_id"]),
            role=cast(Role, r["role"]),
            expires=str(r["expires"]),
            created=str(r["created"]),
        )
        for r in rows
    ]


def _issued(store: Store, invite_id: str) -> sqlite3.Row | None:
    rows = store.query("SELECT * FROM people_invites WHERE invite_id = ?", (invite_id,))
    return rows[0] if rows else None


def revoke_invite(store: Store, keys: Keys, invite_id: str) -> None:
    """An unused invitation can no longer be used; a yes that brings it back has run out."""
    row = _issued(store, invite_id)
    if row is None:
        raise ApiError("unknown_ref", "no such invitation")
    roster.ensure_owned(store, keys, str(row["share_id"]))
    if row["used"] is not None:
        raise ApiError("bad_request", "This invitation was already used or withdrawn.")
    store.run("UPDATE people_invites SET used = ? WHERE invite_id = ?", (clock.now_iso(), invite_id))


def on_accept(daemon: Daemon, keys: Keys, env: Envelope) -> Refusal | None:
    """A yes that came to this door, proven to be its author's: the invitation is used, the person waits
    as ``pending``, and a ``people_admit`` card asks the owner. Nothing goes to them until it is signed.
    The same yes again (each parcel of theirs carries it until they are answered) changes nothing, and
    one that comes by two ways at once is taken once."""
    with daemon.store.tx():
        return _accepted(daemon, keys, env)


def _accepted(daemon: Daemon, keys: Keys, env: Envelope) -> Refusal | None:
    store = daemon.store
    share_id, fp, body = env["share_id"], env["author_fp"], env["body"]
    row = roster.project(store, share_id)
    if row is None:
        return envelope.refuse("wrong_project")
    if not roster.owns(row):
        return envelope.refuse("not_allowed", "only the owner lets people in")
    invite_id = str(body["invite_id"])
    held = roster.member(store, share_id, fp)
    if held is not None and held["invite_id"] == invite_id:
        if held["state"] == "active":  # they still ask, so they have not heard they are in
            store.run("UPDATE people_links SET notice_out = 0 WHERE share_id = ? AND fp = ?", (share_id, fp))
        return None
    issued = _issued(store, invite_id)
    if issued is None or issued["share_id"] != share_id:
        return envelope.refuse("unknown_member", "no such invitation")
    if issued["used"] is not None:
        return envelope.refuse("expired", "already used")
    if expired(str(issued["expires"])):
        return envelope.refuse("expired")
    if fp == keys.fingerprint:
        return envelope.refuse("not_allowed", "already in")
    # Records of theirs are keyed by the first characters of their fingerprint, so no two people here may
    # share them: a key ground out to match someone else's would write over that person's records.
    if any(
        str(m["fp"])[:QUALIFIER] == fp[:QUALIFIER] and m["fp"] != fp for m in roster.everyone(store, share_id)
    ):
        return envelope.refuse("not_allowed", "their key is too like another member's")
    space_id = str(row["space_id"])
    if daemon.spaces.phase(space_id) == "closed":
        return envelope.refuse("closed")
    now = clock.now_iso()
    if held is not None and held["state"] in ("active", "pending"):
        # The person the owner knows, on another invitation: their role stays the one on the owner's card.
        with store.tx() as db:
            db.execute("UPDATE people_invites SET used = ? WHERE invite_id = ?", (now, invite_id))
            db.execute(
                "UPDATE people_members SET invite_id = ? WHERE share_id = ? AND fp = ?",
                (invite_id, share_id, fp),
            )
            if held["state"] == "active":
                _welcome(store, keys, row, fp, invite_id)
        return None
    role = str(issued["role"])
    with store.tx() as db:
        db.execute("UPDATE people_invites SET used = ? WHERE invite_id = ?", (now, invite_id))
        db.execute(  # what they were told before is over: it must not answer this yes
            "UPDATE people_links SET notice = NULL WHERE share_id = ? AND fp = ?", (share_id, fp)
        )
        db.execute(
            "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, reach, invite_id) "
            "VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?) ON CONFLICT (share_id, fp) DO UPDATE SET "
            "name = excluded.name, pub = excluded.pub, role = excluded.role, state = 'pending', "
            "added = excluded.added, removed = NULL, reach = excluded.reach, invite_id = excluded.invite_id",
            (share_id, fp, body["name"], body["pub"], role, now, body.get("reach"), invite_id),
        )
    code = code_of(fp)
    label = (
        f"Let {body['name']} into {space_name(store, space_id)} as a {ROLE_WORDS[role]}? "
        f"First read this code with them and check they see the same: {code}"
    )
    args = {"share_id": share_id, "fp": fp, "name": body["name"], "role": role, "code": code}
    for old in daemon.gate.list("waiting"):  # of a yes that is over: it may name another role
        if old["action"] == "people_admit" and (old["args"]["share_id"], old["args"]["fp"]) == (share_id, fp):
            daemon.gate.withdraw(old["id"], f"{body['name']} answered a newer invitation.")
    daemon.gate.file(space_id, "people_admit", args, label)
    return None


def admit_member(store: Store, keys: Keys, share_id: str, fp: str) -> MemberItem:
    """Let a waiting person in (the signed ``people_admit`` card): the owner's stream says so to everyone,
    and the person is sent that welcome ahead of its turn, then the project's whole history. Someone
    already in is answered as they are."""
    row = roster.ensure_owned(store, keys, share_id)
    found = roster.member(store, share_id, fp)
    if found is None or found["state"] not in ("pending", "active"):
        raise ApiError("bad_request", "That person is no longer waiting to join.")
    if found["state"] == "active":
        return roster.item(found)
    space_id = str(row["space_id"])
    _ensure_open(store, space_id, "nobody new is let in")
    with store.tx() as db:
        db.execute(
            "UPDATE people_members SET state = 'active', added = ?, rank = ? WHERE share_id = ? AND fp = ?",
            (clock.now_iso(), log.head(store, share_id, keys.fingerprint).top + 1, share_id, fp),
        )
        _welcome(store, keys, row, fp, str(found["invite_id"]))
    admitted = roster.member(store, share_id, fp)
    assert admitted is not None
    return roster.item(admitted)


def _welcome(store: Store, keys: Keys, row: sqlite3.Row, fp: str, invite_id: str) -> None:
    share_id = str(row["share_id"])
    body: dict[str, object] = {
        "project_name": space_name(store, str(row["space_id"])),
        "members": cast(list[object], roster.view(store, share_id)),
        "admitted": fp,
        "invite_id": invite_id,
    }
    links.tell(store, share_id, fp, log.write(store, keys, share_id, "welcome", body))


def sign(daemon: Daemon, card: Card) -> str:
    """Run a signed ``people_admit`` card. A person no longer waiting (removed, or the project's people
    erased) sets the card aside: nobody is let in."""
    args = card["args"]
    share_id, fp = str(args.get("share_id", "")), str(args.get("fp", ""))
    found = roster.member(daemon.store, share_id, fp)
    if found is None or found["state"] not in ("pending", "active"):
        raise SetAside("That person is no longer waiting to join, so nobody was let in.")
    item = admit_member(daemon.store, roster.keys_for(daemon), share_id, fp)
    links.nudge(daemon.store)
    return f"{item['name']} is in the project as a {item['role']}. What it holds is on its way to them."


def on_declined(daemon: Daemon, card: Card) -> None:
    """The owner said no on the card: the person is no longer waiting, and is told."""
    share_id, fp = str(card["args"].get("share_id", "")), str(card["args"].get("fp", ""))
    found = roster.member(daemon.store, share_id, fp)
    if found is not None and found["state"] == "pending":
        _end(daemon.store, roster.keys_for(daemon), share_id, fp, "declined")
        links.nudge(daemon.store)


def declined_meanwhile(daemon: Daemon, keys: Keys, share_id: str) -> None:
    """Tell whoever the owner said no to on a card while this install's key did not open. Someone who has
    another card waiting said yes again since: that card decides."""
    store = daemon.store
    asked: dict[str, set[str]] = {}
    for row in store.query(
        "SELECT state, args FROM cards WHERE action = 'people_admit' AND state IN ('declined', 'waiting')"
    ):
        args = json.loads(row["args"])
        if args.get("share_id") == share_id:
            asked.setdefault(str(args.get("fp")), set()).add(str(row["state"]))
    for fp, states in asked.items():
        found = roster.member(store, share_id, fp)
        if states == {"declined"} and found is not None and found["state"] == "pending":
            _end(store, keys, share_id, fp, "declined")


def _end(store: Store, keys: Keys, share_id: str, fp: str, why: str) -> None:
    """The owner's stream says someone is no longer in, and they are told it ahead of its turn. Someone who
    left is told too: the leave may be older than their coming back, or lost to their own backup since."""
    with store.tx():
        body: dict[str, object] = {"fp": fp, "upto": log.head(store, share_id, fp).top, "why": why}
        env = log.write(store, keys, share_id, "remove", body)
        roster.on_remove(store, share_id, keys.fingerprint, body, env["seq"])
        links.stop(store, share_id, fp)
        links.tell(store, share_id, fp, env)


def on_returned(store: Store, keys: Keys, share_id: str, body: dict[str, Any], seq: int) -> None:
    """The owner's own welcome came back to an owner put back from a backup, and names someone as in whom
    the owner has out: say again that they are out, so the later word stands in every copy too. The same
    for someone it names as out whom the owner has in: that removal is forgotten here, and may be lost."""
    for m in body["members"]:
        found = roster.member(store, share_id, m["fp"])
        if m["state"] == "active" and found is not None and found["state"] in GONE:
            _end(store, keys, share_id, m["fp"], "left" if found["state"] == "left" else "removed")
        elif m["state"] in GONE and found is not None and found["state"] == "active" and found["rank"] < seq:
            _end(store, keys, share_id, m["fp"], "left" if m["state"] == "left" else "removed")


def on_removal_returned(store: Store, keys: Keys, share_id: str, body: dict[str, Any], seq: int) -> None:
    """The owner's own removal came back to an owner put back from a backup, and took effect: say it again
    as the newest word, to everyone and to the one it is about. The others may have heard a later welcome,
    and the one removed may have been let in again meanwhile, or never have been told."""
    found = roster.member(store, share_id, str(body["fp"]))
    if found is not None and found["state"] in GONE and found["rank"] == seq:
        _end(store, keys, share_id, str(body["fp"]), "left" if found["state"] == "left" else "removed")


def remove_member(store: Store, keys: Keys, share_id: str, fp: str) -> RemoveAnswer:
    """Stop sending to them at once, tell everyone still in and them, and say what they already hold,
    which removal cannot take back. Their own rows stay, stamped removed. Someone still waiting to be let
    in is declined."""
    roster.ensure_owned(store, keys, share_id)
    if fp == keys.fingerprint:
        raise ApiError("bad_request", "You own this project; erase it instead of removing yourself.")
    found = roster.member(store, share_id, fp)
    if found is None:
        raise ApiError("unknown_ref", "no such member")
    if found["state"] not in GONE:
        _end(store, keys, share_id, fp, "declined" if found["state"] == "pending" else "removed")
        links.nudge(store)
    return RemoveAnswer(fp=fp, holds=_holds(store, share_id, fp))


def _holds(store: Store, share_id: str, fp: str) -> HoldCounts:
    """What reached them, or was handed over to: the records, files and reports others wrote, still in
    the project, that a bundle or a direct delivery carried to them."""
    rows = store.query(
        "SELECT l.type, COUNT(DISTINCT COALESCE(l.item, l.envelope_id)) AS n FROM people_log l "
        "JOIN people_seen s ON s.share_id = l.share_id AND s.peer_fp = ? AND s.author_fp = l.author_fp "
        "WHERE l.share_id = ? AND l.author_fp != ? AND l.state = 'applied' AND l.seq <= s.sent "
        "AND json_extract(l.envelope, '$.salt') IS NOT NULL GROUP BY l.type",
        (fp, share_id, fp),
    )
    counts = {str(r["type"]): int(r["n"]) for r in rows}
    return HoldCounts(
        records=counts.get("record", 0), files=counts.get("file", 0), reports=counts.get("report", 0)
    )


def on_leave(store: Store, keys: Keys, share_id: str, fp: str) -> None:
    """A member's leave: the owner's own stream says it, so every copy hears it from one place. Nothing
    on a member's side, which waits for that word."""
    row = roster.project(store, share_id)
    found = roster.member(store, share_id, fp)
    if row is not None and roster.owns(row) and found is not None and found["state"] == "active":
        _end(store, keys, share_id, fp, "left")


def members(store: Store, share_id: str) -> MembersAnswer:
    row = roster.project(store, share_id)
    if row is None:
        raise ApiError("unknown_ref", "no such shared project")
    return MembersAnswer(
        share_id=share_id,
        owner=roster.owns(row),
        members=[roster.item(r) for r in roster.everyone(store, share_id)],
    )


# --- the invitee's side -----------------------------------------------------------------------------


def import_offer(store: Store, me: str, env: object) -> OfferItem | Refusal:
    """Keep an invitation, proven by the key it names, as an offer; nothing else happens."""
    if not envelope.shaped(env) or cast(Envelope, env)["type"] != "invite":
        return envelope.refuse("bad_signature", envelope.MALFORMED)
    e = cast(Envelope, env)
    if not invite_ok(e["body"]):
        return envelope.refuse("bad_signature", envelope.MALFORMED)
    if (bad := envelope.check(e, str(e["body"]["owner_pub"]))) is not None:
        return bad
    if expired(str(e["body"]["expires"])):
        return envelope.refuse("expired")
    if e["author_fp"] == me:
        return envelope.refuse("not_allowed", "this invitation is your own")
    store.run(
        "INSERT OR IGNORE INTO people_offers (invite_id, share_id, owner_fp, envelope, created) "
        "VALUES (?, ?, ?, ?, ?)",
        (e["body"]["invite_id"], e["share_id"], e["author_fp"], envelope.dump(e), clock.now_iso()),
    )
    return _offer(store, me, _offer_row(store, str(e["body"]["invite_id"])))


def _offer_row(store: Store, invite_id: str) -> sqlite3.Row:
    rows = store.query("SELECT * FROM people_offers WHERE invite_id = ?", (invite_id,))
    if not rows:
        raise ApiError("unknown_ref", "no such invitation")
    return rows[0]


def invitation(row: sqlite3.Row) -> dict[str, Any]:
    """The body of the signed invitation an offer keeps."""
    return cast(dict[str, Any], json.loads(row["envelope"])["body"])


def answered_offer(store: Store, share_id: str) -> sqlite3.Row | None:
    """The invitation to this project this side last said yes to, still waiting or welcomed."""
    rows = store.query(
        "SELECT * FROM people_offers WHERE share_id = ? AND answered IS NOT NULL AND declined IS NULL "
        "ORDER BY answered DESC, rowid DESC LIMIT 1",
        (share_id,),
    )
    return rows[0] if rows else None


def _offer(store: Store, me: str, row: sqlite3.Row) -> OfferItem:
    body = invitation(row)
    state: MemberState = "invited"
    if row["declined"] is not None:
        state = "removed"
    elif row["answered"] is not None:
        held = roster.my_state(store, str(row["share_id"]), me)
        state = cast(MemberState, held) if held is not None else "pending"
    return OfferItem(
        invite_id=str(row["invite_id"]),
        share_id=str(row["share_id"]),
        project_name=str(body["project_name"]),
        role=cast(Role, body["role"]),
        owner_name=str(body["owner_name"]),
        owner_code=code_of(str(row["owner_fp"])),
        expires=str(body["expires"]),
        state=state,
    )


def offers(store: Store, me: str) -> list[OfferItem]:
    """Every invitation this install was given and still keeps, newest first."""
    rows = store.query("SELECT * FROM people_offers ORDER BY created DESC, rowid DESC")
    return [_offer(store, me, r) for r in rows]


def accept_offer(store: Store, keys: Keys, invite_id: str, name: str, reach: str | None = None) -> Envelope:
    """Say yes: the accept, carrying this install's key and the name chosen, goes to the owner with every
    parcel until they answer. A new project appears here only once the owner signs."""
    who = clean_name(name)
    if who is None:
        raise ApiError("bad_request", BAD_NAME)
    if reach is not None and not reach_ok(reach):
        raise ApiError("bad_request", BAD_REACH)
    row = _offer_row(store, invite_id)
    share_id, me = str(row["share_id"]), keys.fingerprint
    if row["answered"] is not None:
        raise ApiError("bad_request", "You already said yes to this invitation.")
    if expired(str(invitation(row)["expires"])):
        raise ApiError("bad_request", envelope.REASONS["expired"])
    body: dict[str, object] = {"invite_id": invite_id, "name": who, "pub": keys.public_b64}
    if reach is not None:
        body["reach"] = reach
    env = envelope.make(keys, type="accept", share_id=share_id, seq=0, body=body)
    with store.tx() as db:
        db.execute("UPDATE people_offers SET answered = ? WHERE invite_id = ?", (clock.now_iso(), invite_id))
        db.execute(
            "UPDATE people_members SET state = 'pending', invite_id = ? WHERE share_id = ? AND fp = ?",
            (invite_id, share_id, me),
        )
        links.answer(store, share_id, str(row["owner_fp"]), env)
    links.nudge(store)
    return env


def decline_offer(store: Store, me: str, invite_id: str) -> None:
    """Forget an invitation. Said before the welcome, it also takes back a yes not yet carried."""
    row = _offer_row(store, invite_id)
    share_id = str(row["share_id"])
    with store.tx() as db:
        db.execute("DELETE FROM people_offers WHERE invite_id = ?", (invite_id,))
        if row["answered"] is not None and roster.my_state(store, share_id, me) in (None, "pending"):
            db.execute("UPDATE people_links SET accept = NULL WHERE share_id = ?", (share_id,))
            db.execute(
                "UPDATE people_members SET state = 'left' WHERE share_id = ? AND fp = ? "
                "AND state = 'pending'",
                (share_id, me),
            )


def leave(store: Store, keys: Keys, share_id: str) -> Envelope:
    """A member leaves: the owner is told, and this side stops counting itself in. What was received
    stays here; the owner, who cannot leave, erases the project instead."""
    row = roster.project(store, share_id)
    if row is None:
        raise ApiError("unknown_ref", "no such shared project")
    if roster.owns(row):
        raise ApiError("bad_request", "You own this project, so you cannot leave it; erase it instead.")
    roster.ensure_in(store, keys, share_id)
    with store.tx() as db:
        env = log.write(store, keys, share_id, "leave", {})
        db.execute(
            "UPDATE people_members SET state = 'left', removed = ? WHERE share_id = ? AND fp = ?",
            (clock.now_iso(), share_id, keys.fingerprint),
        )
    links.nudge(store)
    return env
