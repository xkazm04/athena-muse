"""Who is in a shared project (ADR 0066): share, invite, accept, admit, remove, leave.

The owner holds the roster and is the delivery hub: a member sends only to the owner, and the owner
passes each member's envelope on, unchanged and still signed by its author, to the other members
(``forward``). Authority over a stream stays with its author; authority over who is in stays with the
owner, whose ``welcome`` both lets a newcomer in and tells everyone else who is in now.

The invitation is a ceremony in four steps, and each side says yes once. The owner ``invite``s (a
single-use, signed invitation with an expiry); the invitee ``import_offer``s it, which stores it and
does nothing else; the invitee's ``accept_offer`` sends their key and name to the owner; the owner's
door files a ``people_admit`` card naming the person, the role, the project and the short code to read
aloud, and only the signed card (``admit_member``) sends anything to them. Nothing exists on the
invitee's side until the welcome arrives (``inbound``).

Seq 0 marks an envelope outside the author's stream (``log``): the invite, the accept, and the
newcomer's welcome, which carries the roster only. Each newcomer's welcome is theirs alone, so it
never enters the stream the other members follow. Behind it the history goes to the newcomer as the
original envelopes, one outbox row each, in (author, seq) order, each still signed by its author; then
the roster welcome, a stream envelope, goes to every member, the newcomer included.

Each verb of a membership's life is here: create (``share``, ``invite``), read (``members``,
``offer``), delete (``remove_member``, ``leave``, ``revoke_invite``, ``decline_offer``). Update is not
in v1: a role is fixed by the invitation; to change it, remove the person and invite them again.
"""

from __future__ import annotations

import binascii
import json
import secrets
import sqlite3
import threading
import weakref
from datetime import timedelta
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.contracts import NAME_MAX
from athena.errors import ApiError
from athena.gate import SetAside
from athena.people import envelope, log, outbox
from athena.people.keys import Keys, code_of, fingerprint_of, load_or_mint
from athena.people.wire import (
    INVITE_ID_PREFIX,
    INVITE_MAX_DAYS,
    ROLES,
    SHARE_ID_PREFIX,
    Envelope,
    HoldCounts,
    InviteAnswer,
    MemberItem,
    MembersAnswer,
    MemberState,
    MemberView,
    OfferItem,
    Refusal,
    RemoveAnswer,
    Role,
)
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.contracts import Card

OWNER = "owner"  # people_projects.role_of_me on the owner's side; a member's is their Role
#: What a person may do as each role, in the words of the card that lets them in.
ROLE_WORDS: dict[str, str] = {
    "viewer": "viewer, who sees its records, files and reports",
    "contributor": "contributor, who also adds records and files",
}
REACH_MAX = 255  # an overlay address "host:port", stored as given
_GONE = ("removed", "left")


#: An invitation this install was given, on the invitee's side.
Offer = OfferItem


# --- the install's key ----------------------------------------------------------------------------

_KEYS: weakref.WeakKeyDictionary[Store, Keys] = weakref.WeakKeyDictionary()
_KEYS_LOCK = threading.Lock()


def keys_for(daemon: Daemon) -> Keys:
    """The install's signing key, unsealed or minted on first use and then held for the daemon's life
    (with no data folder it lives in the process only, one per daemon)."""
    with _KEYS_LOCK:
        held = _KEYS.get(daemon.store)
        if held is None:
            held = _KEYS[daemon.store] = load_or_mint(daemon.data_dir)
        return held


# --- reading the tables ---------------------------------------------------------------------------


def project(store: Store, share_id: str) -> sqlite3.Row | None:
    rows = store.query("SELECT * FROM people_projects WHERE share_id = ?", (share_id,))
    return rows[0] if rows else None


def project_of_space(store: Store, space_id: str) -> sqlite3.Row | None:
    rows = store.query("SELECT * FROM people_projects WHERE space_id = ?", (space_id,))
    return rows[0] if rows else None


def member(store: Store, share_id: str, fp: str) -> sqlite3.Row | None:
    rows = store.query("SELECT * FROM people_members WHERE share_id = ? AND fp = ?", (share_id, fp))
    return rows[0] if rows else None


def issued_invite(store: Store, invite_id: str) -> sqlite3.Row | None:
    rows = store.query("SELECT * FROM people_invites WHERE invite_id = ?", (invite_id,))
    return rows[0] if rows else None


def offer_row(store: Store, share_id: str, owner_fp: str) -> sqlite3.Row | None:
    """The newest offer of this share from this owner, answered or not."""
    rows = store.query(
        "SELECT * FROM people_offers WHERE share_id = ? AND owner_fp = ? "
        "ORDER BY answered IS NULL, created DESC",
        (share_id, owner_fp),
    )
    return rows[0] if rows else None


def offer_pub(row: sqlite3.Row) -> str:
    """The owner's public key, from the signed invitation the offer keeps."""
    return str(json.loads(row["envelope"])["body"]["owner_pub"])


def invitation(row: sqlite3.Row) -> dict[str, Any]:
    """The body of the signed invitation an offer keeps."""
    return cast(dict[str, Any], json.loads(row["envelope"])["body"])


def my_state(store: Store, share_id: str, me: str) -> str | None:
    """This side's own state in the share: active, pending while a welcome's history arrives, removed
    or left; None when it holds no copy."""
    found = member(store, share_id, me)
    return str(found["state"]) if found is not None else None


def set_my_state(store: Store, share_id: str, me: str, state: str) -> None:
    store.run(
        "UPDATE people_members SET state = ?, removed = NULL WHERE share_id = ? AND fp = ?",
        (state, share_id, me),
    )


def ensure_member(store: Store, keys: Keys, share_id: str) -> sqlite3.Row:
    """The share's row when this side may still write in it; ApiError otherwise. Every write this side
    makes in a shared project passes here first (a removed or departed member's writes stay home)."""
    row = project(store, share_id)
    if row is None:
        raise ApiError("unknown_ref", "no such shared project")
    state = my_state(store, share_id, keys.fingerprint)
    if state == "pending":
        raise ApiError("bad_request", "Your copy of this project is still arriving; try again shortly.")
    if state != "active":
        raise ApiError("bad_request", "You are no longer in this project.")
    return row


def expired(when: str) -> bool:
    found = clock.parse_iso(when)
    return found is None or found <= clock.now()


def _space(store: Store, space_id: str) -> sqlite3.Row | None:
    rows = store.query("SELECT name, phase FROM spaces WHERE id = ?", (space_id,))
    return rows[0] if rows else None


def _project_name(store: Store, space_id: str) -> str:
    found = _space(store, space_id)
    return str(found["name"]) if found is not None else ""


def _owned(store: Store, keys: Keys, share_id: str) -> sqlite3.Row:
    """The share's row when this install owns it; ApiError otherwise."""
    row = project(store, share_id)
    if row is None:
        raise ApiError("unknown_ref", "no such shared project")
    if row["role_of_me"] != OWNER or row["owner_fp"] != keys.fingerprint:
        raise ApiError("bad_request", "Only the project's owner can do that.")
    return row


def _ensure_open(store: Store, space_id: str, doing: str) -> None:
    found = _space(store, space_id)
    if found is None:
        raise ApiError("unknown_ref", "that project is not there")
    if found["phase"] == "closed":
        raise ApiError(
            "space_closed", f"This project is closed, so {doing}. A closed project can only be erased."
        )


def _item(row: sqlite3.Row) -> MemberItem:
    out = MemberItem(
        fp=str(row["fp"]),
        name=str(row["name"]),
        role=cast(Role, row["role"]),
        state=cast(MemberState, row["state"]),
        added=str(row["added"]),
    )
    if row["removed"] is not None:
        out["removed"] = str(row["removed"])
    return out


def roster(store: Store, share_id: str) -> list[MemberView]:
    """Who a welcome names: everyone in, and anyone gone whose envelopes are in the history (a
    newcomer verifies those with the key given here). Nobody still waiting to be let in."""
    rows = store.query(
        "SELECT fp, name, pub, role, state FROM people_members WHERE share_id = ? AND (state = 'active' "
        "OR (state IN ('removed', 'left') AND fp IN (SELECT author_fp FROM people_log "
        "WHERE share_id = ? AND seq > 0 AND state = 'applied'))) ORDER BY rowid",
        (share_id, share_id),
    )
    return [
        MemberView(
            fp=str(r["fp"]),
            name=str(r["name"]),
            pub=str(r["pub"]),
            role=cast(Role, r["role"]),
            state=cast(MemberState, r["state"]),
        )
        for r in rows
    ]


def _active_members(store: Store, share_id: str, *, besides: tuple[str, ...]) -> list[str]:
    marks = ",".join("?" * len(besides))
    rows = store.query(
        f"SELECT fp FROM people_members WHERE share_id = ? AND state = 'active' AND fp NOT IN ({marks}) "
        "ORDER BY rowid",
        (share_id, *besides),
    )
    return [str(r["fp"]) for r in rows]


# --- bodies as they may travel --------------------------------------------------------------------


def clean_name(raw: object) -> str | None:
    """A person's or a project's name as it may travel: 1 to NAME_MAX characters on one line, nothing
    unprintable. These are another person's words; a name is kept short so it cannot carry more."""
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    if not text or len(text) > NAME_MAX or not text.isprintable():
        return None
    return text


def _name_ok(raw: object) -> bool:
    return clean_name(raw) == raw


def _reach_ok(raw: object) -> bool:
    return isinstance(raw, str) and 0 < len(raw) <= REACH_MAX and not any(c.isspace() for c in raw)


def _pub_matches(fp: object, pub: object) -> bool:
    if not isinstance(fp, str) or not isinstance(pub, str) or len(pub) > 100:
        return False
    try:
        return fingerprint_of(pub) == fp
    except (ValueError, binascii.Error):
        return False


def _keys_ok(body: dict[str, Any], required: set[str], optional: set[str]) -> bool:
    return required <= set(body) <= required | optional


def invite_body_ok(body: dict[str, Any]) -> bool:
    return (
        _keys_ok(body, {"invite_id", "project_name", "role", "expires", "owner_name", "owner_pub"}, {"reach"})
        and isinstance(body["invite_id"], str)
        and body["invite_id"].startswith(INVITE_ID_PREFIX)
        and len(body["invite_id"]) <= 40
        and _name_ok(body["project_name"])
        and body["role"] in ROLES
        and isinstance(body["expires"], str)
        and clock.parse_iso(body["expires"]) is not None
        and _name_ok(body["owner_name"])
        and isinstance(body["owner_pub"], str)
        and len(body["owner_pub"]) <= 100
        and ("reach" not in body or _reach_ok(body["reach"]))
    )


def accept_body_ok(body: dict[str, Any]) -> bool:
    return (
        _keys_ok(body, {"invite_id", "name", "pub"}, {"reach"})
        and isinstance(body["invite_id"], str)
        and len(body["invite_id"]) <= 40
        and _name_ok(body["name"])
        and isinstance(body["pub"], str)
        and len(body["pub"]) <= 100
        and ("reach" not in body or _reach_ok(body["reach"]))
    )


def member_view_ok(raw: object) -> bool:
    if not isinstance(raw, dict) or set(raw) != {"fp", "name", "pub", "role", "state"}:
        return False
    return (
        _pub_matches(raw["fp"], raw["pub"])
        and _name_ok(raw["name"])
        and raw["role"] in ROLES
        and raw["state"] in ("active", *_GONE)
    )


def welcome_body_ok(body: dict[str, Any]) -> bool:
    """A welcome's shape: the roster only. The history travels as its own envelopes."""
    return (
        _keys_ok(body, {"share_id", "project_name", "role", "members"}, set())
        and isinstance(body["share_id"], str)
        and _name_ok(body["project_name"])
        and body["role"] in ROLES
        and isinstance(body["members"], list)
        and all(member_view_ok(m) for m in body["members"])
        and len({m["fp"] for m in body["members"]}) == len(body["members"])
    )


def remove_body_ok(body: dict[str, Any]) -> bool:
    return (
        _keys_ok(body, {"fp"}, {"reason"})
        and isinstance(body["fp"], str)
        and len(body["fp"]) == 64
        and ("reason" not in body or (isinstance(body["reason"], str) and len(body["reason"]) <= 500))
    )


def leave_body_ok(body: dict[str, Any]) -> bool:
    return body == {}


# --- the owner's side ----------------------------------------------------------------------------


def share(store: Store, keys: Keys, space_id: str, my_name: str, reach: str | None = None) -> str:
    """Make the project shareable and answer its ``share_id``; the same id again when it already is.
    The owner is on the roster as a contributor: the owner's authority comes from ``owner_fp``, never
    from a role."""
    name = clean_name(my_name)
    if name is None:
        raise ApiError("bad_request", f"Your name is 1 to {NAME_MAX} characters on one line.")
    if reach is not None and not _reach_ok(reach):
        raise ApiError("bad_request", "reach is an address like host:port")
    if not space_id:
        raise ApiError("bad_request", "Core is yours alone; share a project instead.")
    _ensure_open(store, space_id, "it cannot be shared")
    with store.tx() as db:
        held = db.execute(
            "SELECT share_id, role_of_me FROM people_projects WHERE space_id = ?", (space_id,)
        ).fetchone()
        if held is not None:
            if held["role_of_me"] != OWNER:
                raise ApiError("bad_request", "This project was shared with you; only its owner shares it.")
            return str(held["share_id"])
        share_id = SHARE_ID_PREFIX + secrets.token_hex(8)
        now = clock.now_iso()
        db.execute(
            "INSERT INTO people_projects (space_id, share_id, owner_fp, owner_name, role_of_me, created) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (space_id, share_id, keys.fingerprint, name, OWNER, now),
        )
        db.execute(
            "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, removed, reach) "
            "VALUES (?, ?, ?, ?, 'contributor', 'active', ?, NULL, ?)",
            (share_id, keys.fingerprint, name, keys.public_b64, now, reach),
        )
    return share_id


def invite(
    store: Store, keys: Keys, share_id: str, role: str, days: int, reach: str | None = None
) -> InviteAnswer:
    """A single-use invitation, signed, for ``days`` (1 to INVITE_MAX_DAYS). It travels by any channel
    as it is; it names no one, so whoever brings it back is shown on the card before anything leaves."""
    row = _owned(store, keys, share_id)
    if role not in ROLES:
        raise ApiError("bad_request", "role must be viewer or contributor")
    if not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= INVITE_MAX_DAYS:
        raise ApiError("bad_request", f"An invitation lasts 1 to {INVITE_MAX_DAYS} days.")
    if reach is not None and not _reach_ok(reach):
        raise ApiError("bad_request", "reach is an address like host:port")
    space_id = str(row["space_id"])
    _ensure_open(store, space_id, "nobody new is invited to it")
    invite_id = clock.mint(INVITE_ID_PREFIX)
    expires = clock.iso(clock.now() + timedelta(days=days))
    body: dict[str, object] = {
        "invite_id": invite_id,
        "project_name": _project_name(store, space_id),
        "role": role,
        "expires": expires,
        "owner_name": str(row["owner_name"]),
        "owner_pub": keys.public_b64,
    }
    if reach is not None:
        body["reach"] = reach
    env = envelope.make(keys, type="invite", share_id=share_id, seq=0, body=body)
    store.run(
        "INSERT INTO people_invites (invite_id, share_id, role, expires, used, created) "
        "VALUES (?, ?, ?, ?, NULL, ?)",
        (invite_id, share_id, role, expires, clock.now_iso()),
    )
    return InviteAnswer(invite_id=invite_id, share_id=share_id, expires=expires, envelope=env)


def revoke_invite(store: Store, keys: Keys, invite_id: str) -> None:
    """An unused invitation can no longer be used; an accept that brings it back has run out."""
    row = issued_invite(store, invite_id)
    if row is None:
        raise ApiError("unknown_ref", "no such invitation")
    _owned(store, keys, str(row["share_id"]))
    if row["used"] is not None:
        raise ApiError("bad_request", "This invitation was already used or withdrawn.")
    store.run(
        "UPDATE people_invites SET used = ? WHERE invite_id = ? AND used IS NULL",
        (clock.now_iso(), invite_id),
    )


def on_accept(store: Store, daemon: Daemon, env: Envelope, space_id: str) -> Card | None:
    """An accept that passed the door: the invitation is used, the person waits as ``pending``, and a
    ``people_admit`` card asks the owner. Nothing is sent to them until the card is signed."""
    body = env["body"]
    fp = env["author_fp"]
    with store.tx() as db:
        found = db.execute(
            "SELECT role FROM people_invites WHERE invite_id = ? AND share_id = ? AND used IS NULL",
            (body["invite_id"], env["share_id"]),
        ).fetchone()
        if found is None:  # another accept used it first
            return None
        now = clock.now_iso()
        db.execute("UPDATE people_invites SET used = ? WHERE invite_id = ?", (now, body["invite_id"]))
        db.execute(
            "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, removed, reach) "
            "VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL, ?) ON CONFLICT (share_id, fp) DO UPDATE SET "
            "name = excluded.name, pub = excluded.pub, role = excluded.role, state = 'pending', "
            "added = excluded.added, removed = NULL, reach = excluded.reach",
            (env["share_id"], fp, body["name"], body["pub"], found["role"], now, body.get("reach")),
        )
    role = str(found["role"])
    code = code_of(fp)
    label = (
        f"Let {body['name']} into {_project_name(store, space_id)} as a {ROLE_WORDS[role]}? "
        f"First read this code with them and check they see the same: {code}"
    )
    args = {"share_id": env["share_id"], "fp": fp, "name": body["name"], "role": role, "code": code}
    return daemon.gate.file(space_id, "people_admit", args, label)


def admit_member(store: Store, keys: Keys, share_id: str, fp: str) -> MemberItem:
    """Let a waiting person in (the signed ``people_admit`` card): their welcome with the roster goes
    to them, then every envelope of the history as it is, one row each in (author, seq) order, then the
    roster welcome to everyone in, them included. Someone already in is answered as they are and sent
    nothing again."""
    row = _owned(store, keys, share_id)
    space_id = str(row["space_id"])
    found = member(store, share_id, fp)
    if found is None or found["state"] not in ("pending", "active"):
        raise ApiError("bad_request", "That person is no longer waiting to join.")
    if found["state"] == "active":
        return _item(found)
    _ensure_open(store, space_id, "nobody new is let in")
    role = str(found["role"])
    name = _project_name(store, space_id)
    with store.tx() as db:
        db.execute(
            "UPDATE people_members SET state = 'active', added = ? WHERE share_id = ? AND fp = ?",
            (clock.now_iso(), share_id, fp),
        )
        body: dict[str, object] = {
            "share_id": share_id,
            "project_name": name,
            "role": role,
            "members": cast(list[object], roster(store, share_id)),
        }
        theirs = envelope.make(keys, type="welcome", share_id=share_id, seq=0, body=body)
        outbox.enqueue(store, theirs, fp)
        for past in log.history(store, share_id):  # (author, seq) order, each as its author signed it
            outbox.enqueue(store, past, fp)
        seq = log.next_seq(store, share_id, keys.fingerprint)
        everyone = envelope.make(keys, type="welcome", share_id=share_id, seq=seq, body=body)
        log.record_own(store, everyone)
        for other in _active_members(store, share_id, besides=(keys.fingerprint,)):
            outbox.enqueue(store, everyone, other)
    admitted = member(store, share_id, fp)
    assert admitted is not None
    return _item(admitted)


def sign(daemon: Daemon, card: Card) -> str:
    """Run a signed ``people_admit`` card. A person no longer waiting (removed, or the project's people
    erased) sets the card aside: nobody is let in."""
    args = card["args"]
    share_id, fp = str(args.get("share_id", "")), str(args.get("fp", ""))
    found = member(daemon.store, share_id, fp)
    if found is None or found["state"] not in ("pending", "active"):
        raise SetAside("That person is no longer waiting to join, so nobody was let in.")
    item = admit_member(daemon.store, keys_for(daemon), share_id, fp)
    return f"{item['name']} is in the project as a {item['role']}. What it holds is on its way to them."


def remove_member(store: Store, keys: Keys, share_id: str, fp: str) -> RemoveAnswer:
    """Stop sending to them at once (their waiting envelopes are dropped), stamp them removed, tell
    everyone still in and them, and say what they already hold, which removal cannot take back. Their
    own rows stay, stamped removed. Someone still waiting to be let in was told nothing yet, and is
    told nothing now."""
    _owned(store, keys, share_id)
    if fp == keys.fingerprint:
        raise ApiError("bad_request", "You own this project; erase it instead of removing yourself.")
    found = member(store, share_id, fp)
    if found is None:
        raise ApiError("unknown_ref", "no such member")
    holds = _holds(store, share_id, fp)
    if found["state"] in _GONE:
        return RemoveAnswer(fp=fp, holds=holds)
    with store.tx() as db:
        db.execute(
            "UPDATE people_members SET state = 'removed', removed = ? WHERE share_id = ? AND fp = ?",
            (clock.now_iso(), share_id, fp),
        )
        _stop_sending(db, share_id, fp)
        if found["state"] == "active":  # a pending one was never on anyone's roster
            env = envelope.make(
                keys,
                type="remove",
                share_id=share_id,
                seq=log.next_seq(store, share_id, keys.fingerprint),
                body={"fp": fp},
            )
            log.record_own(store, env)
            for other in [*_active_members(store, share_id, besides=(keys.fingerprint,)), fp]:
                outbox.enqueue(store, env, other)  # after the drop above, so theirs stays
    return RemoveAnswer(fp=fp, holds=holds)


def _stop_sending(db: sqlite3.Connection, share_id: str, fp: str) -> None:
    db.execute(
        "DELETE FROM people_outbox WHERE share_id = ? AND to_fp = ? AND state IN ('waiting', 'unreachable')",
        (share_id, fp),
    )


def _holds(store: Store, share_id: str, fp: str) -> HoldCounts:
    """What reached them: every record, file and report delivered to them, their history included."""
    rows = store.query(
        "SELECT type, COUNT(*) AS n FROM people_outbox "
        "WHERE share_id = ? AND to_fp = ? AND state = 'delivered' GROUP BY type",
        (share_id, fp),
    )
    counts = {str(r["type"]): int(r["n"]) for r in rows}
    return HoldCounts(
        records=counts.get("record", 0), files=counts.get("file", 0), reports=counts.get("report", 0)
    )


def forward(store: Store, env: Envelope, except_fp: str) -> int:
    """The owner passes a member's envelope on, unchanged (its author's signature intact), to every
    other member who is in. Answers how many it was filed for; nothing on a member's side."""
    row = project(store, env["share_id"])
    if row is None or row["role_of_me"] != OWNER:
        return 0
    others = _active_members(store, env["share_id"], besides=(str(row["owner_fp"]), except_fp))
    for fp in others:
        outbox.enqueue(store, env, fp)
    return len(others)


def members(store: Store, share_id: str) -> MembersAnswer:
    row = project(store, share_id)
    if row is None:
        raise ApiError("unknown_ref", "no such shared project")
    rows = store.query("SELECT * FROM people_members WHERE share_id = ? ORDER BY rowid", (share_id,))
    return MembersAnswer(
        share_id=share_id, owner=row["role_of_me"] == OWNER, members=[_item(r) for r in rows]
    )


# --- the invitee's side --------------------------------------------------------------------------


def import_offer(store: Store, env: object) -> Offer | Refusal:
    """Keep an invitation, verified by the key it names, as an offer; nothing else happens."""
    if not envelope.shaped(env):
        return envelope.refuse("bad_signature", "malformed")
    e = cast(Envelope, env)
    if e["type"] != "invite" or e["seq"] != 0 or not invite_body_ok(e["body"]):
        return envelope.refuse("bad_signature", "malformed")
    bad = envelope.verify(e, str(e["body"]["owner_pub"]))
    return bad if bad is not None else keep_offer(store, e)


def keep_offer(store: Store, env: Envelope) -> Offer | Refusal:
    """A verified invitation kept as an offer; the same invitation again changes nothing."""
    body = env["body"]
    if expired(str(body["expires"])):
        return envelope.refuse("expired")
    if project(store, env["share_id"]) is not None:
        return envelope.refuse("not_allowed", "already in this project")
    store.run(
        "INSERT OR IGNORE INTO people_offers "
        "(invite_id, share_id, owner_fp, envelope, created, answered, reach) VALUES (?, ?, ?, ?, ?, NULL, ?)",
        (
            body["invite_id"],
            env["share_id"],
            env["author_fp"],
            json.dumps(env, separators=(",", ":"), ensure_ascii=False),
            clock.now_iso(),
            body.get("reach"),
        ),
    )
    return offer(store, str(body["invite_id"]))


def offer(store: Store, invite_id: str) -> Offer:
    rows = store.query("SELECT * FROM people_offers WHERE invite_id = ?", (invite_id,))
    if not rows:
        raise ApiError("unknown_ref", "no such invitation")
    row = rows[0]
    body = json.loads(row["envelope"])["body"]
    state: MemberState = "invited"
    if row["answered"] is not None:
        state = "active" if project(store, str(row["share_id"])) is not None else "pending"
    return Offer(
        invite_id=str(row["invite_id"]),
        share_id=str(row["share_id"]),
        project_name=str(body["project_name"]),
        role=cast(Role, body["role"]),
        owner_name=str(body["owner_name"]),
        owner_code=code_of(str(row["owner_fp"])),
        expires=str(body["expires"]),
        state=state,
    )


def offers(store: Store) -> list[Offer]:
    """Every invitation this install was given and still keeps, newest first."""
    rows = store.query("SELECT invite_id FROM people_offers ORDER BY created DESC, rowid DESC")
    return [offer(store, str(r["invite_id"])) for r in rows]


def accept_offer(store: Store, keys: Keys, invite_id: str, name: str, reach: str | None = None) -> Envelope:
    """Say yes: the accept, carrying this install's key and the name chosen, waits for the owner. The
    project appears here only once the owner signs and the welcome arrives."""
    who = clean_name(name)
    if who is None:
        raise ApiError("bad_request", f"Your name is 1 to {NAME_MAX} characters on one line.")
    if reach is not None and not _reach_ok(reach):
        raise ApiError("bad_request", "reach is an address like host:port")
    rows = store.query("SELECT * FROM people_offers WHERE invite_id = ?", (invite_id,))
    if not rows:
        raise ApiError("unknown_ref", "no such invitation")
    row = rows[0]
    if row["answered"] is not None:
        raise ApiError("bad_request", "You already said yes to this invitation.")
    if expired(str(json.loads(row["envelope"])["body"]["expires"])):
        raise ApiError("bad_request", envelope.REASONS["expired"])
    if row["owner_fp"] == keys.fingerprint:
        raise ApiError("bad_request", "This invitation is your own.")
    body: dict[str, object] = {"invite_id": invite_id, "name": who, "pub": keys.public_b64}
    if reach is not None:
        body["reach"] = reach
    env = envelope.make(keys, type="accept", share_id=str(row["share_id"]), seq=0, body=body)
    with store.tx() as db:
        db.execute(
            "UPDATE people_offers SET answered = ? WHERE invite_id = ? AND answered IS NULL",
            (clock.now_iso(), invite_id),
        )
        outbox.enqueue(store, env, str(row["owner_fp"]))
    return env


def decline_offer(store: Store, invite_id: str) -> None:
    """Forget an invitation. Said before the welcome, it also takes back a yes not yet delivered."""
    rows = store.query("SELECT share_id FROM people_offers WHERE invite_id = ?", (invite_id,))
    if not rows:
        raise ApiError("unknown_ref", "no such invitation")
    share_id = str(rows[0]["share_id"])
    with store.tx() as db:
        db.execute("DELETE FROM people_offers WHERE invite_id = ?", (invite_id,))
        if project(store, share_id) is None:
            db.execute(
                "DELETE FROM people_outbox WHERE share_id = ? AND type = 'accept' AND state = 'waiting'",
                (share_id,),
            )


def leave(store: Store, keys: Keys, share_id: str) -> Envelope:
    """A member leaves: the owner is told, and this side stops counting itself in. What was received
    stays here; the owner, who cannot leave, erases the project instead."""
    row = project(store, share_id)
    if row is None:
        raise ApiError("unknown_ref", "no such shared project")
    if row["role_of_me"] == OWNER:
        raise ApiError("bad_request", "You own this project, so you cannot leave it; erase it instead.")
    ensure_member(store, keys, share_id)
    with store.tx() as db:
        env = envelope.make(
            keys,
            type="leave",
            share_id=share_id,
            seq=log.next_seq(store, share_id, keys.fingerprint),
            body={},
        )
        log.record_own(store, env)
        outbox.enqueue(store, env, str(row["owner_fp"]))
        db.execute(
            "UPDATE people_members SET state = 'left', removed = ? WHERE share_id = ? AND fp = ?",
            (clock.now_iso(), share_id, keys.fingerprint),
        )
    return env


# --- what a membership envelope does once it passed the door ---------------------------------------


def take_roster(
    store: Store, share_id: str, people: list[MemberView], me: str, owner_reach: str | None = None
) -> None:
    """The roster from an owner's welcome, over what this side knew: each person named is updated, and
    this side's own role follows its entry. Nobody is dropped (an earlier name may sign the history).
    The owner's own roster never changes this way: a welcome coming back to its author is ignored."""
    now = clock.now_iso()
    with store.tx() as db:
        mine = db.execute("SELECT role_of_me FROM people_projects WHERE share_id = ?", (share_id,)).fetchone()
        if mine is not None and mine["role_of_me"] == OWNER:  # the owner's roster is the owner's own
            return
        for m in people:
            gone = m["state"] in _GONE
            db.execute(
                "INSERT INTO people_members (share_id, fp, name, pub, role, state, added, removed, reach) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL) ON CONFLICT (share_id, fp) DO UPDATE SET "
                "name = excluded.name, pub = excluded.pub, role = excluded.role, state = excluded.state, "
                "removed = CASE WHEN excluded.state IN ('removed', 'left') "
                "THEN COALESCE(people_members.removed, excluded.removed) ELSE NULL END",
                (share_id, m["fp"], m["name"], m["pub"], m["role"], m["state"], now, now if gone else None),
            )
            if m["fp"] == me:
                db.execute(
                    "UPDATE people_projects SET role_of_me = ? WHERE share_id = ? AND role_of_me != ?",
                    (m["role"], share_id, OWNER),
                )
        if owner_reach is not None:
            db.execute(
                "UPDATE people_members SET reach = ? WHERE share_id = ? AND fp = "
                "(SELECT owner_fp FROM people_projects WHERE share_id = ?)",
                (owner_reach, share_id, share_id),
            )


def link(store: Store, space_id: str, share_id: str, owner_fp: str, owner_name: str, role: str) -> None:
    """The newcomer's project, made for the share the welcome let them into."""
    store.run(
        "INSERT INTO people_projects (space_id, share_id, owner_fp, owner_name, role_of_me, created) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (space_id, share_id, owner_fp, owner_name, role, clock.now_iso()),
    )


def on_remove(store: Store, share_id: str, fp: str, me: str) -> None:
    """The owner removed someone: they are stamped removed here too. When it is this side, its own
    entry is stamped removed (``people_members.state``; ``role_of_me`` keeps the role it had), what it
    holds stays, what it had waiting to send there is dropped, and ``ensure_member`` refuses its writes
    from now on. A removal this side already came back from (it is pending, let in again) changes
    nothing."""
    now = clock.now_iso()
    with store.tx() as db:
        if fp == me:
            if my_state(store, share_id, me) != "active":
                return
            db.execute("DELETE FROM people_outbox WHERE share_id = ?", (share_id,))
        db.execute(
            "UPDATE people_members SET state = 'removed', removed = COALESCE(removed, ?) WHERE share_id = ? "
            "AND fp = ? AND fp != (SELECT owner_fp FROM people_projects WHERE share_id = ?)",
            (now, share_id, fp, share_id),
        )


def on_leave(store: Store, share_id: str, fp: str) -> None:
    """A member left: stamped left, and on the owner's side nothing more is sent to them."""
    with store.tx() as db:
        db.execute(
            "UPDATE people_members SET state = 'left', removed = COALESCE(removed, ?) "
            "WHERE share_id = ? AND fp = ?",
            (clock.now_iso(), share_id, fp),
        )
        _stop_sending(db, share_id, fp)
