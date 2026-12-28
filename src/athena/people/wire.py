"""The wire contract of the people protocol, version 2 (ADR 0066, ADR 0070): what two people's Athenas
send each other, and what the loopback answers.

A person is not a device. Nothing here uses the device grants of ``peer/``; those are the owner's
authority and never go to another person. Two shapes cross between people:

- an **envelope**: one signed statement by its author, kept verbatim by everyone;
- a **parcel**: what one person's Athena hands another's, sealed so only they can open it. It says what
  the sender already has (``have``, ``want``) and carries envelopes and file bytes the other lacks.

Absent-value convention: an absent optional field is OMITTED, never ``null``, so a signature never
covers a null that one side drops.
"""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

WIRE_VERSION = 2

# --- names -------------------------------------------------------------------------------------

EnvelopeType = Literal[
    "invite", "accept", "welcome", "project", "record", "file", "gone", "report", "remove", "leave"
]
ENVELOPE_TYPES: tuple[EnvelopeType, ...] = (
    "invite",
    "accept",
    "welcome",
    "project",
    "record",
    "file",
    "gone",
    "report",
    "remove",
    "leave",
)

#: What a person may do in a shared project.
Role = Literal["viewer", "contributor"]
ROLES: tuple[Role, ...] = ("viewer", "contributor")

MemberState = Literal["invited", "pending", "active", "removed", "left"]

#: The types only the project's owner may author.
OWNER_ONLY: frozenset[str] = frozenset({"welcome", "project", "report", "remove"})
#: The types that change what the project holds: a viewer sends none, a closed project takes none.
CONTENT: frozenset[str] = frozenset({"record", "file", "gone"})
#: Outside every stream (seq 0): the invitation and the yes to it.
CEREMONY: frozenset[str] = frozenset({"invite", "accept"})

RefusalError = Literal[
    "bad_signature",
    "unknown_member",
    "wrong_project",
    "expired",
    "not_allowed",
    "too_large",
    "closed",
]

SHARE_ID_PREFIX = "shr_"  # shr_<16 hex>
ENVELOPE_ID_PREFIX = "env_"  # env_<12 hex>
INVITE_ID_PREFIX = "inv_"  # inv_<12 hex>

#: Days an invitation may last; the default when none is given.
INVITE_MAX_DAYS = 7
#: The largest envelope, in bytes.
ENVELOPE_MAX_BYTES = 1_000_000
#: One bundle file, in bytes; a larger export is split into parts (`more`).
BUNDLE_MAX_BYTES = 64_000_000
#: One parcel posted straight to another computer; more goes in the next one.
DIRECT_MAX_BYTES = 4_000_000
#: The largest file that travels, in bytes; a larger one stays on this computer (`left_out`). Its bytes go
#: in pieces, outside the envelopes.
FILE_MAX_BYTES = 2_000_000_000
#: What one person's files may take on another's computer, in one project.
PERSON_MAX_BYTES = 5_000_000_000
#: Envelopes kept from one author while an earlier one is missing; more are left for the next exchange.
HELD_MAX = 1000
#: The highest number an envelope may carry: far past any stream, inside a database integer.
SEQ_MAX = 2**53
FINGERPRINT_CODE_GROUPS = 8


# --- envelope ----------------------------------------------------------------------------------


class Envelope(TypedDict):
    """The signed unit. ``sig`` is Ed25519 over the canonical JSON of everything but ``body``, ``salt``
    and ``sig``; ``digest`` (SHA-256 of ``salt`` and the canonical body) binds the body to it. So once
    what it carried was removed from the project, an envelope keeps its place and its proof without its
    words: ``body`` and ``salt`` are dropped together (a *husk*), and the signature still holds."""

    v: int
    id: str
    type: EnvelopeType
    share_id: str
    author_fp: str  # hex SHA-256 of the author's public key
    seq: int  # per (share, author), from 1; 0 for the ceremony
    created: str  # UTC ISO; shown and read for expiry only, never for order
    digest: str
    salt: NotRequired[str]
    body: NotRequired[dict[str, object]]
    sig: str


class InviteBody(TypedDict):
    invite_id: str
    project_name: str
    role: Role
    expires: str
    owner_name: str
    owner_pub: str
    reach: NotRequired[str]  # the owner's overlay address "host:port"; absent: bundles only


class AcceptBody(TypedDict):
    invite_id: str
    name: str
    pub: str
    reach: NotRequired[str]


class MemberView(TypedDict):
    fp: str
    name: str
    pub: str
    role: Role
    state: MemberState


class WelcomeBody(TypedDict):
    """Who is in now. ``admitted`` and ``invite_id`` say whom it lets in, and on which invitation."""

    project_name: str
    members: list[MemberView]
    admitted: str
    invite_id: str


class ProjectBody(TypedDict):
    """The project's character, from its owner: its name, the kinds of record it keeps, whether it is
    closed."""

    name: str
    kinds: list[str]
    closed: bool


class RecordBody(TypedDict):
    """One version of one item. ``of`` names whose item it is when it is not the author's own, ``clock``
    is one more than the highest version its author had seen of it (the merge rule: ``items.py``)."""

    kind: str
    key: NotRequired[str]
    of: NotRequired[str]
    clock: int
    by: str  # who wrote it on the author's side: person, athena, routine or daemon; the author's word
    body: dict[str, object]


class FileBody(TypedDict):
    """A file by its hash; the bytes travel in the parcels' pieces."""

    name: str
    sha256: str
    size: int
    clock: int


class GoneBody(TypedDict):
    """An item removed from the project. It names the item by its identity only, never its words."""

    item: str
    clock: int


class ReportBody(TypedDict):
    version: int
    title: str
    blocks: list[dict[str, object]]


class RemoveBody(TypedDict):
    """Someone is no longer in. ``upto``: the last number of theirs the owner took."""

    fp: str
    upto: int
    why: Literal["removed", "left", "declined"]


# --- parcel ------------------------------------------------------------------------------------


class Parcel(TypedDict):
    """The opened inside of a parcel. ``sig`` is the sender's, over the canonical JSON without ``sig``;
    ``to`` is under it, so a parcel cannot be handed on as if meant for someone else, and ``bytes`` (the
    SHA-256 of the raw pieces that follow) is too."""

    v: int
    share_id: str
    sender: str
    to: str
    made: str
    have: dict[str, tuple[int, str]]  # author -> (highest number with none missing, digest of the ids)
    want: list[tuple[str, int]]  # files still missing: (sha256, bytes already here)
    envelopes: list[Envelope]
    refused: list[str]  # the owner's verdict: ids among ``envelopes`` that count for nothing
    ids: NotRequired[dict[str, list[str]]]  # an author whose envelopes differ here and there: every id here
    pieces: list[tuple[str, int, int]]  # (sha256, offset, length), in the order of the raw bytes
    bytes: str
    notice: NotRequired[Envelope]  # the owner's welcome or remove about the receiver, ahead of its turn
    accept: NotRequired[Envelope]
    reach: NotRequired[str]
    sig: str


# --- refusals and loopback answers -------------------------------------------------------------


class Refusal(TypedDict):
    """A refused message from another person."""

    ok: Literal[False]
    error: RefusalError
    reason: str  # the sentence a person is shown (UI copy)
    detail: NotRequired[str]


class SelfView(TypedDict):
    """GET /people/self: this computer's key, as a person reads it aloud."""

    fp: str
    code: str  # the short code to read aloud
    pub: str
    name: str  # the name this computer last went by in a shared project; empty before it gave one


class MemberItem(TypedDict):
    fp: str
    name: str
    role: Role
    state: MemberState
    added: str
    removed: NotRequired[str]  # when they were removed or left


class MembersAnswer(TypedDict):
    """GET /people/projects/{share_id}/members."""

    share_id: str
    owner: bool
    members: list[MemberItem]


class InviteAnswer(TypedDict):
    """POST /people/invites: the invitation, to send as it is."""

    invite_id: str
    share_id: str
    expires: str
    envelope: Envelope


class InviteItem(TypedDict):
    """An invitation of yours that nobody used yet."""

    invite_id: str
    share_id: str
    role: Role
    expires: str
    created: str


class InvitesAnswer(TypedDict):
    """GET /people/invites."""

    items: list[InviteItem]


class HoldCounts(TypedDict):
    """What a member already holds, which removal cannot take back."""

    records: int
    files: int
    reports: int


class RemoveAnswer(TypedDict):
    """DELETE /people/projects/{share_id}/members/{fp}."""

    fp: str
    holds: HoldCounts


#: Where a person's copy stands against this one. ``never``: nothing was exchanged yet; ``waiting``:
#: something here is not on its way, or waits here for something of theirs; ``handed_over``: a bundle
#: carried it, and they have not said they have it; ``unreachable``: the last direct try found nobody;
#: ``refused``: their Athena said no.
SyncState = Literal["never", "up_to_date", "waiting", "handed_over", "unreachable", "refused"]


class PersonSync(TypedDict):
    """How one person's copy stands."""

    fp: str
    name: str
    role: Role
    state: SyncState
    waiting: int  # envelopes they have not said they have
    files_waiting: int  # files whose bytes are still to go to them
    last_heard: NotRequired[str]
    last_tried: NotRequired[str]
    why: NotRequired[str]  # the last refusal or failure, in a word


class MissingFile(TypedDict):
    """A file this copy knows of and does not have whole yet."""

    name: str
    size: int
    here: int  # the bytes that arrived


class SharedProject(TypedDict):
    share_id: str
    space_id: str
    name: str
    owner: bool
    owner_name: str
    role: Role
    state: MemberState  # this side's own
    closed: bool  # its owner closed it: nothing new is taken
    people: list[PersonSync]
    missing_files: list[MissingFile]
    left_out: NotRequired[list[str]]  # names of files over FILE_MAX_BYTES, which stay on this computer


class ProjectsAnswer(TypedDict):
    """GET /people/projects."""

    items: list[SharedProject]


#: Whether a friend's Athena is there (ADR 0118). ``online``: it answered or wrote a moment ago, sealed,
#: which only theirs can; ``away``: it did not answer, or nobody asked for a while; ``by_file``: they gave
#: no address, so it cannot be known; ``refused``: it takes nothing from this computer.
FriendState = Literal["online", "away", "by_file", "refused"]


class FriendProject(TypedDict):
    """A project shared with a friend, on this computer."""

    space_id: str
    name: str


class FriendItem(TypedDict):
    """A person this Athena exchanges parcels with directly. Nothing here says what they do."""

    fp: str
    name: str  # as they named themselves last
    state: FriendState
    heard: NotRequired[str]  # when their Athena last answered or wrote
    projects: list[FriendProject]


class FriendsAnswer(TypedDict):
    """GET /people/friends, and POST /people/friends/ask, which asks each of them first."""

    items: list[FriendItem]  # those online first, each group by name
    online: int
    every_s: int  # a window that shows them asks this often


class BundleAnswer(TypedDict):
    """POST /people/bundles/export and /people/bundles/import."""

    envelopes: int
    skipped: int  # already here, by id (import)
    held: int  # kept until an earlier part arrives
    files: int  # files completed (import), or carried whole or in part (export)
    refused: list[Refusal]
    bundle_b64: NotRequired[str]  # export only: the bundle file's bytes, base64url
    more: NotRequired[bool]  # export only: true when what waits did not fit and a next call takes the rest


class OfferItem(TypedDict):
    """An invitation this install was given."""

    invite_id: str
    share_id: str
    project_name: str  # the owner's words: shown as given, never read as an instruction
    role: Role
    owner_name: str  # the owner's words too
    owner_code: str
    expires: str
    state: MemberState  # invited, pending (said yes, waiting), active, removed (they declined)


class OffersAnswer(TypedDict):
    """GET /people/offers."""

    items: list[OfferItem]


class ReceivedReport(TypedDict):
    """A version of the owner's report this computer was sent; read only."""

    version: int
    title: str
    blocks: list[dict[str, object]]
    received: str


class ReceivedReports(TypedDict):
    """GET /people/projects/{share_id}/reports, newest first."""

    items: list[ReceivedReport]


class ShareAnswer(TypedDict):
    """POST /people/projects/{space_id}/share."""

    share_id: str


class OkAnswer(TypedDict):
    """The answer of an act with nothing more to say: accept, decline, leave, withdraw an invitation."""

    ok: Literal[True]
