"""A project shared with other people (ADR 0066): every people route's answer, its request bodies, the
envelope, the refusal, their enums and caps are the same on both sides of the wire."""

from __future__ import annotations

import re
import typing

from athena import contracts
from athena.people import wire
from contract_kit import TS, _py_keys, _ts_interface_keys, _ts_union

ENUMS = ("EnvelopeType", "PeopleRole", "MemberState", "RefusalError", "SyncState", "FriendState")
ANSWERS = (
    "Envelope",
    "Refusal",
    "SelfView",
    "ShareAnswer",
    "InviteAnswer",
    "OkAnswer",
    "OfferItem",
    "OffersAnswer",
    "MemberItem",
    "MembersAnswer",
    "HoldCounts",
    "RemoveAnswer",
    "InviteItem",
    "InvitesAnswer",
    "PersonSync",
    "MissingFile",
    "SharedProject",
    "ProjectsAnswer",
    "ReceivedReport",
    "ReceivedReports",
    "FriendProject",
    "FriendItem",
    "FriendsAnswer",
    "BundleAnswer",
    "InboxAnswer",
)
BODIES = (
    "PeopleShareBody",
    "PeopleInviteBody",
    "OfferImportBody",
    "OfferAcceptBody",
    "BundleExportBody",
    "BundleImportBody",
    "PeopleRequestBody",
    "ParcelBody",
)
CAPS = ("INVITE_MAX_DAYS", "ENVELOPE_MAX_BYTES", "BUNDLE_MAX_BYTES", "FILE_MAX_BYTES")

#: Each people route, by method, and the type it answers with (a refusal answers the Refusal).
ANSWERED: dict[tuple[str, str], str] = {
    ("GET", "people_self"): "SelfView",
    ("POST", "people_share"): "ShareAnswer",
    ("POST", "people_invites"): "InviteAnswer",
    ("DELETE", "people_invite"): "OkAnswer",
    ("GET", "people_offers"): "OffersAnswer",
    ("POST", "people_offers_import"): "OfferItem",
    ("DELETE", "people_offer"): "OkAnswer",
    ("POST", "people_offer_accept"): "OkAnswer",
    ("GET", "people_members"): "MembersAnswer",
    ("DELETE", "people_member"): "RemoveAnswer",
    ("POST", "people_leave"): "OkAnswer",
    ("GET", "people_projects"): "ProjectsAnswer",
    ("GET", "people_invites"): "InvitesAnswer",
    ("GET", "people_reports"): "ReceivedReports",
    ("GET", "people_received"): "SentReports",
    ("GET", "people_report"): "SentReportView",
    ("POST", "people_requests"): "RecordItem",
    ("POST", "people_bundle_export"): "BundleAnswer",
    ("POST", "people_bundle_import"): "BundleAnswer",
    ("GET", "people_friends"): "FriendsAnswer",
    ("POST", "people_friends_ask"): "FriendsAnswer",
}


def test_people_enums_match() -> None:
    for name in ENUMS:
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name
    # a person's standing is the declared one, on both sides
    state = typing.get_type_hints(wire.PersonSync)["state"]
    assert set(typing.get_args(state)) == set(typing.get_args(contracts.SyncState))
    assert "state: SyncState;" in TS


def test_people_shapes_match() -> None:
    # Every key on both sides, optional on one side exactly when on the other.
    for name in (*ANSWERS, *BODIES):
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_people_caps_match() -> None:
    for cap in CAPS:
        m = re.search(rf"export const {cap} = ([\d_]+);", TS)
        assert m and int(m.group(1).replace("_", "")) == getattr(contracts, cap), cap


def test_every_people_route_has_a_typed_answer() -> None:
    people = {k for k in contracts.ROUTES if k.startswith("people_")}
    assert {route for _, route in ANSWERED} == people
    for (_, route), answer in ANSWERED.items():
        assert hasattr(contracts, answer), (route, answer)
        assert re.search(rf"export interface {answer} \{{", TS), (route, answer)
        assert f'{route}: "{contracts.ROUTES[route]}"' in TS, route


def test_the_answers_are_the_people_wire_contracts_own() -> None:
    # Defined once, in people/wire.py, and named in contracts/reach.py.
    for name in ANSWERS:
        if name != "InboxAnswer":
            assert getattr(contracts, name) is getattr(wire, name), name
    assert contracts.PeopleRole is wire.Role
