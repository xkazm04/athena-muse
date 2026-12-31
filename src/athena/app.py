"""The daemon's parts, built once and handed to the routes. Tests build one over ":memory:"."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING

from athena import leftovers
from athena.agents.store import Agents
from athena.apps.client import AppClients
from athena.apps.store import Apps
from athena.athenas.shelf import Shelf
from athena.both.sync import Both
from athena.browser.files import Files
from athena.browser.relay import Relay
from athena.browser.sites import Sites
from athena.busy import Busy
from athena.connectors.part import Connectors
from athena.conversation import Conversation
from athena.driven import Turns
from athena.events import Events
from athena.gate import Gate
from athena.intake.reading import Desk as ReadingDesk
from athena.lab.desk import Desk
from athena.ledger import Ledger
from athena.links.store import Links
from athena.mcp import Leases
from athena.memory import Memory
from athena.needs import lifecycle as needs
from athena.operations import checkers
from athena.peer.listener import PeerHost
from athena.people import streams
from athena.people.friends import Friends
from athena.receipts import Receipts
from athena.records.store import Records
from athena.renewal.part import Renewal
from athena.retention import finish_closes
from athena.routines.store import Routines
from athena.runs.service import Runs
from athena.settings import Settings
from athena.spaces import Spaces
from athena.spend import Spend
from athena.standing import trust as standing_trust
from athena.standing.awake import Keeper
from athena.store import Store
from athena.swarm.away import Away
from athena.swarm.helping import Help
from athena.tidy.quiet import Quiet
from athena.trial.part import Trial
from athena.twins.store import Twins
from athena.usage.part import Usage
from athena.vitals.room import Room
from athena.voice.part import Voice

if TYPE_CHECKING:
    from athena.keydesk.desk import KeyDesk
    from athena.swarm.conductor import Conductor


def _conductor() -> Conductor:
    from athena.swarm.conductor import Conductor  # here: it asks models, which is built on this module

    return Conductor()


def _keydesk() -> KeyDesk:
    from athena.keydesk.desk import KeyDesk  # here: it asks which engine runs, which is built on this module

    return KeyDesk()


@dataclass
class Daemon:
    data_dir: Path | None  # None = nothing on disk (tests); the key file then lives nowhere
    store: Store
    busy: Busy
    events: Events
    spaces: Spaces
    memory: Memory
    ledger: Ledger
    conversation: Conversation
    settings: Settings
    gate: Gate
    connectors: Connectors  # connected accounts (ADR 0008); nothing on disk or on the wire without a data dir
    twins: Twins  # the twins' tables (ADR 0008-0010)
    relay: Relay  # her browser in the desktop shell (ADR 0013)
    files: Files  # a project's files (ADR 0013)
    sites: Sites  # a project's sites: the browser's trust list (ADR 0014)
    records: Records  # a project's records, append-only revisions (business Phase 1)
    routines: Routines  # a project's routines and their runs; the host's claims (business Phase 2)
    apps: Apps  # a project's apps by kind, and this device's offered apps (ADR 0025, 0026)
    mcp: Leases  # who may call the MCP server, and for which project (ADR 0015)
    agents: Agents  # outside agents connected to a project, their limits and notes (spark agent-leases)
    links: Links  # apps the person connected, until they revoke them (spark llm-tooling-wiring)
    receipts: Receipts  # one receipt per action run on the person's behalf (ADR 0041)
    spend: Spend  # a project's spending limits, checked and held before each model call (ADR 0043)
    voice: Voice  # hearing the person and reading her words out (ADR 0069)
    usage: Usage  # plan limits, key budgets and Claude accounts (ADR 0071, ADR 0072)
    athenas: Shelf  # Athenas beside the fourteen, and the catalogue (ADR 0192)
    peers: PeerHost | None = None  # other devices (ADR 0017); None = off (tests, --no-peer, no data dir)
    mcp_url: str | None = None  # set once the server knows its port; None = no MCP (tests, unless set)
    app_clients: AppClients = field(default_factory=AppClients)  # live app connections (ADR 0025)
    runs: Runs = field(default_factory=Runs)  # coding agents on a roadmap's goals (LIFECYCLE.md, 6)
    swarms: Conductor = field(
        default_factory=_conductor
    )  # several of them on one goal (docs/concepts/swarms)
    awake: Keeper = field(default_factory=Keeper)  # the computer kept awake for them (ADR 0103)
    turns: Turns = field(default_factory=Turns)  # chat turns running now, each to its end (ADR NEXT-f)
    intake: ReadingDesk = field(default_factory=ReadingDesk)  # files being read (ADR 0139)
    lab: Desk = field(default_factory=Desk)  # what she is on in each lab now (ADR 0101)
    keydesk: KeyDesk = field(default_factory=lambda: _keydesk())  # a key goes in past her (ADR NEXT-uk)
    quiet: Quiet = field(default_factory=Quiet)  # when the person was last there (ADR 0180)
    friends: Friends = field(default_factory=Friends)  # whose Athenas are there now (ADR 0118)
    helping: Help = field(default_factory=Help)  # work done here for a paired computer (ADR 0193)
    away: Away = field(default_factory=Away)  # work given to a paired computer, being followed
    both: Both = field(default_factory=Both)  # projects on several computers of the person (ADR 0206)
    room: Room = field(default_factory=Room)  # whether an agent may begin now (ADR 0217)
    renewal: Renewal = field(default_factory=Renewal)  # she brings herself up to date (ADR 0212)
    trial: Trial = field(init=False)  # the free trial: its pass and how it stands (docs/features/trial.md)

    def __post_init__(self) -> None:
        self.trial = Trial(self, self.usage.params)
        self.spend.after.append(self.trial.after)

    @classmethod
    def open(
        cls,
        data_dir: Path | None,
        *,
        peers: bool = False,
        peer_port: int | None = None,
        reading: bool = False,
        trying: bool = False,
    ) -> Daemon:
        """The daemon over a data folder (None keeps everything in memory). `reading` opens an existing
        folder only to read it, for a command line beside the app (ADR 0063): the store read-only, the
        connectors in memory, and nothing recovered, settled, finished or swept. `trying` opens a copy of the
        data as it would be opened, upgrade included, and does nothing a start does with it (ADR 0212): the
        runs, cards and folders it names are the ones of the Athena that works."""
        if reading and data_dir is None:
            raise ValueError("reading needs a data folder")
        if data_dir is not None and not reading:
            data_dir.mkdir(parents=True, exist_ok=True)
        if reading and data_dir is not None:
            store = Store.reading(data_dir / "athena.db")
        else:
            store = Store(data_dir / "athena.db" if data_dir is not None else ":memory:")
        busy = Busy()
        events = Events()
        leases = Leases()
        receipts = Receipts(store, events.publish)
        connectors = Connectors.open(None if reading else data_dir)
        connectors.keep_receipts(receipts)
        settings = Settings(store)
        daemon = cls(
            data_dir=data_dir,
            store=store,
            busy=busy,
            events=events,
            spaces=Spaces(store, busy, data_dir),
            memory=Memory(store),
            ledger=Ledger(store),
            conversation=Conversation(store),
            settings=settings,
            gate=Gate(store, events, receipts),
            connectors=connectors,
            twins=Twins(store),
            relay=Relay(),
            files=Files(store, data_dir),
            sites=Sites(store),
            records=Records(store, events),
            routines=Routines(store, events),
            apps=Apps(store, data_dir, events),
            mcp=leases,
            agents=Agents(store, leases),
            links=Links(store, data_dir),
            receipts=receipts,
            spend=Spend(store),
            voice=Voice(settings, events, None if reading else data_dir),
            usage=Usage(store, settings, events, None if reading else data_dir),
            athenas=Shelf(settings, events, store, None if reading else data_dir),
            peers=_peer_host(data_dir, peer_port) if peers and data_dir is not None and not reading else None,
        )
        if reading:
            daemon.renewal.bind(daemon)
            daemon.trial.close()  # nothing is asked for a command line that only reads
            return daemon
        if trying:
            daemon.trial.close()  # nor for a version that is only tried
            for part in (daemon.helping, daemon.both, daemon.runs, daemon.swarms, daemon.renewal):
                part.bind(daemon)
            return daemon
        from athena.openwork import first  # here: it is built on this module
        from athena.partner import handover  # the same
        from athena.portfolio import news  # the same

        daemon.room.bind(daemon)  # before whatever starts an agent
        news.attach(daemon)  # ADR 0197: the windows hear when what she wrote is shown no more, or again
        streams.attach(daemon)  # ADR 0066: a shared project's writes go to the people it is shared with
        daemon.spend.recover()  # ADR 0062: a call the app closed in the middle of goes on the ledger
        daemon.helping.bind(daemon)
        daemon.both.bind(daemon)
        daemon.renewal.bind(daemon)  # before the runs, which ask whether a renewal cut them off
        daemon.runs.bind(daemon)  # before the gate, whose checkers ask whether a merge went
        daemon.swarms.bind(daemon)  # the runs ask whether one holds a goal
        daemon.gate.start(checkers(daemon))  # ADR 0056: settles each action the app closed in the middle of
        daemon.links.start(daemon)  # hears its cards decided; one declined as the app closed goes now
        daemon.conversation.close_unanswered()  # ADR NEXT-v: a question the app closed on gets its reply
        handover.recover(daemon)  # ADR 0119: core hears how a task ended that the app closed on
        standing_trust.start(daemon)  # a schedule waiting on its site's card says when it is decided
        finish_closes(daemon)  # ADR 0060: a close cut off before its cleanup finished is finished
        leftovers.sweep(data_dir, store)  # ADR NEXT-ag: what an erase could not remove is tried again
        daemon.runs.start()  # a run the app closed on is stopped; a finished one gets its card
        daemon.helping.start()  # work for a paired computer that the app closed on is ended
        daemon.swarms.start()  # after the runs: what it handed over has its cards by now
        first.recover(daemon)  # the goals of an onboarding the app closed on are drafted again
        daemon.awake.start(daemon)  # follows the setting from now on; nothing is held before a yes
        daemon.memory.sweep()  # ADR 0039: deleted memories past their undo window, old exchanges
        needs.sweep(daemon)  # LIFECYCLE.md §4: needs left past their days are erased
        store.good_start()  # ADR 0174: how long the copy from before an upgrade is kept
        return daemon

    def active_space(self) -> str:
        """The active project, failing closed to core when its space is gone."""
        active = self.settings.active_space()
        return active if self.spaces.exists(active) else ""


def _peer_host(data_dir: Path, port: int | None) -> PeerHost:
    """The peer surface (ADR 0017). Nothing is written, and nothing listens, until a device pairs."""
    return PeerHost(data_dir / "peer") if port is None else PeerHost(data_dir / "peer", port=port)
