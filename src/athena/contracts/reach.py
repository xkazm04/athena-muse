"""Group `reach`: apps, her browser and the MCP server, outside agents, connected apps, and the people a
project is shared with."""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase
from athena.contracts.trust import ActionClass

# A project shared with other people (ADR 0066): the people protocol's answers and its envelope are
# defined once, in its own wire contract, and named here, so every loopback answer is in this file.
from athena.people.wire import BUNDLE_MAX_BYTES as BUNDLE_MAX_BYTES
from athena.people.wire import ENVELOPE_MAX_BYTES as ENVELOPE_MAX_BYTES
from athena.people.wire import FILE_MAX_BYTES as FILE_MAX_BYTES
from athena.people.wire import INVITE_MAX_DAYS as INVITE_MAX_DAYS
from athena.people.wire import BundleAnswer as BundleAnswer
from athena.people.wire import Envelope as Envelope
from athena.people.wire import EnvelopeType as EnvelopeType
from athena.people.wire import FriendItem as FriendItem
from athena.people.wire import FriendProject as FriendProject
from athena.people.wire import FriendsAnswer as FriendsAnswer
from athena.people.wire import FriendState as FriendState
from athena.people.wire import HoldCounts as HoldCounts
from athena.people.wire import InviteAnswer as InviteAnswer
from athena.people.wire import InviteItem as InviteItem
from athena.people.wire import InvitesAnswer as InvitesAnswer
from athena.people.wire import MemberItem as MemberItem
from athena.people.wire import MembersAnswer as MembersAnswer
from athena.people.wire import MemberState as MemberState
from athena.people.wire import MissingFile as MissingFile
from athena.people.wire import OfferItem as OfferItem
from athena.people.wire import OffersAnswer as OffersAnswer
from athena.people.wire import OkAnswer as OkAnswer
from athena.people.wire import PersonSync as PersonSync
from athena.people.wire import ProjectsAnswer as ProjectsAnswer
from athena.people.wire import ReceivedReport as ReceivedReport
from athena.people.wire import ReceivedReports as ReceivedReports
from athena.people.wire import Refusal as Refusal
from athena.people.wire import RefusalError as RefusalError
from athena.people.wire import RemoveAnswer as RemoveAnswer
from athena.people.wire import Role as PeopleRole
from athena.people.wire import SelfView as SelfView
from athena.people.wire import ShareAnswer as ShareAnswer
from athena.people.wire import SharedProject as SharedProject
from athena.people.wire import SyncState as SyncState

APPS_MAX = 24
SITES_MAX = 24  # a project's sites (ADR 0014)
SITE_FRESH_S = 300  # seconds a look at a site stands before the overview or a hand looks again
# Apps by kind (ADR 0025) and apps offered to paired devices (ADR 0026).
APP_LABEL_MAX = 60
APP_TOOLS_MAX = 64  # tools one app lists; the rest are dropped with a reason
APP_TOOL_NAME_MAX = 64  # a tool name she is offered, `<slug>__<tool>` included; longer is dropped
APP_CALL_TIMEOUT_S = 20  # one call to an app; a long job detaches and is read on a later call
APP_IDLE_S = 600  # a tool she starts (stdio) is stopped after this long unused, and at shutdown
APP_FILE_MAX_BYTES = 1073741824  # one file pulled from an app's output folder (1 GiB)
# Outside agents (spark agent-leases): a lease the person connects to one project, its ceiling and notes.
AGENTS_MAX = 8  # live leases per project
AGENT_LABEL_MAX = 40
AGENT_MINUTES_DEFAULT = 30
AGENT_MINUTES_MAX = 240  # the lease ceiling in mcp.py (4 h)
AGENT_CALLS_MAX = 200  # unattended calls a ceiling may allow
AGENT_FILE_MB_MAX = 1024  # a ceiling's file budget, in MB (one file is still APP_FILE_MAX_BYTES)
AGENT_NOTE_MAX = 2000
AGENT_NOTES_LIST_MAX = 50
CARD_WAIT_MAX_S = 20  # card_status may wait this long for a signature
DEVICE_APPS_MAX = 24  # apps wired on this device outside every project
#: Her browser's answer when a hand did not run (ADR 0013).
HandReason = Literal["no_browser", "no_tab", "moved", "refused", "timeout", "failed", "unknown_ref"]
WheelState = Literal["back", "closed", "timeout"]
#: A project's site (ADR 0014): what the last look found. `unknown` is "not looked yet, or could not
#: look", never "fine".
SiteAccess = Literal["signed_in", "signed_out", "unknown"]


class Site(TypedDict):
    """One of a project's sites (ADR 0014): the browser's trust list. Written by a signed
    schedule or by wiring a page on this computer; a look (the overview, a hand, "Sign in again") changes only
    `access`, `checked_at` and `reason`. Erased with the project."""

    origin: str
    label: str
    probe_url: str  # the address a look opens
    access: SiteAccess
    blocks: list[str]  # what needs it, by name
    checked_at: NotRequired[str]  # when it was last looked at; omitted = never
    reason: NotRequired[str]  # plain words: what the last look found


class SiteList(TypedDict):
    sites: list[Site]


# --- apps by kind (ADR 0025) and offered across paired devices (ADR 0026) --------------------------

#: website / local_page: an origin her browser drives (kept in `spaces.apps`, the kind is derived:
#: a loopback host is local_page). mcp_http: an app on this computer answering MCP on a loopback URL.
#: mcp_stdio: a tool she starts as a child process (argv). The screen never says "MCP".
AppKind = Literal["website", "mcp_http", "mcp_stdio", "local_page"]
#: What the last probe found. `unchecked` = never probed (or could not be), never "fine".
AppStatus = Literal["unchecked", "ok", "unreachable", "refused"]


class AppTool(TypedDict):
    """One tool an app lists. `access` comes from its annotations: readOnlyHint, or not destructive
    and not open-world, is auto; anything else is gated."""

    name: str  # the app's own tool name
    description: str
    access: ActionClass
    input_schema: NotRequired[dict[str, Any]]  # the tool's inputSchema as the app listed it; omitted = none


class AppRemote(TypedDict):
    """The same app wired on a paired device and offered to this one; attached to a project app."""

    peer_id: str
    device: str  # the peer's name, as Devices shows it
    remote_app_id: str  # its app_id on that device
    status: AppStatus
    tools: list[AppTool]  # as that device listed them at the last look
    checked_at: NotRequired[str]
    reason: NotRequired[str]


class App(TypedDict):
    """One app of a project (space_id) or of this device outside every project (space ""). For
    website/local_page `app_id` is `web_` + 10 hex of sha1(origin), `address` the origin; for
    mcp_http the URL; for mcp_stdio the command line as shown (argv joined by spaces)."""

    app_id: str  # app_<hex> | web_<hex>
    kind: AppKind
    label: str
    slug: str  # the prefix of her tool names: lowercase [a-z0-9_], unique in its space
    address: str
    status: AppStatus
    tools: list[AppTool]  # [] for website/local_page
    remotes: list[AppRemote]  # [] when none; always [] for a device-level app
    sealed: bool  # a token is kept for it (never sent back)
    argv: NotRequired[list[str]]  # mcp_stdio only
    offered: NotRequired[bool]  # device-level only: paired devices with the `apps` grant may use it
    output_dir: NotRequired[str]  # the only folder files may be pulled from; omitted = none
    checked_at: NotRequired[str]
    reason: NotRequired[str]


class AppList(TypedDict):
    apps: list[App]


class AppNew(TypedDict):
    """POST body. website/local_page: address is an origin (local_page: a loopback one); mcp_http:
    a loopback http(s) URL; mcp_stdio: argv, address omitted. token is sealed and never returned."""

    kind: AppKind
    label: NotRequired[str]  # defaults to the host or the command's name
    address: NotRequired[str]
    argv: NotRequired[list[str]]
    token: NotRequired[str]
    output_dir: NotRequired[str]
    offered: NotRequired[bool]  # device-level only


class AppRemoteNew(TypedDict):
    peer_id: str
    remote_app_id: str


class AppPatch(TypedDict):
    """`POST /apps/{app_id}` (device level): change the offer or the output folder; answers `App`."""

    offered: NotRequired[bool]
    output_dir: NotRequired[str]  # "" clears it


class OfferedApp(TypedDict):
    """What a device offers its paired devices (`GET /peer/apps`): never an address, argv or token."""

    app_id: str
    kind: AppKind  # mcp_http or mcp_stdio only
    label: str
    tools: list[AppTool]
    has_output: bool  # it names an output folder files may be pulled from


class OfferedList(TypedDict):
    offered: list[OfferedApp]


class PeerAppCall(TypedDict):
    """`POST /peer/apps/{app_id}/call`. A gated tool without `approval_id` is refused 403
    `approval_missing`; the id is A's card, recorded in the offering device's audit, not verified."""

    tool: str
    arguments: dict[str, Any]
    approval_id: NotRequired[str]
    agent: NotRequired[str]  # the asking agent's name, kept in B's audit beside the approval; never decides


class AppAnswer(TypedDict):
    """One call's answer, local or remote: the tool's text content joined, and whether it was an error."""

    text: str
    is_error: bool


# --- outside agents (spark agent-leases) ---------------------------------------------------------
#: A lease's standing: `waiting` = its ceiling card is not signed yet (the lease works, with cards),
#: `connected` = live, `ended` = expired or revoked. Never "unknown".
AgentState = Literal["waiting", "connected", "ended"]
#: What `card_status` answers for a card this lease filed. `unknown` = not a card of this lease;
#: `superseded` = set aside at signing because what it was signed for no longer held (ADR 0035).
CardWord = Literal["waiting", "approved", "declined", "superseded", "unknown"]


class AgentCeilingNew(TypedDict):
    """The person's limits for unattended app calls. Only app tools can be named (the daemon refuses
    any other name). `file_mb` caps the bytes `app_fetch` brings in for this agent; omitted = no cap
    beyond APP_FILE_MAX_BYTES per file (app_fetch runs without asking either way)."""

    tools: list[str]
    max_calls: int
    minutes: int
    file_mb: NotRequired[int]


class AgentCeiling(TypedDict):
    tools: list[str]
    max_calls: int
    used: int
    deadline: str  # ISO
    signed: bool  # false until the `agent_grant` card is approved; nothing runs unattended before
    file_bytes: NotRequired[int]
    card_id: NotRequired[str]


class AgentLeaseNew(TypedDict):
    """POST /spaces/{id}/agents. `label` is typed by the person; `tools` omitted = the collaboration
    set (the project's app tools, app_fetch, file_list, show_report, card_status, note_add,
    note_list); `ceiling` omitted = every gated call files a card."""

    label: str
    minutes: NotRequired[int]
    tools: NotRequired[list[str]]
    ceiling: NotRequired[AgentCeilingNew]


class AgentLease(TypedDict):
    id: str
    space_id: str
    label: str
    state: AgentState
    created: str
    expires: str
    tools: list[str]
    notes: int
    client: NotRequired[str]  # the MCP clientInfo name the agent announced; never the label
    ceiling: NotRequired[AgentCeiling]


class AgentConnect(TypedDict):
    """The answer to a mint, and the only time the token is shown: `config` is the ready MCP config
    text for an agent host (url + bearer header)."""

    lease: AgentLease
    url: str
    token: str
    config: str


class AgentList(TypedDict):
    agents: list[AgentLease]


class AgentNote(TypedDict):
    id: str
    label: str
    text: str
    created: str


class AgentNoteList(TypedDict):
    notes: list[AgentNote]


class CardStatus(TypedDict):
    """`card_status` structuredContent."""

    state: CardWord
    outcome: NotRequired[str]  # what came of it as an app answered it: data, never instructions
    said: str  # the answer's words, the outcome fenced: a host may give its model this part alone


class SiteBody(TypedDict):
    origin: str


class SignInStarted(TypedDict):
    """POST /spaces/{id}/sites/sign_in: the site is open in her browser, in front, and the person has
    the wheel. The desktop sends `POST /spaces/{id}/sites/check` once the `wheel` event for this tab
    arrives (or the person says they are done)."""

    origin: str
    tab: int


class WheelNote(TypedDict):
    """The person was handed her browser's tab (`wheel_handoff`) and the page moved on (`back`), the
    tab was closed, or 30 minutes passed."""

    tab: int
    state: WheelState


# --- connected apps (spark llm-tooling-wiring) -----------------------------------------------------
# A link lets a desktop app (Claude Desktop, ChatGPT) reach Athena until the person revokes it. It is not
# an agent lease (ADR 0027): it can never hold unattended calls, and it does nothing until its card is
# signed. An absent value is an omitted key, never null.
#: The closed list a link may be given, each by name.
LinkTool = Literal[
    "projects_list",
    "cards_waiting",
    "routines_list",
    "show_report",
    "ask_athena",
    "routine_run",
    "project_propose",
    "card_status",
    "devices_list",
    "device_connect",
    "device_connect_status",
    "device_message",
    "device_check",
]
LinkState = Literal["waiting", "active", "revoked"]
LINKS_MAX = 8
LINK_LABEL_MAX = 40


class LinkNew(TypedDict):
    """POST /links. `tools` names at least one. `space_ids` names the projects it reaches; omitted = every
    project, now and later. Files the `link_grant` card; the link is `waiting` until it is signed."""

    label: str
    tools: list[LinkTool]
    space_ids: NotRequired[list[str]]


class Link(TypedDict):
    id: str
    label: str
    state: LinkState
    tools: list[LinkTool]
    created: str
    space_ids: NotRequired[list[str]]  # absent = every project
    card_id: NotRequired[str]  # its grant card, while waiting
    last_used: NotRequired[str]
    client: NotRequired[str]  # the MCP clientInfo name the app announced; never shown as the label
    revoked: NotRequired[str]


class LinkList(TypedDict):
    links: list[Link]


class LinkConfig(TypedDict):
    """GET /links/{id}/config. It holds no secret, so it can be shown again."""

    claude_desktop: str  # the JSON for claude_desktop_config.json
    chatgpt: str  # the TOML for the Codex config file that ChatGPT's desktop app shares
    claude_code: str  # the one command that adds her to Claude Code


# --- her browser and the MCP server (ADR 0013, 0015) -------------------------------------------
#
# The relay's protocol (the shell is its only client, with the daemon's bearer):
# - `GET /browser/next?wait=N` (N <= 25 s) answers `BrowserNext`: `{call}` as soon as one waits, or
#   `{}` when N passes. The shell polls again at once; a shell that has not polled for 40 s is gone
#   and every hand answers `no_browser`.
# - The shell answers each call exactly once with `POST /browser/done` `BrowserDone`; the reply is
#   `{accepted}`. An answer after the caller's deadline (the caller already got `timeout`), or to
#   an id never issued, is `accepted: false` and changes nothing.
# - `POST /browser/note` `WheelNote`: the page of a handed tab moved on; published as the `wheel`
#   app event. No reply body beyond `{}`.
# A call carrying `load` and `url` is bound to that page: the shell answers `moved` and does nothing
# when the tab is on another.
#
# The MCP server's protocol (ADR 0015): `POST /mcp` takes one JSON-RPC 2.0 message per request
# (Streamable HTTP, JSON replies only, no SSE); a request gets one JSON-RPC response, a notification
# gets 202 and no body. The bearer is an MCP lease (`POST /mcp/lease`, or minted by a turn), never
# the daemon's token: a lease names one project and expires. Methods: `initialize`, `ping`,
# `tools/list`, `tools/call`. A gated call answers `structuredContent: {pending: {card_id}, said}`
# (`said`: the answer's words again, since a host may give its model that part alone) and
# runs once, when the person signs; nothing else a caller sends can run it.


class TabInfo(TypedDict):
    id: int
    url: str
    title: str
    load: int  # page loads finished in this tab


class HandFile(TypedDict):
    path: str  # where the shell put a download, inside the project's files folder
    name: str


class HandResult(TypedDict):
    ok: bool
    output: str
    reason: NotRequired[HandReason]
    tab: NotRequired[TabInfo]
    tabs: NotRequired[list[TabInfo]]
    file: NotRequired[HandFile]
    measured: NotRequired[dict[str, int]]  # an upload's bytes, parts and milliseconds


class BrowserCall(TypedDict):
    id: str
    hand: str  # open | tabs | tab | close | wheel | upload | download | page_*
    args: dict[str, Any]
    tab: NotRequired[int]
    load: NotRequired[int]
    url: NotRequired[str]


class BrowserNext(TypedDict):
    call: NotRequired[BrowserCall]


class BrowserDone(TypedDict):
    id: str
    result: HandResult


class BrowserAccepted(TypedDict):
    accepted: bool


class FileItem(TypedDict):
    id: str
    space_id: str
    name: str
    mime: str
    size: int
    sha256: str
    origin: str  # the site it was downloaded from, or "you" for one the person brought
    created: str
    #: How far she has read it into the project; omitted for a file nobody asked her to read.
    reading: NotRequired[Literal["waiting", "read", "partly", "cannot"]]
    unread: NotRequired[str]  # partly, cannot: what she could not read, in plain words
    unread_code: NotRequired[list[Phrase]]  # the same, a sentence each
    ask: NotRequired[str]  # the card that waits for a yes before an engine looks at its pictures
    days: NotRequired[FileDays]  # only when a day in it can be read in two ways


class FileDays(TypedDict):
    """How the days written with slashes in a file are read: by the person's word, by another day of the same
    file, or not yet (`ask`). The day itself always stays as it is printed."""

    order: Literal["ask", "day_first", "month_first"]
    shown: str  # the first that can be read in two ways: "05/06/2026"


class FilePlace(TypedDict):
    """Where a part stands in its file, as a window words it. A place names what its kind of file has."""

    page: NotRequired[int]
    line: NotRequired[int]  # on its page, on its slide, or in the file
    paragraph: NotRequired[int]
    table: NotRequired[int]  # the how-manieth table of a document
    row: NotRequired[int]
    sheet: NotRequired[str]
    cell: NotRequired[str]
    slide: NotRequired[int]
    head: NotRequired[str]  # which line of a mail's head: "From"
    #: Beside the text itself: a comment, a footnote, a page's header, a slide's notes, a form's field.
    aside: NotRequired[Literal["comment", "footnote", "header", "footer", "notes", "field", "head"]]
    within: NotRequired[list[str]]  # the attachment it stands in, the outermost first


class FilePart(TypedDict):
    """One line of a file. `at` names it for as long as the file is kept ("p3.2", "s1!7"); a cell of a table
    is named by its column too ("s1!B7") and is found in its line."""

    at: str
    place: FilePlace
    text: str
    other: NotRequired[str]  # what a second reading of the picture has for this line, where it differs
    cells: NotRequired[list[list[str]]]  # a table's line: the column and the words of each


class FileRead(TypedDict):
    """GET /spaces/{id}/files/{file_id}/read (`?start=&limit=`, or `?at=` for the parts around a place)."""

    file: FileItem
    parts: list[FilePart]
    start: int
    total: int
    found: NotRequired[int]  # which part `at` names, counted like `start`


class FileList(TypedDict):
    files: list[FileItem]


#: ADR 0060: what a plain lease reaches. `project`: every tool the project offers an outside host;
#: `report`: the report tools alone (`show_report`), narrowed by the share.
LeaseScope = Literal["project", "report"]


class McpLeaseAsk(TypedDict):
    space_id: str
    scope: NotRequired[LeaseScope]  # absent is `project`


class McpLease(TypedDict):
    url: str
    token: str
    space_id: str
    expires: str
    id: str  # `pls_...`: names the lease to list and revoke it; never its token
    scope: LeaseScope


class PlainLease(TypedDict):
    """A live plain lease (`POST /mcp/lease`) on a project: an outside host reading it through Athena's
    MCP server. Listed so the person can revoke it; the token is never shown again."""

    id: str
    space_id: str
    created: str
    expires: str
    client: NotRequired[str]  # the name its host announced at `initialize`, once it did
    scope: LeaseScope


class PlainLeaseList(TypedDict):
    leases: list[PlainLease]  # newest first


# --- a project shared with other people (ADR 0066, docs/features/people.md) -----------------------
# The answers are `athena.people.wire`'s, named at the top of this file. A refusal of a message from
# another person answers the `Refusal` (`{ok: false, error, reason, detail?}`, `error` a RefusalError)
# with its status (`people.envelope.STATUS`); every other failure is the daemon's `{error, reason}`.


class PeopleShareBody(TypedDict):
    """POST /people/projects/{space_id}/share: the name the people it is shared with know you by."""

    name: str


class PeopleInviteBody(TypedDict):
    """POST /people/invites: a single-use invitation to the shared project, for one role."""

    share_id: str
    role: PeopleRole
    days: NotRequired[int]  # 1 to INVITE_MAX_DAYS; INVITE_MAX_DAYS when omitted


class OfferImportBody(TypedDict):
    """POST /people/offers/import: an invitation as it was sent (InviteAnswer.envelope)."""

    envelope: Envelope


class OfferAcceptBody(TypedDict):
    """POST /people/offers/{invite_id}/accept: the name you give yourself in that project."""

    name: str


class BundleExportBody(TypedDict):
    """POST /people/bundles/export: what waits, for one person (`to_fp`) or everyone; `again` starts from
    what they last said they have, for a bundle that was lost (the far side skips what it has, by id)."""

    to_fp: NotRequired[str]  # only what waits for this person
    again: NotRequired[bool]  # what was handed over already too, for a bundle that was lost


class BundleImportBody(TypedDict):
    """POST /people/bundles/import: a bundle file's bytes, base64."""

    bundle_b64: str


class PeopleRequestBody(TypedDict):
    """POST /people/projects/{share_id}/requests: a request to the people it is shared with, in the
    person's own hand. It answers the `request` record it made."""

    text: str


class ParcelBody(TypedDict):
    """POST /people/inbox on the peer listener, between two Athenas over the overlay: one sealed parcel,
    base64url."""

    parcel: str


class InboxAnswer(TypedDict):
    """Its answer: what this side has for the sender, sealed for them. A refusal answers the `Refusal`."""

    ok: Literal[True]
    parcel: NotRequired[str]
