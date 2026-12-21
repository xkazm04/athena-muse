"""The wire contract of the people protocol (ADR 0066): what two people's Athenas send each other.

A person is not a device. Nothing here uses the device grants of ``peer/`` (``chat``, ``approve``,
``memory``, ``apps``); those are the owner's authority and never go to another person. What crosses
is a signed envelope. Every name below is the one on the wire; the packages build against it.

Absent-value convention: an absent optional field is OMITTED from an envelope body, never ``null``,
so a signature never covers a null that one side drops. ``Member.removed`` is the one column that is
NULL while the member is in.
"""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

WIRE_VERSION = 1

# --- names -------------------------------------------------------------------------------------

EnvelopeType = Literal[
    "invite", "accept", "welcome", "record", "file", "report", "request_note", "remove", "leave"
]
ENVELOPE_TYPES: tuple[EnvelopeType, ...] = (
    "invite",
    "accept",
    "welcome",
    "record",
    "file",
    "report",
    "request_note",
    "remove",
    "leave",
)

Role = Literal["viewer", "contributor"]
ROLES: tuple[Role, ...] = ("viewer", "contributor")

MemberState = Literal["invited", "pending", "active", "removed", "left"]

# Which envelope types each side may author. The inbound door checks the verified author against these.
OWNER_ONLY: frozenset[str] = frozenset({"invite", "welcome", "report", "remove"})
MEMBER_WRITES: frozenset[str] = frozenset({"record", "file", "request_note", "leave"})  # contributor
ANYONE_WITH_INVITE: frozenset[str] = frozenset({"accept"})  # the one type a not-yet-member may send

RefusalError = Literal[
    "bad_signature",
    "unknown_member",
    "wrong_project",
    "replayed",
    "expired",
    "not_allowed",
    "too_large",
    "closed",
]

# Share and envelope ids: ``shr_`` / ``env_`` + hex, minted by ``athena.clock.mint``.
SHARE_ID_PREFIX = "shr_"  # shr_<16 hex>
ENVELOPE_ID_PREFIX = "env_"  # env_<12 hex>
INVITE_ID_PREFIX = "inv_"  # inv_<12 hex>

INVITE_MAX_DAYS = 7
ENVELOPE_MAX_BYTES = 1_000_000
BUNDLE_MAX_BYTES = 64_000_000
# A file travels whole in one envelope in v1: its raw size is capped so base64 (4/3) plus the envelope
# stays under ENVELOPE_MAX_BYTES. A larger file is refused `too_large`; chunking is a later version.
FILE_MAX_BYTES = 700_000
# The short code read aloud: the leading 80 bits of the fingerprint's digest, base32, 8 groups of two
# characters, dash-separated.
FINGERPRINT_CODE_GROUPS = 8


# --- envelope ----------------------------------------------------------------------------------


class Envelope(TypedDict):
    """The signed unit. ``sig`` is Ed25519 over the canonical JSON of the envelope without ``sig``
    (sorted keys, separators ``(",", ":")``, UTF-8), base64url without padding."""

    v: int  # WIRE_VERSION
    id: str  # env_<12 hex>
    type: EnvelopeType
    share_id: str
    author_fp: str  # hex SHA-256 of the author's public key
    seq: int  # per (share_id, author_fp), starts at 1, gapless in the author's outbox
    created: str  # UTC ISO, the daemon's form; only expiry reads it, ordering never does
    body: dict[str, object]
    sig: str


class InviteBody(TypedDict):
    invite_id: str
    project_name: str
    role: Role
    expires: str
    owner_name: str
    owner_pub: str  # base64url public key of the owner, so the invitee can verify the owner's later envelopes
    reach: NotRequired[
        str
    ]  # the owner's overlay address "host:port", when it has one; absent -> bundles only


class AcceptBody(TypedDict):
    invite_id: str
    name: str  # the name the invitee gives themselves
    pub: str  # base64url public key; its SHA-256 must equal the envelope's author_fp
    reach: NotRequired[str]  # the invitee's overlay address "host:port", when it has one


class WelcomeBody(TypedDict):
    share_id: str
    project_name: str
    role: Role
    members: list[MemberView]  # who is in, so each Athena can verify the others' envelopes
    history: NotRequired[
        list[Envelope]
    ]  # the allowlisted streams to date; each keeps its own author's signature


class MemberView(TypedDict):
    fp: str
    name: str
    pub: str
    role: Role
    state: MemberState


class RecordBody(TypedDict):
    kind: str  # a records.kinds kind
    key: NotRequired[str]  # the author's own key; the receiver qualifies it as "<fp8>:<key>"
    body: dict[str, object]
    origin: NotRequired[dict[str, object]]  # the author's claim, never honoured as kind "person"


class FileBody(TypedDict):
    name: str
    sha256: str
    size: int
    data_b64: str


class ReportBody(TypedDict):
    version: int
    title: str
    blocks: list[dict[str, object]]  # the report's version as the owner chose to show it, read-only


class RequestNoteBody(TypedDict):
    text: str  # becomes a ``request`` record authored by the member; never an instruction


class RemoveBody(TypedDict):
    fp: str
    reason: NotRequired[str]


# --- refusals and loopback answers -------------------------------------------------------------


class Refusal(TypedDict):
    ok: Literal[False]
    error: RefusalError
    reason: str  # the sentence a person is shown (UI copy)
    detail: NotRequired[str]


class SelfView(TypedDict):
    fp: str
    code: str  # the short code to read aloud
    pub: str
    name: str


class MemberItem(TypedDict):
    fp: str
    name: str
    role: Role
    state: MemberState
    added: str
    removed: NotRequired[str]


class MembersAnswer(TypedDict):
    share_id: str
    owner: bool
    members: list[MemberItem]


class InviteAnswer(TypedDict):
    invite_id: str
    share_id: str
    expires: str
    envelope: Envelope


class RemoveAnswer(TypedDict):
    fp: str
    holds: HoldCounts  # what the member already holds, said plainly to the owner


class HoldCounts(TypedDict):
    records: int
    files: int
    reports: int


class OutboxItem(TypedDict):
    envelope_id: str
    to_fp: str
    type: EnvelopeType
    state: Literal["waiting", "delivered", "unreachable", "refused"]


class OutboxAnswer(TypedDict):
    items: list[OutboxItem]


class BundleAnswer(TypedDict):
    envelopes: int
    skipped: int  # already seen, by id
    refused: list[Refusal]
    bundle_b64: NotRequired[str]  # on export only
