"""Membership of a shared project (ADR 0066): invite, accept, the owner's signed card, welcome, roster,
removal, leave and erase, between two or three in-process daemons. Envelopes travel between them as a
bundle file would carry them (``people/bundle.py``) and enter through the one door (``people/inbound.py``);
the overlay and the loopback routes are WP4's."""

from __future__ import annotations

import copy
import json
from collections.abc import Iterator
from datetime import timedelta
from typing import Any

import pytest
from nacl.signing import SigningKey
from starlette.testclient import TestClient

from agents_kit import names, tool
from athena import clock, mcp, mcp_views, turn
from athena.agents import tools as agent_tools
from athena.app import Daemon
from athena.contracts import Card
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.export import bundle as export_bundle
from athena.peer import setup
from athena.people import bundle, envelope, inbound, log, members, outbox
from athena.people.inbound import ReceiveResult
from athena.people.keys import Keys
from athena.people.wire import ENVELOPE_MAX_BYTES, Envelope, Refusal
from athena.store import PEOPLE_TABLES

BANNED = ("agent", "peer")


class Side:
    """One person's Athena: a daemon over memory, its own key, and its signed cards run as the app
    runs them."""

    def __init__(self, name: str) -> None:
        self.name = name
        self.daemon = Daemon.open(None)
        daemon = self.daemon
        daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
        self.keys = members.keys_for(daemon)
        self.ctx = inbound.Ctx(daemon, self.keys)

    @property
    def store(self) -> Any:
        return self.daemon.store

    @property
    def fp(self) -> str:
        return self.keys.fingerprint

    def take(self, env: object) -> Refusal | ReceiveResult:
        return inbound.receive(self.store, self.ctx, env)

    def waiting_cards(self) -> list[Card]:
        return [c for c in self.daemon.gate.list("waiting") if c["action"] == "people_admit"]


def carry(src: Side, dst: Side) -> list[Refusal | ReceiveResult]:
    """What ``src`` has waiting for ``dst``, written to a bundle file, read back and taken through
    ``dst``'s door in order; each row then counts as delivered."""
    waiting = outbox.pending(src.store, to_fp=dst.fp)
    got = [dst.take(e) for e in bundle.import_(bundle.export([e for _, e in waiting]))]
    for to, e in waiting:
        outbox.mark(src.store, e["id"], to, "delivered")
    return got


def refused(got: object, error: str) -> bool:
    return isinstance(got, dict) and got["ok"] is False and got["error"] == error


def taken(got: object) -> ReceiveResult:
    assert isinstance(got, ReceiveResult), got
    return got


def logged(side: Side, env_id: str) -> bool:
    return bool(side.store.query("SELECT 1 FROM people_log WHERE envelope_id = ?", (env_id,)))


def state_of(side: Side, env_id: str) -> str | None:
    rows = side.store.query("SELECT state FROM people_log WHERE envelope_id = ?", (env_id,))
    return str(rows[0]["state"]) if rows else None


@pytest.fixture
def owner() -> Iterator[Side]:
    side = Side("Olga")
    yield side
    side.store.close()


@pytest.fixture
def ada() -> Iterator[Side]:
    side = Side("Ada")
    yield side
    side.store.close()


@pytest.fixture
def bo() -> Iterator[Side]:
    side = Side("Bo")
    yield side
    side.store.close()


@pytest.fixture
def seen(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str]]:
    """Stand-ins for the record and report streams (WP3 registers the real ones): each notes which
    install applied which envelope."""
    got: list[tuple[str, str]] = []

    def apply(_store: Any, ctx: inbound.Ctx, env: Envelope, _scope: inbound.Scope) -> None:
        got.append((ctx.keys.fingerprint, env["id"]))

    monkeypatch.setitem(inbound.HANDLERS, "record", inbound.Handler(apply))
    monkeypatch.setitem(inbound.HANDLERS, "report", inbound.Handler(apply))
    return got


def shared(owner: Side) -> tuple[str, str]:
    space = owner.daemon.spaces.create({"name": "Album"})["id"]
    return space, members.share(owner.store, owner.keys, space, owner.name)


def author(side: Side, share: str, kind: str = "record", body: dict[str, Any] | None = None) -> Envelope:
    """An envelope in ``side``'s own stream, whatever it asks, logged as its own (its seq is used)."""
    if body is None:
        body = {"kind": "note", "body": {"text": f"from {side.name}"}}
        if kind == "report":
            body = {"version": 1, "title": "Q1", "blocks": []}
    seq = log.next_seq(side.store, share, side.fp)
    env = envelope.make(side.keys, type=kind, share_id=share, seq=seq, body=body)
    log.record_own(side.store, env)
    return env


def write(member: Side, owner: Side, share: str) -> Envelope:
    """A member's record, on its way to the owner (the hub)."""
    env = author(member, share)
    outbox.enqueue(member.store, env, owner.fp)
    return env


def join(owner: Side, guest: Side, share: str, role: str = "contributor", **reach: str) -> Card:
    """Invite, import, accept, carry the accept, sign the card, carry the welcome."""
    answer = members.invite(owner.store, owner.keys, share, role, 3, reach=reach.get("owner"))
    offer = members.import_offer(guest.store, answer["envelope"])
    assert "invite_id" in offer, offer
    members.accept_offer(guest.store, guest.keys, answer["invite_id"], guest.name, reach=reach.get("guest"))
    assert [taken(g).status for g in carry(guest, owner)] == ["accepted"]
    [card] = [c for c in owner.waiting_cards() if c["args"]["fp"] == guest.fp]
    signed = owner.daemon.gate.resolve(card["id"], "approve")
    assert signed["state"] == "approved", signed
    for got in carry(owner, guest):
        assert taken(got).status == "accepted"
    return signed


# --- 1: the whole ceremony --------------------------------------------------------------------------


def test_invite_accept_sign_and_welcome_make_a_linked_project(
    owner: Side, ada: Side, seen: list[tuple[str, str]]
) -> None:
    space, share = shared(owner)
    assert share.startswith("shr_") and len(share) == 4 + 16
    notes = [author(owner, share), author(owner, share)]  # the project's history so far
    answer = members.invite(owner.store, owner.keys, share, "contributor", 3, reach="192.0.2.10:7341")
    assert answer["envelope"]["seq"] == 0 and answer["envelope"]["type"] == "invite"

    offer = members.import_offer(ada.store, answer["envelope"])
    assert offer == members.offer(ada.store, answer["invite_id"])
    assert offer["state"] == "invited" and offer["project_name"] == "Album" and offer["role"] == "contributor"
    assert offer["owner_code"] == owner.keys.code and offer["owner_name"] == "Olga"
    assert ada.daemon.spaces.list() == [] and outbox.pending(ada.store) == []  # the import did nothing else

    accept = members.accept_offer(ada.store, ada.keys, answer["invite_id"], "Ada", reach="192.0.2.20:7341")
    assert members.offer(ada.store, answer["invite_id"])["state"] == "pending"
    assert [(to, e["id"]) for to, e in outbox.pending(ada.store)] == [(owner.fp, accept["id"])]
    assert ada.daemon.spaces.list() == []  # nothing here until the welcome

    [got] = carry(ada, owner)
    assert taken(got).status == "accepted"
    [card] = owner.waiting_cards()
    assert card["space_id"] == space
    assert card["args"] == {
        "share_id": share,
        "fp": ada.fp,
        "name": "Ada",
        "role": "contributor",
        "code": ada.keys.code,
    }
    for word in ("Ada", "Album", "contributor", ada.keys.code):
        assert word in card["label"]
    assert not any(w in card["label"].lower() for w in BANNED)
    waiting = members.members(owner.store, share)
    assert waiting["owner"] is True
    assert [(m["name"], m["state"]) for m in waiting["members"]] == [("Olga", "active"), ("Ada", "pending")]
    assert outbox.pending(owner.store, to_fp=ada.fp) == []  # the unsigned card admits nobody
    row = members.member(owner.store, share, ada.fp)
    assert row is not None and row["reach"] == "192.0.2.20:7341"

    signed = owner.daemon.gate.resolve(card["id"], "approve")
    assert signed["state"] == "approved" and "Ada is in the project" in signed.get("outcome", "")
    sent = [e for _, e in outbox.pending(owner.store, to_fp=ada.fp)]
    assert [e["type"] for e in sent] == ["welcome", "record", "record", "welcome"]
    welcome, roster_update = sent[0], sent[-1]
    assert welcome["seq"] == 0 and "history" not in welcome["body"]
    assert sent[1:3] == notes  # the history: the original envelopes, as their author signed them
    assert roster_update["seq"] == 3 and roster_update["body"]["members"] == welcome["body"]["members"]

    assert [taken(g).status for g in carry(owner, ada)] == ["accepted"] * 4
    [made] = ada.daemon.spaces.list()
    assert made["name"] == "Album"
    linked = members.project(ada.store, share)
    assert linked is not None and linked["space_id"] == made["id"]
    assert (linked["role_of_me"], linked["owner_fp"], linked["owner_name"]) == (
        "contributor",
        owner.fp,
        "Olga",
    )
    assert [fp for fp, _ in seen] == [ada.fp, ada.fp]  # the history went through Ada's door
    assert [e for _, e in seen] == [n["id"] for n in notes]
    theirs = members.members(ada.store, share)
    assert theirs["owner"] is False
    assert {(m["name"], m["state"]) for m in theirs["members"]} == {("Olga", "active"), ("Ada", "active")}
    olga = members.member(ada.store, share, owner.fp)
    assert olga is not None and olga["reach"] == "192.0.2.10:7341"
    assert members.offer(ada.store, answer["invite_id"])["state"] == "active"

    later = author(owner, share)  # the owner's stream goes on without a gap on Ada's side
    assert members.forward(owner.store, later, owner.fp) == 1
    [got] = carry(owner, ada)
    assert taken(got).applied == [later["id"]]
    again = owner.daemon.gate.resolve(card["id"], "approve")  # the same signature again sends nothing
    assert again["state"] == "approved" and outbox.pending(owner.store, to_fp=ada.fp) == []


def test_the_words_a_person_is_shown_name_no_mechanism(owner: Side, ada: Side) -> None:
    _, share = shared(owner)
    answer = members.invite(owner.store, owner.keys, share, "viewer", 1)
    members.import_offer(ada.store, answer["envelope"])
    members.accept_offer(ada.store, ada.keys, answer["invite_id"], "Ada")
    carry(ada, owner)
    [card] = owner.waiting_cards()
    for text in (card["label"], *members.ROLE_WORDS.values()):
        assert not any(w in text.lower() for w in BANNED), text
    assert "viewer, who sees" in card["label"]


def test_a_declined_card_admits_nobody_and_a_card_for_someone_removed_is_set_aside(
    owner: Side, ada: Side, bo: Side
) -> None:
    _, share = shared(owner)
    for side in (ada, bo):
        answer = members.invite(owner.store, owner.keys, share, "viewer", 1)
        members.import_offer(side.store, answer["envelope"])
        members.accept_offer(side.store, side.keys, answer["invite_id"], side.name)
        carry(side, owner)
    cards = {c["args"]["fp"]: c for c in owner.waiting_cards()}
    declined = owner.daemon.gate.resolve(cards[ada.fp]["id"], "decline")
    assert declined["state"] == "declined" and outbox.pending(owner.store, to_fp=ada.fp) == []
    members.remove_member(owner.store, owner.keys, share, bo.fp)  # removed while the card waited
    late = owner.daemon.gate.resolve(cards[bo.fp]["id"], "approve")
    assert late["state"] == "superseded" and "nobody was let in" in late.get("outcome", "")
    assert outbox.pending(owner.store) == []  # nothing left for anyone


# --- 2: an invitation is used once, by the key it names, while it lasts ----------------------------


def stray_accept(signer: Keys, share: str, invite_id: str, *, claims: Keys | None = None) -> dict[str, Any]:
    """An accept whose author and body name ``claims`` (default: the signer), signed by ``signer``."""
    who = claims or signer
    bare: dict[str, Any] = {
        "v": 1,
        "id": clock.mint("env_"),
        "type": "accept",
        "share_id": share,
        "author_fp": who.fingerprint,
        "seq": 0,
        "created": clock.now_iso(),
        "body": {"invite_id": invite_id, "name": "Eve", "pub": who.public_b64},
    }
    bare["sig"] = signer.sign(envelope.canonical(bare))
    return bare


def test_a_used_expired_forged_or_unknown_invitation_is_refused(
    owner: Side, ada: Side, bo: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, share = shared(owner)
    first = members.invite(owner.store, owner.keys, share, "contributor", 1)
    for side in (ada, bo):  # the invitation travels as it is: Bo was handed Ada's copy
        members.import_offer(side.store, first["envelope"])
        members.accept_offer(side.store, side.keys, first["invite_id"], side.name)
    assert taken(carry(ada, owner)[0]).status == "accepted"
    [second_use] = carry(bo, owner)
    assert refused(second_use, "expired") and second_use.get("detail") == "already used"

    late = members.invite(owner.store, owner.keys, share, "viewer", 1)
    cy = Side("Cy")
    try:
        members.import_offer(cy.store, late["envelope"])
        members.accept_offer(cy.store, cy.keys, late["invite_id"], "Cy")
        ahead = clock.now() + timedelta(days=2)
        monkeypatch.setattr(clock, "now", lambda: ahead)
        [ran_out] = carry(cy, owner)
        assert refused(ran_out, "expired") and "detail" not in ran_out
        monkeypatch.undo()
    finally:
        cy.store.close()

    open_one = members.invite(owner.store, owner.keys, share, "viewer", 1)
    dee, eve = Keys(SigningKey.generate().encode()), Keys(SigningKey.generate().encode())
    forged = stray_accept(eve, share, open_one["invite_id"], claims=dee)  # Dee's name and key, Eve's hand
    other_key = stray_accept(eve, share, open_one["invite_id"])  # Eve's envelope naming Dee's key
    other_key["body"]["pub"] = dee.public_b64
    other_key["sig"] = eve.sign(envelope.canonical(other_key))
    never = stray_accept(dee, share, "inv_000000000000")
    foreign = stray_accept(dee, "shr_ffffffffffffffff", open_one["invite_id"])
    outcomes = [owner.take(e) for e in (forged, other_key, never, foreign)]
    assert refused(outcomes[0], "bad_signature") and refused(outcomes[1], "bad_signature")
    assert refused(outcomes[2], "unknown_member") and refused(outcomes[3], "wrong_project")
    for env in (forged, other_key, never, foreign):
        assert not logged(owner, env["id"])  # a refused envelope takes no place in the log
    assert [c["args"]["fp"] for c in owner.waiting_cards()] == [ada.fp]  # one card, Ada's
    assert taken(owner.take(stray_accept(dee, share, open_one["invite_id"]))).status == "accepted"


def test_an_invitation_is_kept_only_when_whole_and_in_time(owner: Side, ada: Side) -> None:
    _, share = shared(owner)
    answer = members.invite(owner.store, owner.keys, share, "viewer", 1)
    bent = copy.deepcopy(answer["envelope"])
    bent["body"]["role"] = "contributor"
    assert refused(members.import_offer(ada.store, bent), "bad_signature")
    assert refused(members.import_offer(owner.store, answer["envelope"]), "not_allowed")  # already in it
    assert members.import_offer(ada.store, answer["envelope"]) == members.import_offer(
        ada.store, answer["envelope"]
    )
    with pytest.raises(Exception, match="1 to 7 days"):
        members.invite(owner.store, owner.keys, share, "viewer", 8)
    with pytest.raises(Exception, match="viewer or contributor"):
        members.invite(owner.store, owner.keys, share, "owner", 1)
    with pytest.raises(Exception, match="Only the project's owner"):
        members.invite(owner.store, ada.keys, share, "viewer", 1)


# --- 3: only the owner speaks for the roster, and a viewer adds nothing -----------------------------


def test_a_members_owner_only_envelopes_and_a_viewers_record_are_not_allowed(
    owner: Side, ada: Side, bo: Side, seen: list[tuple[str, str]]
) -> None:
    _, share = shared(owner)
    join(owner, ada, share, "contributor")
    join(owner, bo, share, "viewer")
    carry(owner, ada)  # Bo's arrival, told to Ada
    expires = clock.iso(clock.now() + timedelta(days=1))
    own_invite = envelope.make(
        ada.keys,
        type="invite",
        share_id=share,
        seq=0,
        body={
            "invite_id": clock.mint("inv_"),
            "project_name": "Album",
            "role": "viewer",
            "expires": expires,
            "owner_name": "Ada",
            "owner_pub": ada.keys.public_b64,
        },
    )
    roster = members.roster(owner.store, share)
    by_ada = [
        author(ada, share, "remove", {"fp": bo.fp}),
        author(
            ada,
            share,
            "welcome",
            {"share_id": share, "project_name": "A", "role": "viewer", "members": roster},
        ),
        author(ada, share, "report"),
    ]
    viewer_note = author(bo, share)
    for env in (own_invite, *by_ada, viewer_note):
        got = owner.take(env)
        assert refused(got, "not_allowed"), (env["type"], got)
    assert state_of(owner, own_invite["id"]) is None  # an invitation has no seq to hold
    assert [state_of(owner, e["id"]) for e in (*by_ada, viewer_note)] == ["refused"] * 4  # each holds its seq
    at_bo, at_ada = carry(owner, bo), carry(owner, ada)  # passed on unchanged, and judged again there
    assert len(at_bo) == 3 and all(refused(g, "not_allowed") for g in at_bo)
    assert len(at_ada) == 1 and refused(at_ada[0], "not_allowed")
    assert [state_of(bo, e["id"]) for e in by_ada] == ["refused"] * 3
    assert state_of(ada, viewer_note["id"]) == "refused"
    assert seen == [] and members.my_state(bo.store, share, bo.fp) == "active"  # her "remove" did nothing

    note = write(ada, owner, share)  # her fourth: not held behind the three refused
    assert taken(carry(ada, owner)[0]).applied == [note["id"]]
    report = author(owner, share, "report")  # and the owner's report reaches a member
    members.forward(owner.store, report, owner.fp)
    carry(owner, ada)
    assert (ada.fp, report["id"]) in seen and (owner.fp, note["id"]) in seen
    passed = {h["id"] for h in log.history(owner.store, share)}
    assert {e["id"] for e in (*by_ada, viewer_note)} <= passed  # a newcomer judges them again too


def test_a_refusal_holds_its_seq_before_and_after_a_gap(owner: Side, ada: Side, seen: list[Any]) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    first, second = author(ada, share, "report"), author(ada, share)  # 1 is not hers to send; 2 is
    assert taken(owner.take(second)).status == "held"
    assert refused(owner.take(first), "not_allowed")  # it takes seq 1, and 2 behind it applies
    assert [e for _, e in seen] == [second["id"]] and state_of(owner, first["id"]) == "refused"

    third, fourth, fifth = author(ada, share, "report"), author(ada, share), author(ada, share)
    assert refused(owner.take(third), "not_allowed")  # 3, past nothing: in place
    assert taken(owner.take(fifth)).status == "held"
    assert taken(owner.take(fifth)).status == "skipped" and state_of(owner, fifth["id"]) == "held"
    got = taken(owner.take(fourth))
    assert got.applied == [fourth["id"], fifth["id"]]
    sixth, seventh = author(ada, share, "report"), author(ada, share)
    assert taken(owner.take(seventh)).status == "held"
    assert refused(owner.take(sixth), "not_allowed")
    assert state_of(owner, sixth["id"]) == "refused" and state_of(owner, seventh["id"]) == "applied"
    eighth, ninth, tenth = author(ada, share), author(ada, share, "report"), author(ada, share)
    assert refused(owner.take(ninth), "not_allowed")  # refused past a gap: it waits for its turn
    assert state_of(owner, ninth["id"]) == "held_refused"
    assert taken(owner.take(eighth)).applied == [eighth["id"]] and state_of(owner, ninth["id"]) == "refused"
    assert taken(owner.take(tenth)).applied == [tenth["id"]]


def test_a_body_that_names_another_project_is_refused(owner: Side, ada: Side, seen: list[Any]) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    for body in (
        {"kind": "note", "body": {}, "share_id": "shr_ffffffffffffffff"},
        {"kind": "n", "space_id": "x"},
    ):
        env = envelope.make(ada.keys, type="record", share_id=share, seq=1, body=body)
        assert refused(owner.take(env), "wrong_project") and state_of(owner, env["id"]) is None
    assert seen == []


# --- 4: removal stops delivery at once, says what they hold, and tells them -------------------------


def test_removal_stops_delivery_counts_what_they_hold_and_tells_them(
    owner: Side, ada: Side, bo: Side, seen: list[tuple[str, str]]
) -> None:
    _, share = shared(owner)
    author(owner, share)
    author(owner, share)
    join(owner, ada, share)
    join(owner, bo, share)
    carry(owner, ada)  # Bo's arrival, told to Ada
    third = author(owner, share)
    assert members.forward(owner.store, third, owner.fp) == 2
    assert [e["id"] for _, e in outbox.pending(owner.store, to_fp=ada.fp)] == [third["id"]]

    answer = members.remove_member(owner.store, owner.keys, share, ada.fp)
    # the two of her history are hers to keep; the third, still waiting, never leaves
    assert answer == {"fp": ada.fp, "holds": {"records": 2, "files": 0, "reports": 0}}
    told = [e for _, e in outbox.pending(owner.store, to_fp=ada.fp)]
    assert (
        [e["type"] for e in told] == ["remove"] and told[0]["seq"] >= 1 and told[0]["body"] == {"fp": ada.fp}
    )
    gone = members.member(owner.store, share, ada.fp)
    assert gone is not None and gone["state"] == "removed" and gone["removed"]
    assert members.remove_member(owner.store, owner.keys, share, ada.fp) == answer  # again: nothing more sent
    assert len(outbox.pending(owner.store, to_fp=ada.fp)) == 1

    before = list(seen)
    late = write(ada, owner, share)  # written before she heard
    [got] = carry(ada, owner)
    assert refused(got, "unknown_member") and seen == before and state_of(owner, late["id"]) is None

    [heard] = carry(owner, ada)  # the third never came, so it waits behind a gap and acts all the same
    assert taken(heard).status == "held" and taken(heard).applied == [told[0]["id"]]
    me = members.member(ada.store, share, ada.fp)
    assert me is not None and me["state"] == "removed"
    assert (
        ada.store.query("SELECT COUNT(*) AS n FROM people_outbox WHERE share_id = ?", (share,))[0]["n"] == 0
    )
    with pytest.raises(ApiError, match="no longer in this project"):
        members.ensure_member(ada.store, ada.keys, share)
    assert (
        len(log.history(ada.store, share)) >= 2 and len(ada.daemon.spaces.list()) == 1
    )  # what she holds stays

    assert [taken(g).status for g in carry(owner, bo)] == ["accepted", "accepted"]  # the third, the removal
    at_bo = members.member(bo.store, share, ada.fp)
    assert at_bo is not None and at_bo["state"] == "removed"
    assert refused(bo.take(late), "unknown_member")  # nobody passes a removed member's word on


def test_a_held_envelope_whose_author_was_removed_meanwhile_is_logged_not_applied(
    owner: Side, ada: Side, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    first, second = write(ada, owner, share), write(ada, owner, share)
    applied: list[str] = []

    def apply(_store: Any, _ctx: Any, env: Envelope, _scope: Any) -> None:
        applied.append(env["id"])
        if env["id"] == first["id"]:  # the owner removes Ada while her second is held
            members.remove_member(owner.store, owner.keys, share, ada.fp)

    monkeypatch.setitem(inbound.HANDLERS, "record", inbound.Handler(apply))
    assert taken(owner.take(second)).status == "held"
    got = taken(owner.take(first))
    assert got.applied == [first["id"]] and got.set_aside == [second["id"]]
    assert applied == [first["id"]] and state_of(owner, second["id"]) == "set_aside"
    assert second["id"] not in {h["id"] for h in log.history(owner.store, share)}  # it ends her stream


def test_a_record_after_leaving_is_kept_out_even_when_it_arrives_first(
    owner: Side, ada: Side, seen: list[tuple[str, str]]
) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    gone = members.leave(ada.store, ada.keys, share)
    after = author(ada, share)  # a client that kept writing after it left
    assert taken(owner.take(after)).status == "held"
    got = taken(owner.take(gone))
    assert got.applied == [gone["id"]] and got.set_aside == [after["id"]] and seen == []
    left = members.member(owner.store, share, ada.fp)
    assert left is not None and left["state"] == "left" and state_of(owner, after["id"]) == "set_aside"


def test_what_was_written_before_a_leave_still_counts_when_it_arrives_after(
    owner: Side, ada: Side, seen: list[tuple[str, str]]
) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    note = author(ada, share)
    gone = members.leave(ada.store, ada.keys, share)
    early = taken(owner.take(gone))  # it waits for the note, and takes effect at once
    assert early.status == "held" and early.applied == [gone["id"]]
    left = members.member(owner.store, share, ada.fp)
    assert left is not None and left["state"] == "left"
    got = taken(owner.take(note))
    assert got.applied == [note["id"]] and (owner.fp, note["id"]) in seen  # the leave is not taken twice
    assert state_of(owner, gone["id"]) == "applied"
    assert [e["id"] for _, e in outbox.pending(owner.store)] == []  # Ada was the only member


# --- 5: the roster reaches everyone, so everyone can verify everyone ------------------------------


def test_a_newcomers_roster_reaches_members_who_then_verify_the_newcomer(
    owner: Side, ada: Side, bo: Side, seen: list[tuple[str, str]]
) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    join(owner, bo, share)
    news = outbox.pending(owner.store, to_fp=ada.fp)
    assert [(e["type"], e["seq"] >= 1) for _, e in news] == [("welcome", True)]

    note = write(bo, owner, share)
    assert taken(carry(bo, owner)[0]).applied == [note["id"]]
    assert refused(ada.take(note), "unknown_member")  # before the roster, Bo is nobody to Ada
    assert members.forward(owner.store, note, bo.fp) == 1  # the hub passes it on, Bo's signature intact
    assert [taken(g).status for g in carry(owner, ada)] == ["accepted", "accepted"]
    assert (ada.fp, note["id"]) in seen
    bo_at_ada = members.member(ada.store, share, bo.fp)
    assert bo_at_ada is not None and bo_at_ada["state"] == "active" and bo_at_ada["role"] == "contributor"

    later = author(owner, share)  # every member follows the owner's stream without a gap
    members.forward(owner.store, later, owner.fp)
    for side in (ada, bo):
        [got] = carry(owner, side)
        assert taken(got).applied == [later["id"]]


def test_a_leave_is_passed_on_so_every_member_knows_at_once(
    owner: Side, ada: Side, bo: Side, seen: list[Any]
) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    join(owner, bo, share)
    carry(owner, ada)
    gone = members.leave(ada.store, ada.keys, share)
    assert taken(carry(ada, owner)[0]).applied == [gone["id"]]
    assert [e["id"] for _, e in outbox.pending(owner.store, to_fp=bo.fp)] == [gone["id"]]
    assert taken(carry(owner, bo)[0]).applied == [gone["id"]]
    at_bo = members.member(bo.store, share, ada.fp)
    assert at_bo is not None and at_bo["state"] == "left"
    with pytest.raises(ApiError, match="no longer in this project"):
        members.ensure_member(ada.store, ada.keys, share)


def test_a_history_larger_than_one_envelope_reaches_a_newcomer_whole(
    owner: Side, ada: Side, bo: Side, seen: list[tuple[str, str]]
) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    hers = [write(ada, owner, share), write(ada, owner, share)]
    carry(ada, owner)
    big = [author(owner, share, body={"kind": "note", "body": {"text": "x" * 60_000}}) for _ in range(20)]
    assert sum(envelope.size_of(e) for e in big) > ENVELOPE_MAX_BYTES
    members.remove_member(owner.store, owner.keys, share, ada.fp)  # what she wrote stays in the history

    join(owner, bo, share)
    got = [e for fp, e in seen if fp == bo.fp]
    assert sorted(got) == sorted(e["id"] for e in [*hers, *big])  # each once, Ada's included
    still = bo.store.query(
        "SELECT COUNT(*) AS n FROM people_log WHERE share_id = ? AND state NOT IN ('applied')", (share,)
    )
    assert still[0]["n"] == 0  # nothing held, nothing refused
    assert members.my_state(bo.store, share, bo.fp) == "active"  # the owner's roster closed the history
    ada_at_bo = members.member(bo.store, share, ada.fp)
    assert ada_at_bo is not None and ada_at_bo["state"] == "removed"
    assert refused(bo.take(author(ada, share)), "unknown_member")  # her new word is no history

    welcome = outbox.pending(owner.store, to_fp=bo.fp, state="delivered")[0][1]
    assert welcome["type"] == "welcome" and welcome["seq"] == 0 and "history" not in welcome["body"]
    stranger = Side("Zed")
    try:  # a welcome to an install that never said yes to this project
        assert refused(stranger.take(welcome), "wrong_project")
    finally:
        stranger.store.close()


def test_a_refused_envelope_is_passed_on_so_no_side_is_left_waiting(
    owner: Side, ada: Side, bo: Side, seen: list[tuple[str, str]]
) -> None:
    _, share = shared(owner)
    join(owner, ada, share)
    join(owner, bo, share)
    carry(owner, ada)
    bad = author(ada, share, "report")  # her seq 1: a report is the owner's to send
    good = write(ada, owner, share)  # her seq 2
    assert refused(owner.take(bad), "not_allowed")
    assert taken(carry(ada, owner)[0]).applied == [good["id"]]
    members.forward(owner.store, good, ada.fp)  # as the record's own handler will
    first, then = carry(owner, bo)
    assert refused(first, "not_allowed") and taken(then).applied == [good["id"]]

    cy = Side("Cy")
    try:
        answer = members.invite(owner.store, owner.keys, share, "viewer", 3)
        members.import_offer(cy.store, answer["envelope"])
        members.accept_offer(cy.store, cy.keys, answer["invite_id"], "Cy")
        carry(cy, owner)
        [card] = [c for c in owner.waiting_cards() if c["args"]["fp"] == cy.fp]
        owner.daemon.gate.resolve(card["id"], "approve")
        got = carry(owner, cy)  # the welcome, the history (the refused report in it), the roster
        refusals = [g for g in got if not isinstance(g, ReceiveResult)]
        assert len(refusals) == 1 and refused(refusals[0], "not_allowed")
        assert all(g.status == "accepted" for g in got if isinstance(g, ReceiveResult))
        assert members.my_state(cy.store, share, cy.fp) == "active"
        assert [taken(g).status for g in carry(owner, bo)] == ["accepted"]  # Cy's arrival, told to Bo

        later = write(ada, owner, share)  # her seq 3 reaches everyone, held nowhere
        assert taken(carry(ada, owner)[0]).applied == [later["id"]]
        members.forward(owner.store, later, ada.fp)
        for side in (bo, cy):
            assert [taken(g).applied for g in carry(owner, side)] == [[later["id"]]]
        for side in (owner, bo, cy):
            stuck = side.store.query("SELECT COUNT(*) AS n FROM people_log WHERE state LIKE 'held%'")
            assert stuck[0]["n"] == 0 and state_of(side, bad["id"]) == "refused"
        assert not [s for s, e in seen if e == bad["id"]]  # applied nowhere
        assert {s for s, e in seen if e == good["id"]} == {owner.fp, bo.fp, cy.fp}
    finally:
        cy.store.close()


# --- the other verbs of a membership's life --------------------------------------------------------


def test_revoke_decline_leave_and_a_closed_project(owner: Side, ada: Side, bo: Side, seen: list[Any]) -> None:
    space, share = shared(owner)
    withdrawn = members.invite(owner.store, owner.keys, share, "viewer", 1)
    members.revoke_invite(owner.store, owner.keys, withdrawn["invite_id"])
    members.import_offer(bo.store, withdrawn["envelope"])
    members.accept_offer(bo.store, bo.keys, withdrawn["invite_id"], "Bo")
    assert refused(carry(bo, owner)[0], "expired")

    offered = members.invite(owner.store, owner.keys, share, "viewer", 1)
    members.import_offer(bo.store, offered["envelope"])
    members.decline_offer(bo.store, offered["invite_id"])
    with pytest.raises(ApiError, match="no such invitation"):
        members.offer(bo.store, offered["invite_id"])

    join(owner, ada, share)
    join(owner, bo, share)
    carry(owner, ada)
    owner.daemon.spaces.set_phase(space, "delivered")
    owner.daemon.spaces.set_phase(space, "closed")
    note = write(ada, owner, share)  # her Athena does not know the project closed
    assert refused(carry(ada, owner)[0], "closed") and state_of(owner, note["id"]) == "refused"
    assert seen == [] and [e["id"] for _, e in outbox.pending(owner.store, to_fp=bo.fp)] == [note["id"]]
    with pytest.raises(ApiError, match="closed"):
        members.invite(owner.store, owner.keys, share, "viewer", 1)
    outbox.enqueue(owner.store, author(owner, share), ada.fp)  # still waiting for her
    left = members.leave(ada.store, ada.keys, share)  # who leaves is still heard
    assert taken(carry(ada, owner)[0]).applied == [left["id"]]  # not held behind the refused note
    gone = members.member(owner.store, share, ada.fp)
    assert gone is not None and gone["state"] == "left" and outbox.pending(owner.store, to_fp=ada.fp) == []
    # Bo's copy is not closed, so the note lands there (an open item: members are not told a project
    # closed); the leave follows it, not held
    assert [taken(g).applied for g in carry(owner, bo)] == [[note["id"]], [left["id"]]]
    assert (bo.fp, note["id"]) in seen and (owner.fp, note["id"]) not in seen
    her = members.member(bo.store, share, ada.fp)
    assert her is not None and her["state"] == "left"
    with pytest.raises(ApiError, match="cannot leave"):
        members.leave(owner.store, owner.keys, share)


# --- 6: erasing a project ends every membership --------------------------------------------------


def test_erase_ends_every_membership_on_both_sides(owner: Side, ada: Side, seen: list[Any]) -> None:
    space, share = shared(owner)
    author(owner, share)
    join(owner, ada, share)
    members.invite(owner.store, owner.keys, share, "viewer", 1)  # an open invitation goes too
    write(ada, owner, share)
    carry(ada, owner)

    dump = export_bundle(owner.store.db)
    assert {"people_projects", "people_members"} <= set(dump["data"])
    assert all("reach" not in row for row in dump["data"]["people_members"])
    assert not {"people_invites", "people_offers", "people_log", "people_outbox"} & set(dump["data"])

    owner.daemon.spaces.erase(space)
    [theirs] = ada.daemon.spaces.list()
    ada.daemon.spaces.erase(theirs["id"])
    for side in (owner, ada):
        for table in (*PEOPLE_TABLES, "people_projects"):
            held = side.store.query(f"SELECT COUNT(*) AS n FROM {table} WHERE share_id = ?", (share,))
            assert held[0]["n"] == 0, (side.name, table)
    with pytest.raises(Exception, match="no such shared project"):  # nothing of the share is left
        members.invite(owner.store, owner.keys, share, "viewer", 1)


# --- 7: the card is the daemon's alone -----------------------------------------------------------


def test_people_admit_is_never_offered_to_a_model_or_an_outside_client(
    client: TestClient, daemon: Daemon
) -> None:
    daemon.mcp_url = "http://127.0.0.1:9/mcp"
    space = daemon.spaces.create({"name": "Album"})["id"]
    offered: list[dict[str, Any]] = [*turn.TOOLS.values(), *setup.tools(), *agent_tools.offered()]
    for where in ("", space):
        offered += mcp.chat_tools(daemon, where) + mcp_views.offered(daemon, where)
    assert "people_admit" not in {t["function"]["name"] for t in offered}
    assert "people_admit" not in json.dumps(offered)

    token = client.post("/mcp/lease", json={"space_id": space}).json()["token"]
    assert "people_admit" not in names(client, token)
    assert tool(client, token, "people_admit", share_id="shr_0", fp="x")["isError"] is True
    agent = client.post(f"/spaces/{space}/agents", json={"label": "C", "tools": ["people_admit"]})
    assert agent.status_code == 400
    done = turn.dispatch(daemon, space, ToolCall("c1", "people_admit", {"share_id": "shr_0", "fp": "x"}))
    assert done.refused and done.card is None
    assert daemon.gate.list() == []
