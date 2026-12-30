"""Project admission (ADR 0060): the one check every door that starts work in a project passes.

A project that is not there (erased, or never was) is refused `unknown_ref`; a closed one is refused
`space_closed`, naming what was refused. Core is always open. Reading what a project keeps, exporting
it, correcting it and erasing it never come here: they stay open on a closed project.

The doors: a turn (`turn.validate`), a signed card (`turn.execute`), a twin's mission, a routine run,
an agent connecting and an outside host's lease check the phase on their own (ADR 0049). The doors
added here: every MCP tool call, checked again at dispatch with its lease; a twin's rehearsal, its
going live and every model call its routes make; and a report's composition, asked for or triggered
by a change in its records.

What a project may read is asked here too (ADR 0139): `may_read` is the one question for a file, a site,
the open web, an account, another project and a picture an engine looks at. `tests/test_admission_reads.py`
finds every place in `src/athena` that reads and fails on one that neither asks nor stands in `UNASKED`.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from athena.clock import now_iso
from athena.codes import Said, said
from athena.contracts import AccessGrant, ActionName, Card, ReadGrant, ReadKind
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.mcp import Lease

GONE = "that project is not there"
LEASE_ENDED = "this lease has ended"


def admit(daemon: Daemon, space_id: str, doing: str) -> None:
    """Raises ApiError("unknown_ref") when the project is not there, ApiError("space_closed") naming
    `doing` (what is refused, in plain words) when it is closed. Answers nothing when it may work."""
    if not daemon.spaces.exists(space_id):
        raise ApiError("unknown_ref", GONE)
    daemon.spaces.ensure_open(space_id, doing)


def admitted(daemon: Daemon, space_id: str) -> bool:
    """Whether work may start in the project now (`admit` without the reason)."""
    try:
        admit(daemon, space_id, "nothing starts in it")
    except ApiError:
        return False
    return True


def tool_refusal(daemon: Daemon, lease: Lease) -> str | None:
    """Why a tool call through `lease` may not run now, in plain words; None when it may. Asked at
    dispatch, after the request was read: a lease revoked, ended or dropped by a close or an erase
    since the door checked it is refused, and so is a project closed or erased in that time."""
    if daemon.mcp.get(lease.token) is not lease:
        return LEASE_ENDED
    try:
        admit(daemon, lease.space_id, "no tool runs in it")
    except ApiError as e:
        return e.reason
    return None


# --- what a project may read ------------------------------------------------------------------------


class Source(NamedTuple):
    """One thing to read. `ref`: a file's id, a site's origin, an account ("gmail"), a project's id, or the
    engine a picture is sent to. `label`: its name for the person; without one, `ref`. `twin`: the twin
    that reads the account, whose own setup is its signature."""

    kind: ReadKind
    ref: str = ""
    label: str = ""
    twin: str = ""

    @property
    def name(self) -> str:
        return self.label or self.ref


#: The kinds a card can ask for. A file is brought, the open web is a switch in Settings, and another project
#: is opened on its own page: for these the refusal says where.
ASKED: frozenset[ReadKind] = frozenset({"site", "mail", "app", "calendar", "device", "picture"})
#: The kinds of a signed blueprint's sources that are held to this question; what "you" tell her is not read.
ENFORCED: frozenset[str] = frozenset({"app", "file", "mail", "web", "device"})

_ACTION: ActionName = "source_read"

_THE_PERSON = "only the person sees it, while they choose; no engine reads it before they pick"
_ITS_SIGNATURE = "a signed card runs here, for the page or the file it names"
_ITS_CALLER = "a helper: whoever calls it has asked, or stands in this list"
#: The places that read and do not ask, each with why.
UNASKED: dict[str, str] = {
    "athena.apps.routes.reach": "whether an app the person added answers at its address; reads no page",
    "athena.apps.tools._run": "an app the person added to this project by a signed card, by its own tools",
    "athena.browser.actions.execute": _ITS_SIGNATURE,
    "athena.browser.files.Files.incoming": "where bytes arrive, not a read",
    "athena.browser.files.Files.ingest": "where bytes arrive, not a read",
    "athena.browser.files.Files.keep": "where bytes arrive, not a read",
    "athena.browser.files.Files.path": _ITS_CALLER,
    "athena.browser.files.Files.drop": "takes a file away",
    "athena.browser.files.Files.take_in": "whether the bytes that arrived are here, not a read",
    "athena.browser.files.Files.take_out": "takes a file away",
    "athena.both.sync.Both._serve_file": "the person's own other computer, which they put this project on",
    "athena.browser.routes.routes.file": "the person's own window shows them their file",
    "athena.browser.sites.look": "whether they are still signed in at a site of the project; reads no page",
    "athena.browser.sites.sign_in": "the person signs in there themselves",
    "athena.connectors.service.Service._request.request": _ITS_CALLER,
    "athena.intake.reading._kept": "where a file's words lie: `told` asks before a call has them",
    "athena.partner.handover.act": "hands a task over by a card, and reads nothing in the project",
    "athena.partner.marker.project": "finds which open project a name means, and reads nothing in it",
    "athena.peer.apps.call_route": "a paired computer's call, behind the grant the person gave it here",
    "athena.people.blobs.kept": "whether shared bytes are here already",
    "athena.pictures.kept.kept_at": "pictures she kept for the project herself",
    "athena.routines.context.RunContext._links": "the page RunContext.read has just asked for",
    "athena.routines.context.RunContext._text": "the page RunContext.read has just asked for",
    "athena.twins.lines.Line.find_sent": "looks whether her own signed message went out (ADR 0035)",
    "athena.twins.missions._open_direct": "finds the one person a mission writes to, by the address given",
    "athena.twins.panels.list_pages": _THE_PERSON,
    "athena.twins.panels.list_samples": _THE_PERSON,
    "athena.twins.panels.sent": _THE_PERSON,
    "athena.twins.panels.speak_on": _THE_PERSON,
    "athena.twins.panels._text": "a message they picked for her to learn their voice from (ADR 0111)",
    "athena.twins.missions._deliver": "sends what a card or the twin's own level let out; reads nothing",
    "athena.twins.missions.write_note": "writes a signed note; reads nothing",
    "athena.twins.reach._read.request": _ITS_CALLER,
    "athena.twins.reach._request": _ITS_CALLER,
    "athena.twins.reach.append": "writes a line on the practice page; reads nothing",
    "athena.twins.reach.open_practice": "makes the practice page the person asked for; reads nothing",
    "athena.twins.reach.sent_on": _ITS_CALLER,
    "athena.twins.web.Hands.call": "the hands of a recipe `_trusted` or a signed card let in",
    "athena.voice.install.fetch_https": "her own voice's files, pinned by their sums",
    "athena.web._robots": "asks a site whether it may be read",
    "athena.web.fetch": _ITS_CALLER,
    "athena.updates._ask": "GitHub's public list of her own releases, for no project (ADR 0184)",
}


def _row(daemon: Daemon, space_id: str, source: Source) -> Any:
    rows = daemon.store.query(
        "SELECT * FROM space_reads WHERE space_id = ? AND kind = ? AND ref = ?",
        (space_id, source.kind, source.ref),
    )
    return rows[0] if rows else None


def _signed_for(daemon: Daemon, space_id: str, source: Source) -> bool:
    """Whether the build-up's signature named this account: a mailbox by its kind, any other by its name."""
    from athena.buildup.plan import READS

    rows = daemon.store.query("SELECT spec FROM workspaces WHERE space_id = ?", (space_id,))
    words = READS.get(source.ref)
    for grant in json.loads(rows[0]["spec"]).get("grants", []) if rows else []:
        if grant.get("state") == "gone" or grant["kind"] != source.kind:
            continue
        # "Your mailbox" is whichever is connected; "Notion" is Notion and not Slack
        if source.kind == "mail" or (words is not None and words.search(grant["label"])):
            return True
    return False


def _its_twin_may(daemon: Daemon, space_id: str, source: Source) -> bool:
    """A twin reads the lines and the pages its own setup gave it, and nothing beside them."""
    if daemon.twins.of_space(space_id) != source.twin:
        return False
    if daemon.twins.one("channels", source.twin, source.ref) is not None:
        return True
    return source.ref == "notion" and any(p.get("picked") for p in daemon.twins.rows("pages", source.twin))


def _missing(daemon: Daemon, space_id: str, source: Source) -> Said | None:
    from athena import web
    from athena.partner import sight

    kind = source.kind
    if kind == "file":
        there = daemon.store.query(
            "SELECT 1 FROM files WHERE id = ? AND space_id = ?", (source.ref, space_id)
        )
        return None if there else said("reads.unsigned.file")
    if kind == "web":
        return None if web.reading_on(daemon) else said("search.reading_off")
    if kind == "project":
        return None if sight.closed(daemon, source.ref) is None else said("reads.unsigned.project")
    if source.twin:
        may = _its_twin_may(daemon, space_id, source)
        return None if may else said("reads.unsigned.twin", what=source.name)
    if kind == "site":
        from athena.browser.sites import host_of

        may = daemon.sites.trusted(space_id, source.ref)
        return None if may else said("reads.unsigned.site", site=host_of(source.ref))
    row = _row(daemon, space_id, source)
    if row is not None:
        return None if row["gone"] is None else said("reads.gone", what=source.name)
    if kind == "picture":
        return said("reads.unsigned.picture", engine=source.name)
    if _signed_for(daemon, space_id, source):
        return None
    return said("reads.unsigned.account", what=source.name)


def may_read(daemon: Daemon, space_id: str, source: Source) -> Said | None:
    """None when this project may read `source` now; else the signature that is missing, in words with their
    code. A project that is closed or gone reads nothing. Asked at every read, never remembered."""
    try:
        admit(daemon, space_id, "nothing is read for it")
    except ApiError as e:
        return Said(e.reason, e.code) if e.code is not None else said("refusals.gone")
    return _missing(daemon, space_id, source)


def must_read(daemon: Daemon, space_id: str, source: Source) -> None:
    """`may_read` for a caller that stops there: ApiError `not_signed`, its `reason_code` naming what."""
    if (why := may_read(daemon, space_id, source)) is not None:
        raise ApiError("not_signed", why)


def waiting(daemon: Daemon, space_id: str, source: Source) -> Card | None:
    """The card that asks for this source, while it waits."""
    for card in daemon.gate.list("waiting"):
        asked = (card["action"], card["space_id"], card["args"].get("kind"), card["args"].get("ref"))
        if asked == (_ACTION, space_id, source.kind, source.ref):
            return card
    return None


def ask(daemon: Daemon, space_id: str, source: Source) -> Card:
    """Asks for the missing signature: one card for each source of a project, however often it is wanted."""
    if source.kind not in ASKED or source.twin:
        raise ApiError("bad_request", _missing(daemon, space_id, source) or said("reads.unasked"))
    admit(daemon, space_id, "nothing is read for it")
    if (found := waiting(daemon, space_id, source)) is not None:
        return found
    args = {"kind": source.kind, "ref": source.ref, "label": source.name}
    if source.kind == "picture":
        label = said("cards.read.picture", engine=source.name)
    else:
        label = said("cards.read.source", what=source.name)
    return daemon.gate.file(space_id, _ACTION, args, label)


def _asked(card: Card) -> Source:
    args = card["args"]
    return Source(cast("ReadKind", args["kind"]), str(args["ref"]), str(args["label"]))


def sign(daemon: Daemon, card: Card) -> str:
    """A signed `source_read`: from now on the project may read it, until the person takes it back."""
    space_id, source = card["space_id"], _asked(card)
    if source.kind == "site":
        from athena.browser import sites

        origin, url = sites.probe_address(source.ref)
        sites.publish(daemon, space_id, daemon.sites.add(space_id, origin, source.label, url, ""))
    else:
        daemon.store.run(
            "INSERT INTO space_reads(space_id, kind, ref, label, signed) VALUES (?,?,?,?,?) "
            "ON CONFLICT(space_id, kind, ref) DO UPDATE SET label = excluded.label, "
            "signed = excluded.signed, gone = NULL",
            (space_id, source.kind, source.ref, source.name, now_iso()),
        )
    if source.kind == "picture":
        from athena.intake import reading

        reading.agreed(daemon, space_id)
    return said("reads.done", what=source.name).text


def signed(daemon: Daemon, card: Card) -> str | None:
    """What a signed card did, when it did it (ADR 0056); None when it never ran."""
    source = _asked(card)
    if _missing(daemon, card["space_id"], source) is not None:
        return None
    return said("reads.done", what=source.name).text


def reads(daemon: Daemon, space_id: str) -> list[ReadGrant]:
    """What was signed for by a card of this project and what was taken back since, the newest first."""
    rows = daemon.store.query(
        "SELECT * FROM space_reads WHERE space_id = ? ORDER BY signed DESC, kind, ref", (space_id,)
    )
    return [
        {
            "kind": r["kind"],
            "ref": r["ref"],
            "label": r["label"],
            "signed": r["signed"],
            "state": "signed" if r["gone"] is None else "gone",
        }
        for r in rows
    ]


def take_back(daemon: Daemon, space_id: str, kind: str, ref: str) -> list[ReadGrant]:
    """The person takes one back: nothing more of it is read here. It is kept as taken back, so a build-up's
    signature that named the same account does not let it in again."""
    named = _row(daemon, space_id, Source(cast("ReadKind", kind), ref))
    if named is None:
        raise ApiError("unknown_ref", said("reads.none"))
    daemon.store.run(
        "UPDATE space_reads SET gone = ? WHERE space_id = ? AND kind = ? AND ref = ? AND gone IS NULL",
        (now_iso(), space_id, kind, ref),
    )
    return reads(daemon, space_id)


def grants(sources: list[AccessGrant]) -> list[AccessGrant]:
    """A signature's sources as they are kept: each says that it stands and whether the daemon holds to it."""
    return [{**g, "state": "signed", "enforced": g["kind"] in ENFORCED} for g in sources]
