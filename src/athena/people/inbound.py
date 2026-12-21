"""The one door for envelopes from other people (ADR 0066).

In this order: shape and size, the author's key, the signature, authority, ``log.admit``, then each
envelope the log says is ready is applied, in order, by its type's handler in ``HANDLERS``. An
envelope already logged is skipped once its signature holds, so a bundle carried twice changes
nothing.

Which key: an ``invite`` is verified with its body's ``owner_pub`` and an ``accept`` with its body's
``pub`` (each must hash to the author's fingerprint); a newcomer's welcome with the ``owner_pub`` of the
invitation this install said yes to; everything else with its author's key from the roster. An author
not on the roster is ``unknown_member``.

Authority comes from the verified author and the stored roster, never from the payload: a body that
names another share, or any space, is ``wrong_project``. Only the owner sends ``OWNER_ONLY`` types; a
viewer adds nothing; someone removed, gone or not yet let in is ``unknown_member``; a type with no
handler is ``not_allowed``. A closed project takes no new contribution and no new person (``closed``,
ADR 0060), but still hears who left or was removed.

What is logged: a malformed envelope, one from someone not on the roster or not in any more, and a bad
signature never are, so they take no seq. One signed by someone on the roster and refused for what it
asks (``not_allowed``, ``closed``) is logged ``refused``: it holds its seq, so the author's later
envelopes are not held behind it, and it is never applied. The owner passes it on unchanged, and it
goes to newcomers in the history, so no stream has a gap anywhere; each door judges it again against
its own roster and logs it ``refused`` when it refuses it.

Seq: an invite, an accept and a newcomer's welcome are 0, outside the author's stream; everything
else, the roster welcome included, is 1 or more.

A newcomer's welcome is not held back: verified with the offer's key, its roster is taken and its
project made and linked, and this side counts itself ``pending`` while the history arrives behind it,
each envelope on its own through this door. While pending, the history of someone since removed or
gone is taken too (the owner applied it while they were in); the owner's roster welcome, which comes
after the history, makes this side ``active`` and ends that.

A handler may refuse what an envelope asks when it comes to apply it (a record its kind's rules refuse
here, a file whose bytes are not what it says): the envelope is then logged ``refused`` in its place,
holding its seq, passed on like any refusal, and the door answers ``not_allowed`` with the handler's
detail. Nothing of it is applied.

An envelope held for a gap was checked when it arrived. When the gap fills, it is checked again: one
whose author left or was removed since is logged ``set_aside``, and one the project no longer takes
(closed since) ``refused`` and passed on; neither is applied. Two envelopes take
effect even while they wait behind a gap, since nothing after them in that stream can depend on them:
a member's ``leave`` (what they wrote before it still counts when it arrives), and the owner's
``remove`` naming this side (the owner stopped sending, so the gap before it never fills).
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Literal, cast

from athena import admission
from athena.errors import ApiError
from athena.people import apply, envelope, log, members, streams
from athena.people.envelope import refuse
from athena.people.keys import Keys
from athena.people.wire import OWNER_ONLY, Envelope, EnvelopeType, MemberView, Refusal, Role
from athena.store import Store

if TYPE_CHECKING:
    import sqlite3

    from athena.app import Daemon

MALFORMED = "malformed"
#: What a viewer may not send: anything that adds to the project.
CONTENT: frozenset[str] = frozenset({"record", "file", "request_note"})
#: What a closed project no longer takes: new contributions, and a new person.
CLOSED_REFUSES: frozenset[str] = frozenset({"record", "file", "report", "request_note", "accept"})
#: Refusals of a roster member's signed envelope for what it asks: logged, holding the seq.
HOLDS_SEQ: frozenset[str] = frozenset({"not_allowed", "closed"})
_CEREMONY = ("invite", "accept")


@dataclass(frozen=True)
class Ctx:
    """What the door works with: the daemon (gate, spaces, admission) and this install's key."""

    daemon: Daemon
    keys: Keys


@dataclass(frozen=True)
class Scope:
    """Where a verified envelope lands, derived from its author and the roster, never from its body."""

    share_id: str
    space_id: str
    author_fp: str
    author_role: Role | Literal["owner"]


#: What a handler does with an envelope that passed the door: None once it took effect, or the refusal of
#: what it asks when it cannot take effect here (``_apply`` logs it ``refused`` and passes it on).
Apply = Callable[[Store, Ctx, Envelope, Scope], "Refusal | None"]


def _any_body(_body: dict[str, Any]) -> bool:
    return True


@dataclass(frozen=True)
class Handler:
    """What one envelope type does once it passed the door. ``body_ok`` is checked before the log
    takes it, so a malformed body is refused, not logged."""

    apply: Apply
    body_ok: Callable[[dict[str, Any]], bool] = _any_body


@dataclass
class ReceiveResult:
    status: Literal["accepted", "held", "skipped"]
    applied: list[str] = field(default_factory=list)  # envelope ids applied now, in order
    # released from a hold and not applied: their author left or was removed, the project closed, or
    # their handler refused what they ask
    set_aside: list[str] = field(default_factory=list)
    # the arriving envelope's own handler refused what it asks (``receive`` answers this refusal)
    refusal: Refusal | None = None


@dataclass(frozen=True)
class _Key:
    pub: str
    project: sqlite3.Row | None
    author: sqlite3.Row | None = None
    offer: sqlite3.Row | None = None


_DOOR = threading.RLock()


def receive(store: Store, ctx: Ctx, env: object) -> Refusal | ReceiveResult:
    """One envelope through the door: refused with a reason, or taken (applied, held or skipped)."""
    with _DOOR:
        if not envelope.shaped(env):
            return refuse("bad_signature", MALFORMED)
        e = cast(Envelope, env)
        if (big := envelope.check_size(e)) is not None:
            return big
        if not _seq_fits(e):
            return refuse("bad_signature", MALFORMED)
        key = _key(store, e)
        if not isinstance(key, _Key):
            return key
        if (bad := envelope.verify(e, key.pub)) is not None:
            return bad
        if store.query("SELECT 1 FROM people_log WHERE envelope_id = ?", (e["id"],)):
            return ReceiveResult("skipped")
        if (wrong := _payload(e)) is not None:
            return wrong
        if e["type"] == "invite" and key.project is None:  # an invitation for a project not here yet
            kept = members.keep_offer(store, e)
            return cast(Refusal, kept) if "error" in kept else ReceiveResult("accepted")
        scope = _authority(store, ctx, e, key)
        if not isinstance(scope, Scope):
            if scope["error"] in HOLDS_SEQ and e["seq"] >= 1 and key.project is not None:
                return _hold_seq(store, ctx, e, key, scope)
            return scope
        if e["type"] == "welcome" and e["seq"] == 0:
            return _welcome(store, ctx, e, scope, key)
        return _take(store, ctx, e, scope)


def _seq_fits(e: Envelope) -> bool:
    seq, kind = e["seq"], e["type"]
    if kind in _CEREMONY:
        return seq == 0
    if kind == "welcome":
        return seq >= 0
    return seq >= 1


def _key(store: Store, e: Envelope) -> _Key | Refusal:
    kind, body = e["type"], e["body"]
    found = members.project(store, e["share_id"])
    author = members.member(store, e["share_id"], e["author_fp"]) if found is not None else None
    if kind == "invite":
        if not members.invite_body_ok(body):
            return refuse("bad_signature", MALFORMED)
        return _Key(str(body["owner_pub"]), found, author)
    if kind == "accept":
        if not members.accept_body_ok(body):
            return refuse("bad_signature", MALFORMED)
        return _Key(str(body["pub"]), found, author)
    if kind == "welcome" and e["seq"] == 0 and found is None:
        offer = members.offer_row(store, e["share_id"], e["author_fp"])
        if offer is None:
            return refuse("wrong_project")
        return _Key(members.offer_pub(offer), None, offer=offer)
    if found is None:
        return refuse("wrong_project")
    if author is None:
        return refuse("unknown_member")
    return _Key(str(author["pub"]), found, author)


def _payload(e: Envelope) -> Refusal | None:
    """A body never says where it lands: one naming another share, or any space, is refused."""
    body = e["body"]
    if "space_id" in body or body.get("share_id", e["share_id"]) != e["share_id"]:
        return refuse("wrong_project")
    return None


def _closed(ctx: Ctx, space_id: str) -> Refusal | None:
    """Whether this side's copy of the project is closed (ADR 0060). Open item for the feature doc:
    members are not told yet that a project closed. Only the owner's copy closes, so a contributor's
    write after the close is refused there but still lands on the other members' copies when the owner
    passes it on (a newcomer is safe: a closed project lets nobody in, and it never reopens)."""
    try:
        admission.admit(ctx.daemon, space_id, "it takes nothing new from the people it is shared with")
    except ApiError as e:
        return refuse("closed") if e.error == "space_closed" else refuse("wrong_project")
    return None


def _may_write(store: Store, ctx: Ctx, share_id: str, env: Envelope) -> bool:
    """Whether the author still speaks in this share: the owner, someone in, and someone who left for
    what they wrote before their leave. While this side is pending, the history of anyone named on the
    roster is taken."""
    found = members.project(store, share_id)
    if found is not None and found["owner_fp"] == env["author_fp"]:
        return True
    author = members.member(store, share_id, env["author_fp"])
    if author is None or author["state"] in ("pending", "invited"):
        return False
    if author["state"] == "active" or members.my_state(store, share_id, ctx.keys.fingerprint) == "pending":
        return True
    return author["state"] == "left" and bool(
        store.query(
            "SELECT 1 FROM people_log WHERE share_id = ? AND author_fp = ? AND type = 'leave' AND seq >= ?",
            (share_id, env["author_fp"], env["seq"]),
        )
    )


def _scope(e: Envelope, project: sqlite3.Row, author: sqlite3.Row) -> Scope:
    owner = e["author_fp"] == project["owner_fp"]
    role = cast(Role, author["role"])
    return Scope(e["share_id"], str(project["space_id"]), e["author_fp"], "owner" if owner else role)


def _authority(store: Store, ctx: Ctx, e: Envelope, key: _Key) -> Scope | Refusal:
    kind = e["type"]
    if kind == "accept":
        return _accept(store, ctx, e, key)
    if key.project is None:  # a newcomer's welcome: the offer said whose it may be
        assert key.offer is not None
        if key.offer["answered"] is None:
            return refuse("not_allowed", "not answered here")
        if not members.welcome_body_ok(e["body"]):
            return refuse("bad_signature", MALFORMED)
        return Scope(e["share_id"], "", e["author_fp"], "owner")
    project, author = key.project, key.author
    if author is None:  # an invitation from someone not on the roster
        return refuse("unknown_member")
    owner = e["author_fp"] == project["owner_fp"]
    if not _may_write(store, ctx, e["share_id"], e):
        return refuse("unknown_member")
    if kind in OWNER_ONLY and not owner:
        return refuse("not_allowed")
    if kind in CONTENT and not owner and author["role"] != "contributor":
        return refuse("not_allowed")
    handler = HANDLERS.get(kind)
    if handler is None:
        return refuse("not_allowed", "not taken here")
    if not handler.body_ok(e["body"]):
        return refuse("bad_signature", MALFORMED)
    if kind in CLOSED_REFUSES and (shut := _closed(ctx, str(project["space_id"]))) is not None:
        return shut
    return _scope(e, project, author)


def _accept(store: Store, ctx: Ctx, e: Envelope, key: _Key) -> Scope | Refusal:
    """An accept must answer an invitation this install issued for this share, unused and unexpired,
    and it comes to the owner only."""
    project = key.project
    if project is None:
        return refuse("wrong_project")
    if project["role_of_me"] != members.OWNER or project["owner_fp"] != ctx.keys.fingerprint:
        return refuse("not_allowed", "only the owner lets people in")
    issued = members.issued_invite(store, str(e["body"]["invite_id"]))
    if issued is None or issued["share_id"] != e["share_id"]:
        return refuse("unknown_member", "no such invitation")
    if issued["used"] is not None:
        return refuse("expired", "already used")
    if members.expired(str(issued["expires"])):
        return refuse("expired")
    held = key.author
    if e["author_fp"] == project["owner_fp"] or (held is not None and held["state"] in ("active", "pending")):
        return refuse("not_allowed", "already in")
    space_id = str(project["space_id"])
    if (shut := _closed(ctx, space_id)) is not None:
        return shut
    return Scope(e["share_id"], space_id, e["author_fp"], cast(Role, issued["role"]))


def _hold_seq(store: Store, ctx: Ctx, e: Envelope, key: _Key, refusal: Refusal) -> Refusal:
    """A roster member's signed envelope refused for what it asks: logged ``refused`` in its place,
    and whatever was held behind it is applied now."""
    assert key.project is not None and key.author is not None
    admitted = log.admit(store, e, refused=True)
    if admitted.status == "replayed":
        return refuse("replayed")
    if admitted.status == "accepted":  # logged now: passed on (on the owner's side), unchanged
        members.forward(store, e, e["author_fp"])
    _apply(store, ctx, admitted.ready, _scope(e, key.project, key.author), ReceiveResult("accepted"), "")
    return refusal


def _released(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> Literal["set_aside", "refused"] | None:
    """A held envelope checked again in its turn: its author gone since, or the project closed since."""
    if not _may_write(store, ctx, scope.share_id, env):
        return "set_aside"
    if env["type"] in CLOSED_REFUSES and _closed(ctx, scope.space_id) is not None:
        return "refused"
    return None


def _apply(
    store: Store, ctx: Ctx, ready: list[Envelope], scope: Scope, done: ReceiveResult, arriving: str
) -> None:
    """Apply what the log released, in order; each one a hold released is checked again first, and one
    that took effect when it arrived (``_ends_now``) is not applied twice."""
    for item in ready:
        if item["id"] != arriving:
            if _ends_now(ctx, item):
                continue
            if (verdict := _released(store, ctx, item, scope)) is not None:
                log.settle(store, item["id"], verdict)
                if verdict == "refused":
                    members.forward(store, item, item["author_fp"])
                done.set_aside.append(item["id"])
                continue
        refused = HANDLERS[item["type"]].apply(store, ctx, item, scope)
        if refused is not None:  # what it asks cannot take effect here: refused in its place, seq held
            log.settle(store, item["id"], "refused")
            members.forward(store, item, item["author_fp"])
            if item["id"] == arriving:
                done.refusal = refused
            else:
                done.set_aside.append(item["id"])
            continue
        done.applied.append(item["id"])


def _ends_now(ctx: Ctx, e: Envelope) -> bool:
    """A leave, or the owner's removal of this side: each takes effect while it waits behind a gap."""
    return e["type"] == "leave" or (e["type"] == "remove" and e["body"].get("fp") == ctx.keys.fingerprint)


def _take(store: Store, ctx: Ctx, e: Envelope, scope: Scope) -> Refusal | ReceiveResult:
    """Log a checked envelope and apply what is ready now."""
    admitted = log.admit(store, e)
    if admitted.status == "skipped":
        return ReceiveResult("skipped")
    if admitted.status == "replayed":
        return refuse("replayed")
    if not admitted.ready:
        if _ends_now(ctx, e):
            HANDLERS[e["type"]].apply(store, ctx, e, scope)
            return ReceiveResult("held", applied=[e["id"]])
        return ReceiveResult("held")
    done = ReceiveResult("accepted")
    _apply(store, ctx, admitted.ready, scope, done, e["id"])
    return done.refusal if done.refusal is not None else done


def _welcome(store: Store, ctx: Ctx, e: Envelope, scope: Scope, key: _Key) -> Refusal | ReceiveResult:
    """A newcomer's welcome: the roster taken, the project made and linked, and this side pending until
    the history behind it has arrived and the owner's roster welcome says it is in. One for a project
    already linked here is logged and changes nothing."""
    me = ctx.keys.fingerprint
    body = e["body"]
    people = {m["fp"]: m for m in cast(list[MemberView], body["members"])}
    mine = people.get(me)
    if mine is None or mine["state"] != "active":
        return refuse("not_allowed", "not for this install")
    owner = people.get(e["author_fp"])
    if owner is None or owner["state"] != "active":
        return refuse("bad_signature", MALFORMED)
    share_id = e["share_id"]
    space_id = scope.space_id
    if key.project is None:
        assert key.offer is not None
        try:
            space_id = ctx.daemon.spaces.create({"name": body["project_name"]})["id"]
        except ApiError as refused:
            return refuse("not_allowed", refused.reason)
        owner_name = str(members.invitation(key.offer)["owner_name"])
        members.link(store, space_id, share_id, e["author_fp"], owner_name, mine["role"])
        members.take_roster(store, share_id, list(people.values()), me, owner_reach=key.offer["reach"])
        members.set_my_state(store, share_id, me, "pending")
    return _take(store, ctx, e, Scope(share_id, space_id, e["author_fp"], "owner"))


# --- the membership handlers ----------------------------------------------------------------------


def _on_invite(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> None:
    """The owner's invitation for a project already here: logged, nothing more."""


def _on_accept(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> None:
    members.on_accept(store, ctx.daemon, env, scope.space_id)


def _on_welcome(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> None:
    """A roster welcome from the owner's stream. A newcomer's welcome (seq 0) took its roster already."""
    if env["seq"] == 0:
        return
    people = cast(list[MemberView], env["body"]["members"])
    members.take_roster(store, scope.share_id, people, ctx.keys.fingerprint)


def _on_remove(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> None:
    members.on_remove(store, scope.share_id, str(env["body"]["fp"]), ctx.keys.fingerprint)


def _on_leave(store: Store, ctx: Ctx, env: Envelope, scope: Scope) -> None:
    """A member left: stamped left; the owner stops sending to them and passes the leave on."""
    members.on_leave(store, scope.share_id, scope.author_fp)
    members.forward(store, env, scope.author_fp)


#: One handler per envelope type taken here: membership's above, and one per row of ``streams.STREAMS``
#: (record, file, report, request_note), whose handlers are ``people/apply.py``'s. A type with none is
#: refused.
HANDLERS: dict[EnvelopeType, Handler] = {
    "invite": Handler(_on_invite, members.invite_body_ok),
    "accept": Handler(_on_accept, members.accept_body_ok),
    "welcome": Handler(_on_welcome, members.welcome_body_ok),
    "remove": Handler(_on_remove, members.remove_body_ok),
    "leave": Handler(_on_leave, members.leave_body_ok),
    **{row.type: Handler(*apply.HANDLERS[row.type]) for row in streams.STREAMS},
}
