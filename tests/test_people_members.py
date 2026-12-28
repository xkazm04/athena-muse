"""Who comes into a shared project and who goes out of it (ADR 0066, ADR 0070): the ceremony, what is
refused at the door, removal, leaving and coming back."""

from __future__ import annotations

import contextlib
import copy
import json
import shutil
import sqlite3
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from agents_kit import names, tool
from athena import clock, mcp, mcp_views, turn
from athena.agents import tools as agent_tools
from athena.app import Daemon
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.export import bundle as export_bundle
from athena.peer import setup
from athena.people import apply, envelope, links, log, members, parcel, roster, streams, sync
from athena.people.inbound import Received
from athena.people.keys import Keys
from athena.people.wire import HELD_MAX, Envelope, EnvelopeType
from athena.store import PEOPLE_TABLES
from people_kit import Side, exchange, hand, join, people, refusals, say_yes, settle, share, sign

__all__ = ["people"]


People = Callable[..., list[Side]]
BANNED = ("agent", "peer")


def says(author: Side, s: str, kind: EnvelopeType, body: dict[str, Any]) -> Envelope:
    """An envelope in ``author``'s own stream, whatever it asks, as a changed program would write it."""
    return log.write(author.store, author.keys, s, kind, body)


def opened(at: Side, sealed: bytes) -> dict[str, Any]:
    got = parcel.unseal(at.keys, sealed)
    assert got is not None
    return dict(got[0])


def bring(signer: Keys, to: Side, s: str, yes: dict[str, Any] | Envelope) -> Any:
    """What ``to``'s door answers a stranger's yes, in a parcel ``signer`` made."""
    parts: dict[str, Any] = {"have": {}, "want": [], "envelopes": [], "refused": [], "pieces": []}
    return to.hears(parcel.seal(signer, to.fp, to.keys.public_b64, s, **parts, extra={"accept": yes}))


def stray(signer: Keys, s: str, invite_id: str, *, claims: Keys | None = None, name: str = "Eve") -> Envelope:
    """A yes whose author and body name ``claims`` (default: the signer), signed by ``signer``."""
    who = claims or signer
    env = envelope.make(
        signer, type="accept", share_id=s, seq=0,
        body={"invite_id": invite_id, "name": name, "pub": who.public_b64},
    )  # fmt: skip
    env["author_fp"] = who.fingerprint
    env["sig"] = signer.sign(envelope._head(dict(env)))
    return env


def logged(side: Side, env: Envelope) -> str | None:
    rows = side.store.query("SELECT state FROM people_log WHERE envelope_id = ?", (env["id"],))
    return str(rows[0]["state"]) if rows else None


# --- the whole ceremony ------------------------------------------------------------------------------


def test_invite_yes_code_and_signature_make_a_shared_project(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga, "Album")
    assert s.startswith("shr_") and len(s) == 4 + 16
    olga.note(s, "Plan", "what came before")
    made = members.invite(olga.store, olga.keys, s, "contributor", 3, reach="192.0.2.10:7341")
    assert made["envelope"]["seq"] == 0 and made["envelope"]["type"] == "invite"
    offer = members.import_offer(ada.store, ada.fp, made["envelope"])
    assert "error" not in offer
    assert offer["state"] == "invited" and offer["project_name"] == "Album"
    assert offer["owner_code"] == olga.keys.code and offer["owner_name"] == "Olga"
    assert ada.daemon.spaces.list() == [] and ada.bundle() == b""  # reading it did nothing else

    members.accept_offer(ada.store, ada.keys, made["invite_id"], "Ada", reach="192.0.2.20:7341")
    assert members.offers(ada.store, ada.fp)[0]["state"] == "pending"
    assert ada.daemon.spaces.list() == []  # nothing here until she is let in
    exchange(ada, olga, s)
    [card] = olga.cards()
    assert card["args"] == {
        "share_id": s, "fp": ada.fp, "name": "Ada", "role": "contributor", "code": ada.keys.code,
    }  # fmt: skip
    for word in ("Ada", "Album", "contributor", ada.keys.code):
        assert word in card["label"]
    assert not any(w in card["label"].lower() for w in BANNED)
    assert olga.state(s, ada) == "pending"
    row = roster.member(olga.store, s, ada.fp)
    assert row is not None and row["reach"] == "192.0.2.20:7341"

    # Until the card is signed she is told nothing: not a name, not even how much there is.
    waiting = olga.says(s, ada)
    assert waiting is not None
    inside = opened(ada, waiting.sealed)
    assert inside["envelopes"] == [] and inside["pieces"] == [] and "notice" not in inside
    assert set(inside["have"]) <= {ada.fp}

    signed = olga.daemon.gate.resolve(card["id"], "approve")
    assert signed["state"] == "approved" and "Ada is in the project" in signed.get("outcome", "")
    assert refusals(exchange(ada, olga, s)) == []
    [here] = ada.daemon.spaces.list()
    assert here["name"] == "Album" and ada.holds(s) == olga.holds(s) and len(ada.holds(s)) == 1
    theirs = members.members(ada.store, s)
    assert theirs["owner"] is False
    assert {(m["name"], m["state"]) for m in theirs["members"]} == {("Olga", "active"), ("Ada", "active")}
    assert members.offers(ada.store, ada.fp)[0]["state"] == "active"
    before = olga.store.query("SELECT COUNT(*) AS n FROM people_log")[0]["n"]
    olga.daemon.gate.resolve(card["id"], "approve")  # the same signature again says nothing
    assert olga.store.query("SELECT COUNT(*) AS n FROM people_log")[0]["n"] == before


def test_what_a_newcomer_writes_at_once_reaches_everyone(people: People) -> None:
    """She writes the moment the project appears, before anything of it has come to her."""
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    for n in range(5):
        olga.note(s, f"n{n}", "x")
    join(olga, bo, s)
    say_yes(olga, ada, s)
    exchange(ada, olga, s)
    sign(olga)
    first = olga.says(s, ada, room=5000)
    assert first is not None and isinstance(ada.hears(first.sealed), Received)
    ada.note(s, "Hello", "from Ada")
    assert refusals(settle(s, olga, ada, bo)) == []
    assert olga.holds(s) == ada.holds(s) == bo.holds(s) and len(bo.holds(s)) == 6


def test_a_new_yes_takes_the_place_of_the_card_that_waited(people: People) -> None:
    """Removed while they waited, then invited again as a viewer: the old card, which says contributor,
    must not be what lets them in."""
    owner, guest = people("Olga", "Bo")
    s = share(owner)
    say_yes(owner, guest, s)
    exchange(guest, owner, s)
    old = owner.cards()[0]
    members.remove_member(owner.store, owner.keys, s, guest.fp)
    say_yes(owner, guest, s, "viewer")
    exchange(guest, owner, s)
    assert [card["args"]["role"] for card in owner.cards()] == ["viewer"]
    assert owner.daemon.gate.get(old["id"])["state"] == "superseded"
    owner.daemon.gate.resolve(old["id"], "approve")  # a window that still shows it
    assert owner.state(s, guest) == "pending"
    sign(owner)
    exchange(guest, owner, s)
    assert (owner.state(s, guest), guest.state(s)) == ("active", "active")


def test_a_declined_card_admits_nobody_and_tells_them(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    for side in (ada, bo):
        say_yes(olga, side, s, "viewer")
        exchange(side, olga, s)
    cards = {c["args"]["fp"]: c for c in olga.cards()}
    assert "viewer, who sees" in cards[ada.fp]["label"]
    for text in members.ROLE_WORDS.values():
        assert not any(w in text.lower() for w in BANNED)
    assert olga.daemon.gate.resolve(cards[ada.fp]["id"], "decline")["state"] == "declined"
    members.remove_member(olga.store, olga.keys, s, bo.fp)  # taken off while the card waited
    late = olga.daemon.gate.resolve(cards[bo.fp]["id"], "approve")
    assert late["state"] == "superseded" and "nobody was let in" in late.get("outcome", "")
    for side in (ada, bo):
        exchange(side, olga, s)
        assert members.offers(side.store, side.fp)[0]["state"] == "removed"
        assert side.daemon.spaces.list() == [] and olga.state(s, side) == "removed"


# --- an invitation is used once, by whoever holds its key, while it lasts ----------------------------


def test_a_used_expired_forged_or_unknown_invitation_is_refused(
    people: People, monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada, bo, cy = people("Olga", "Ada", "Bo", "Cy")
    s = share(olga)
    first = members.invite(olga.store, olga.keys, s, "contributor", 1)
    for side in (ada, bo):  # Bo was handed Ada's copy
        members.import_offer(side.store, side.fp, first["envelope"])
        members.accept_offer(side.store, side.keys, first["invite_id"], side.name)
    assert refusals(exchange(ada, olga, s)) == []
    assert refusals(exchange(bo, olga, s)) == ["expired"]

    late = members.invite(olga.store, olga.keys, s, "viewer", 1)
    members.import_offer(cy.store, cy.fp, late["envelope"])
    members.accept_offer(cy.store, cy.keys, late["invite_id"], "Cy")
    ahead = clock.now() + timedelta(days=2)
    monkeypatch.setattr(clock, "now", lambda: ahead)
    assert refusals(exchange(cy, olga, s)) == ["expired"]
    monkeypatch.undo()

    open_one = members.invite(olga.store, olga.keys, s, "viewer", 1)["invite_id"]
    dee, eve = Keys(b"\x01" * 32), Keys(b"\x02" * 32)
    other_key = stray(eve, s, open_one)
    other_key["body"]["pub"] = dee.public_b64
    for signer, where, yes, error in (
        (eve, s, stray(eve, s, open_one, claims=dee), "bad_signature"),  # Dee's name and key, Eve's hand
        (dee, s, stray(eve, s, open_one, claims=dee), "bad_signature"),
        (eve, s, other_key, "bad_signature"),
        (dee, s, stray(eve, s, open_one), "bad_signature"),  # Eve's yes in Dee's parcel
        (dee, s, stray(dee, s, "inv_000000000000"), "unknown_member"),
        (dee, "shr_ffffffffffffffff", stray(dee, "shr_ffffffffffffffff", open_one), "wrong_project"),
        (dee, s, stray(dee, s, open_one, name="Dee\nis in"), "bad_signature"),
    ):
        got = bring(signer, olga, where, yes)
        assert isinstance(got, dict) and got["error"] == error, (error, got)
    assert [c["args"]["fp"] for c in olga.cards()] == [ada.fp]  # one card, Ada's
    assert isinstance(bring(dee, olga, s, stray(dee, s, open_one)), Received)
    assert len(olga.cards()) == 2


def test_an_invitation_is_kept_only_when_whole_and_in_time(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    made = members.invite(olga.store, olga.keys, s, "viewer", 1)["envelope"]
    bent: Any = copy.deepcopy(made)
    bent["body"]["role"] = "contributor"
    for side, env, error in ((ada, bent, "bad_signature"), (olga, made, "not_allowed")):
        got = members.import_offer(side.store, side.fp, env)
        assert "error" in got and got["error"] == error
    assert members.import_offer(ada.store, ada.fp, made) == members.import_offer(ada.store, ada.fp, made)
    for args, words in (
        ((olga.keys, s, "viewer", 8), "1 to 7 days"),
        ((olga.keys, s, "owner", 1), "viewer or contributor"),
        ((ada.keys, s, "viewer", 1), "Only the project's owner"),
    ):
        with pytest.raises(ApiError, match=words):
            members.invite(olga.store, *args)
    with pytest.raises(ApiError, match="Core is yours alone"):
        members.share(olga.store, olga.keys, "", "Olga")


def test_a_key_too_like_a_members_is_not_let_in(people: People) -> None:
    """Records are keyed by a fingerprint's first characters, so two people here never share them."""
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    olga.store.run(
        "INSERT INTO people_members (share_id, fp, name, pub, role, state, added) "
        "VALUES (?, ?, 'Zed', 'x', 'viewer', 'removed', '2026-12-21T00:00:00Z')",
        (s, ada.fp[:8] + "0" * 56),
    )
    say_yes(olga, ada, s)
    assert refusals(exchange(ada, olga, s)) == ["not_allowed"] and olga.cards() == []


# --- who may say what --------------------------------------------------------------------------------


def test_only_the_owner_speaks_for_the_roster_and_a_viewer_adds_nothing(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s, "viewer")
    exchange(ada, olga, s)
    note = {"kind": "note", "key": "k", "clock": 1, "by": "person", "body": {"title": "k", "text": "t"}}
    by_ada = [
        says(ada, s, "remove", {"fp": bo.fp, "upto": 0, "why": "removed"}),
        says(ada, s, "report", {"version": 9, "title": "Mine now", "blocks": []}),
        says(ada, s, "project", {"name": "Ada's", "kinds": [], "closed": True}),
        says(ada, s, "welcome", {"project_name": "A", "members": [], "admitted": ada.fp, "invite_id": "i"}),
    ]
    by_bo = says(bo, s, "record", note)
    assert refusals(exchange(ada, olga, s)) == ["not_allowed"] * 4
    assert refusals(exchange(bo, olga, s))[0] == "not_allowed"
    settle(s, olga, ada, bo)
    # the owner's verdict went with each to every copy, which keeps its place and not its words
    for side, envs in ((olga, [*by_ada, by_bo]), (bo, by_ada), (ada, [by_bo])):
        assert [logged(side, e) for e in envs] == ["refused"] * len(envs), side.name
        assert side.records(s, "note") == []
    assert not olga.store.query("SELECT 1 FROM people_log WHERE envelope LIKE '%Mine now%'")
    assert olga.state(s, bo) == bo.state(s) == "active"
    assert bo.daemon.spaces.get(bo.space(s))["name"] == "Summer party"
    # and nothing waits behind the refused
    ada.note(s, "After", "still heard")
    settle(s, olga, ada, bo)
    assert olga.holds(s) == ada.holds(s) == bo.holds(s) and len(olga.holds(s)) == 1


def test_a_member_is_heard_only_through_the_owner(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s)
    exchange(ada, olga, s)
    ada.note(s, "Psst", "for Bo alone")
    olga_would = ada.says(s, olga)
    assert olga_would is not None
    env = opened(olga, olga_would.sealed)["envelopes"]
    parts: dict[str, Any] = {"have": {}, "want": [], "envelopes": env, "refused": [], "pieces": []}
    straight = parcel.seal(ada.keys, bo.fp, bo.keys.public_b64, s, **parts, extra={})
    got = bo.hears(straight)
    assert isinstance(got, dict) and got["error"] == "not_allowed"
    assert bo.records(s) == []


def test_an_envelope_for_another_project_is_refused(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s, other = share(olga), share(olga, "Secret plans")
    join(olga, ada, s)
    note = {"kind": "note", "key": "k", "clock": 1, "by": "person", "body": {"title": "k", "text": "t"}}
    elsewhere = envelope.make(ada.keys, type="record", share_id=other, seq=1, body=note)
    anywhere = envelope.make(ada.keys, type="record", share_id=s, seq=1, body={**note, "space_id": "x"})
    parts: dict[str, Any] = {"have": {}, "want": [], "refused": [], "pieces": [], "extra": {}}
    whole = parcel.seal(ada.keys, olga.fp, olga.keys.public_b64, s, envelopes=[elsewhere, anywhere], **parts)
    got = olga.hears(whole)
    assert isinstance(got, Received) and [r["error"] for r in got.refused] == ["wrong_project", "not_allowed"]
    assert olga.records(s) == [] and olga.records(other) == []
    # nor does she read the other project by naming it
    got = olga.hears(parcel.seal(ada.keys, olga.fp, olga.keys.public_b64, other, envelopes=[], **parts))
    assert isinstance(got, dict) and got["error"] == "unknown_member"


def test_a_gap_that_never_closes_fills_nothing(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    note = {"kind": "note", "key": "k", "clock": 1, "by": "person", "body": {"title": "k", "text": "t"}}
    flood = [
        envelope.make(ada.keys, type="record", share_id=s, seq=n, body=note) for n in range(5, HELD_MAX + 105)
    ]
    parts: dict[str, Any] = {"have": {}, "want": [], "refused": [], "pieces": [], "extra": {}}
    got = olga.hears(parcel.seal(ada.keys, olga.fp, olga.keys.public_b64, s, envelopes=flood, **parts))
    assert isinstance(got, Received) and got.held == HELD_MAX and got.placed == 0


# --- removal, leaving, coming back -------------------------------------------------------------------


def test_removal_stops_at_once_counts_what_they_hold_and_tells_everyone(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    for n in range(2):
        olga.note(s, f"n{n}", "x")
    olga.file(s, "a.txt", b"abc")
    join(olga, ada, s)
    join(olga, bo, s)
    ada.note(s, "Hers", "written while she was in")
    settle(s, olga, ada, bo)
    olga.note(s, "Third", "never reaches her")
    answer = members.remove_member(olga.store, olga.keys, s, ada.fp)
    assert answer == {"fp": ada.fp, "holds": {"records": 2, "files": 1, "reports": 0}}
    assert members.remove_member(olga.store, olga.keys, s, ada.fp) == answer  # again: the same answer
    ada.note(s, "Late", "written before she heard")
    exchange(ada, olga, s)
    assert ada.state(s) == "removed" and olga.state(s, ada) == "removed"
    assert "never reaches her" not in json.dumps(ada.holds(s)) and len(ada.records(s)) == 4
    exchange(bo, olga, s)
    assert bo.state(s, ada) == "removed"
    for side in (olga, bo):  # hers stays, marked; what she wrote after does not come
        hers = [
            r
            for r in side.daemon.records.latest(side.space(s))
            if r["by"] == "member" and r["origin"]["ref"] == ada.fp
        ]
        assert [(r["body"]["title"], r.get("removed")) for r in hers] == [("Hers", True)]
    with pytest.raises(ApiError, match="not add to it"):
        streams.ask(ada.daemon, s, "Still here?")
    # asked again, all she is told is that she is out
    again = olga.says(s, ada)
    assert again is not None
    inside = opened(ada, again.sealed)
    assert inside["envelopes"] == [] and set(inside["have"]) <= {ada.fp}


def test_someone_who_left_comes_back_with_what_both_sides_did_meanwhile(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    olga.note(s, "Shared", "all of us")
    join(olga, ada, s)
    join(olga, bo, s)
    ada.note(s, "Hers", "first")
    settle(s, olga, ada, bo)
    members.leave(ada.store, ada.keys, s)
    exchange(ada, olga, s)
    exchange(bo, olga, s)
    assert olga.state(s, ada) == bo.state(s, ada) == ada.state(s) == "left"
    ada.note(s, "Hers", "second, written while out")
    ada.daemon.records.remove(ada.found(s, "note", "title", "Shared")["id"])
    olga.note(s, "Meanwhile", "while she was out")
    assert refusals(exchange(ada, olga, s)) == [] and len(olga.records(s)) == 3
    assert ada.sent()[-1]["body"]["body"]["text"] == "first"  # type: ignore[index]
    join(olga, ada, s)
    settle(s, olga, ada, bo)
    assert olga.holds(s) == ada.holds(s) == bo.holds(s)
    assert {r["body"]["title"]: r["body"]["text"] for r in bo.records(s)} == {
        "Hers": "second, written while out",
        "Meanwhile": "while she was out",
    }
    assert len(ada.daemon.spaces.list()) == 1  # over the copy she kept
    with pytest.raises(ApiError, match="cannot leave"):
        members.leave(olga.store, olga.keys, s)


def test_a_new_invitation_may_change_a_role(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s, "viewer")
    ada.note(s, "Mine", "kept here until I may add")
    exchange(ada, olga, s)
    assert olga.records(s) == []
    members.remove_member(olga.store, olga.keys, s, ada.fp)
    exchange(ada, olga, s)
    join(olga, ada, s, "contributor")
    exchange(ada, olga, s)
    assert [r["body"]["title"] for r in olga.records(s)] == ["Mine"]


def test_withdrawn_declined_and_closed(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    space = olga.space(s)
    withdrawn = members.invite(olga.store, olga.keys, s, "viewer", 1)
    assert [i["invite_id"] for i in members.invites(olga.store)] == [withdrawn["invite_id"]]
    members.revoke_invite(olga.store, olga.keys, withdrawn["invite_id"])
    assert members.invites(olga.store) == []
    members.import_offer(bo.store, bo.fp, withdrawn["envelope"])
    members.accept_offer(bo.store, bo.keys, withdrawn["invite_id"], "Bo")
    assert refusals(exchange(bo, olga, s)) == ["expired"]
    members.decline_offer(bo.store, bo.fp, withdrawn["invite_id"])
    assert members.offers(bo.store, bo.fp) == [] and bo.bundle() == b""

    join(olga, ada, s)
    olga.daemon.spaces.set_phase(space, "delivered")
    olga.daemon.spaces.set_phase(space, "closed")
    ada.note(s, "Late", "she does not know yet")
    assert refusals(exchange(ada, olga, s)) == ["closed"]
    row = roster.project(ada.store, s)
    assert row is not None and row["closed"] == 1  # now she does
    ada.note(s, "Later", "stays in her copy")
    sent = len(ada.sent())
    exchange(ada, olga, s)
    assert len(ada.sent()) == sent and olga.records(s) == []
    with pytest.raises(ApiError, match="closed"):
        members.invite(olga.store, olga.keys, s, "viewer", 1)
    members.leave(ada.store, ada.keys, s)  # who leaves is still heard
    exchange(ada, olga, s)
    assert olga.state(s, ada) == "left"


# --- a computer that stops, or is put back from a backup ---------------------------------------------


def test_a_computer_put_back_from_a_backup_catches_up_and_is_believed(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    ada.note(s, "One", "before the backup")
    exchange(ada, olga, s)
    ada.close()
    kept = ada.root.parent / "backup"
    shutil.copytree(ada.root, kept)
    ada.open()
    ada.note(s, "Two", "after the backup")
    exchange(ada, olga, s)
    ada.close()
    shutil.rmtree(ada.root)
    shutil.copytree(kept, ada.root)
    ada.open()
    ada.note(s, "Three", "numbered like the one it forgot")
    exchange(ada, olga, s)
    exchange(ada, olga, s)
    assert olga.holds(s) == ada.holds(s) and len(ada.holds(s)) == 3
    two = ada.found(s, "note", "title", "Two")
    assert two["by"] == "person"  # her own words, back as her own


@pytest.mark.parametrize("asks_again", [False, True])
def test_an_owner_put_back_from_a_backup_never_lets_back_in_whom_they_removed_since(
    people: People, asks_again: bool
) -> None:
    olga, ada, bo, cy = people("Olga", "Ada", "Bo", "Cy")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s)
    olga.close()
    kept = olga.root.parent / "backup"
    shutil.copytree(olga.root, kept)
    olga.open()
    join(olga, cy, s)  # this welcome names Bo as in, and the backup does not have it
    settle(s, olga, ada, bo, cy)
    olga.close()
    shutil.rmtree(olga.root)
    shutil.copytree(kept, olga.root)
    olga.open()
    members.remove_member(olga.store, olga.keys, s, bo.fp)
    if asks_again:
        say_yes(olga, bo, s)
        exchange(bo, olga, s)
    assert olga.state(s, cy) is None
    exchange(ada, olga, s)  # Ada brings Olga her own forgotten words
    assert olga.state(s, cy) == "active"  # someone she let in and lost
    assert olga.state(s, bo) == ("pending" if asks_again else "removed")
    olga.note(s, "Private", "not for Bo")
    settle(s, olga, ada, bo, cy)
    assert not bo.store.query("SELECT 1 FROM records WHERE body LIKE '%not for Bo%'")
    assert ada.found(s, "note", "title", "Private") and cy.found(s, "note", "title", "Private")
    if asks_again:
        sign(olga)
        settle(s, olga, ada, bo, cy)
        assert bo.found(s, "note", "title", "Private")
    else:
        assert bo.state(s) == ada.state(s, bo) == "removed"  # said again, over the older word


# An owner put back from a backup hears from the others what they said since, a removal too.


def removed_and_forgotten(olga: Side, ada: Side, bo: Side, s: str) -> None:
    """Bo is in, Olga removes him, Ada hears of it, and Olga is put back from a backup made before."""
    join(olga, ada, s)
    join(olga, bo, s)
    olga.back_up()
    members.remove_member(olga.store, olga.keys, s, bo.fp)
    exchange(ada, olga, s)
    olga.put_back()
    assert olga.state(s, bo) == "active" == bo.state(s)


def test_a_removal_the_owner_forgot_reaches_the_one_removed(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    removed_and_forgotten(olga, ada, bo, s)
    exchange(ada, olga, s)  # Ada brings it back
    exchange(bo, olga, s)
    assert olga.state(s, bo) == bo.state(s) == ada.state(s, bo) == "removed"


def test_someone_let_in_again_before_the_forgotten_removal_came_back_is_out_on_every_copy(
    people: People,
) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    removed_and_forgotten(olga, ada, bo, s)
    say_yes(olga, bo, s)
    exchange(bo, olga, s)
    assert olga.state(s, bo) == bo.state(s) == "active"
    for _ in range(2):
        settle(s, olga, ada, bo)
    assert olga.state(s, bo) == bo.state(s) == ada.state(s, bo) == "removed"
    join(olga, bo, s)  # and a new invitation lets him in
    settle(s, olga, ada, bo)
    assert olga.state(s, bo) == ada.state(s, bo) == "active"


def test_a_forgotten_removal_does_not_undo_a_newer_yes(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    removed_and_forgotten(olga, ada, bo, s)
    members.remove_member(olga.store, olga.keys, s, bo.fp)
    say_yes(olga, bo, s)
    exchange(bo, olga, s)
    exchange(ada, olga, s)
    exchange(ada, olga, s)  # the two copies trade what they have under one number
    assert olga.state(s, bo) == "pending" and len(olga.cards()) == 1
    sign(olga)
    settle(s, olga, ada, bo)
    assert olga.state(s, bo) == bo.state(s) == ada.state(s, bo) == "active"


def test_a_removal_read_before_the_welcome_that_names_someone_still_holds(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    olga.back_up()
    join(olga, bo, s)
    for n in range(3):
        olga.note(s, f"n{n}", "x")
    exchange(ada, olga, s)
    members.remove_member(olga.store, olga.keys, s, bo.fp)
    exchange(ada, olga, s)
    olga.put_back()
    olga.note(s, "since", "under the number of the welcome")  # so Ada sends what is past it first
    for _ in range(2):
        settle(s, olga, ada)
    assert olga.state(s, bo) == ada.state(s, bo) == "removed"


def test_a_forgotten_removal_of_someone_whose_yes_the_owner_forgot_to_answer_holds(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    say_yes(olga, bo, s)
    exchange(bo, olga, s)
    olga.back_up()  # Bo's yes waits for the card
    sign(olga)
    for n in range(3):
        olga.note(s, f"n{n}", "x")
    exchange(ada, olga, s)
    members.remove_member(olga.store, olga.keys, s, bo.fp)
    exchange(ada, olga, s)
    olga.put_back()
    olga.note(s, "since", "under the number of the welcome")  # so the removal comes before it
    for _ in range(2):
        settle(s, olga, ada)
    assert olga.state(s, bo) == ada.state(s, bo) == "removed"


def test_an_owners_word_that_comes_back_without_its_words_breaks_nothing(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    olga.back_up()
    join(olga, bo, s)
    members.remove_member(olga.store, olga.keys, s, bo.fp)
    exchange(ada, olga, s)
    olga.put_back()
    ada.store.run(
        "UPDATE people_log SET envelope = json_remove(envelope, '$.body', '$.salt') "
        "WHERE type IN ('welcome', 'remove') AND seq > ?",
        (log.head(olga.store, s, olga.fp).top,),
    )
    settle(s, olga, ada)
    assert olga.holds(s) == ada.holds(s) and olga.state(s, bo) is None


def test_someone_whose_leave_a_backup_cost_them_is_told_that_they_left(people: People) -> None:
    olga, bo = people("Olga", "Bo")
    s = share(olga)
    join(olga, bo, s)
    bo.back_up()
    members.leave(bo.store, bo.keys, s)
    exchange(bo, olga, s)
    bo.put_back()
    assert bo.state(s) == "active"
    exchange(bo, olga, s)
    assert olga.state(s, bo) == bo.state(s) == "left"


def test_a_disk_that_fails_midway_costs_nothing(people: People, monkeypatch: pytest.MonkeyPatch) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    for n in range(3):
        ada.note(s, f"n{n}", "x")
    going = ada.says(s, olga)
    assert going is not None
    real, count = apply.HANDLERS["record"], 0

    def full(at: apply.Copy, env: Envelope) -> apply.Kept:
        nonlocal count
        count += 1
        if count == 2:
            raise sqlite3.OperationalError("disk is full")
        return real(at, env)

    monkeypatch.setitem(apply.HANDLERS, "record", full)
    with pytest.raises(sqlite3.OperationalError):
        olga.hears(going.sealed)
    assert olga.records(s) == [] and log.head(olga.store, s, ada.fp).top == 0  # no place without its effect
    monkeypatch.undo()
    exchange(ada, olga, s)
    assert len(olga.records(s)) == 3 and olga.holds(s) == ada.holds(s)


def test_one_broken_envelope_costs_no_other(people: People, monkeypatch: pytest.MonkeyPatch) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s)
    for n in range(4):
        ada.note(s, f"n{n}", "x")
    real = apply.HANDLERS["record"]

    def fragile(at: apply.Copy, env: Envelope) -> apply.Kept:
        kept = real(at, env)
        if env["body"]["key"] == "n1":
            raise KeyError("a bug this one touches, after it wrote")
        return kept

    monkeypatch.setitem(apply.HANDLERS, "record", fragile)
    assert refusals(exchange(ada, olga, s)) == ["not_allowed"]
    monkeypatch.undo()
    assert sorted(r["body"]["title"] for r in olga.records(s)) == ["n0", "n2", "n3"]
    exchange(bo, olga, s)
    assert olga.holds(s) == bo.holds(s)  # and Bo's copy follows the owner's verdict on it


def test_a_bundle_and_a_direct_word_never_strand_each_other(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    olga.note(s, "One", "in a bundle on its way")
    slow = olga.bundle()
    olga.note(s, "Two", "straight")
    exchange(olga, ada, s)
    assert len(ada.records(s)) == 2 and sync.standing(olga.store, s, ada.fp)[0] == "up_to_date"
    [late] = ada.reads(slow)
    assert isinstance(late, Received) and late.skipped >= 1 and late.placed == 0 and late.refused == []
    assert hand(olga, ada) == []


# --- erasing, and what a model is offered ------------------------------------------------------------


def test_erase_ends_every_membership_on_both_sides(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    olga.note(s, "Plan", "x")
    olga.file(s, "a.txt", b"abc")
    join(olga, ada, s)
    members.invite(olga.store, olga.keys, s, "viewer", 1)  # an open invitation goes too
    ada.note(s, "Hers", "y")
    exchange(ada, olga, s)
    dump = export_bundle(olga.store.db)
    assert {"people_projects", "people_members"} <= set(dump["data"])
    assert all("reach" not in row for row in dump["data"]["people_members"])
    for side in (olga, ada):
        side.daemon.spaces.erase(side.space(s))
        for table in (*PEOPLE_TABLES, "people_projects"):
            held = side.store.query(f"SELECT COUNT(*) AS n FROM {table} WHERE share_id = ?", (s,))
            assert held[0]["n"] == 0, (side.name, table)
    with pytest.raises(ApiError, match="no such shared project"):
        members.invite(olga.store, olga.keys, s, "viewer", 1)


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


def test_someone_who_cannot_be_reached_is_tried_less_and_less(
    people: People, monkeypatch: pytest.MonkeyPatch
) -> None:
    [olga] = people("Olga")
    s = share(olga)
    now = clock.now()
    monkeypatch.setattr(clock, "now", lambda: now)
    waits = []
    for _ in range(9):
        links.failed(olga.store, s, "ab" * 32, "timed out", refused=False)
        later = clock.parse_iso(links.link(olga.store, s, "ab" * 32).next_at or "")
        assert later is not None
        waits.append(round((later - now).total_seconds() / 60))
    assert waits == [1, 2, 4, 8, 16, 32, 60, 60, 60]
    links.heard(olga.store, s, "ab" * 32)
    assert links.link(olga.store, s, "ab" * 32).next_at is None


# --- the same parcel by two ways at once --------------------------------------------------------------


def twice_at_once(at: Side, sealed: bytes, monkeypatch: pytest.MonkeyPatch, where: Any, name: str) -> Any:
    """``sealed`` through ``at``'s door as a bundle file and straight, in the same moment: both have come to
    ``where.name`` before either goes on, unless one keeps the other out until it is done."""
    both, real = threading.Barrier(2), getattr(where, name)

    def met(*args: Any, **kw: Any) -> Any:
        got = real(*args, **kw)
        with contextlib.suppress(threading.BrokenBarrierError):
            both.wait(timeout=0.5)
        return got

    with monkeypatch.context() as patched, ThreadPoolExecutor(2) as pool:
        patched.setattr(where, name, met)
        return [f.result() for f in [pool.submit(at.hears, sealed) for _ in range(2)]]


def test_a_welcome_heard_twice_at_once_makes_one_project(
    people: People, monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    say_yes(olga, ada, s)
    exchange(ada, olga, s)
    sign(olga)
    welcome = olga.says(s, ada)
    assert welcome is not None
    got = twice_at_once(ada, welcome.sealed, monkeypatch, links, "heard")
    assert all(isinstance(g, Received) and not g.refused for g in got), got
    assert len(roster.projects(ada.store)) == 1 and ada.state(s) == "active"
    assert [x["name"] for x in ada.daemon.spaces.list()].count("Summer party") == 1


def test_a_yes_heard_twice_at_once_asks_the_owner_once(
    people: People, monkeypatch: pytest.MonkeyPatch
) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    say_yes(olga, ada, s)
    yes = ada.says(s, olga)
    assert yes is not None
    got = twice_at_once(olga, yes.sealed, monkeypatch, members, "_issued")
    assert all(isinstance(g, Received) for g in got), got  # neither is told that the invitation is used
    assert len(olga.cards()) == 1 and olga.state(s, ada) == "pending"
