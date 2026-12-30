"""A project's copies on several computers of one person, kept in step (ADR 0206).

**The yes on both sides.** The person offers a project to a connected computer in this one's window; there it
waits as an offer until they take it in that computer's window. Nothing of what is in it leaves before the
offer, and none of it is asked for before the yes. All of it needs the grant ``memory``, which only a computer
of theirs holds.

**On the peer listener**

``GET /peer/both``
    ``{wire, projects: [offer]}``: what the asking computer was offered and has not answered.
``POST /peer/both/items`` ``{space_id, since}``
    ``{wire, items, next, more, digest}`` (`versions.Versions.page`). Asking is the yes: only who took it
    asks.
``GET /peer/both/file?space=<id>&sha=<sha256>``
    The bytes of one of the project's files.
``POST /peer/both/look`` ``{space_id}``
    Something changed there: this computer reads it soon.
``POST /peer/both/answer`` ``{space_id, answer: declined | ended}``
    The person there said no, or keeps their copy for itself from now on.

A project that is not shared with the asking computer reads ``404 not_on``, like one that is not there.

**Looking.** One thread looks for changes made here (`_changed`, cheap while nothing was written), tells the
others, and reads what they have: when told to, and every ``both_look_s``. A pass goes on from where the last
one ended, so nothing is lost when a computer goes away in the middle. Copies that still differ after a whole
pass are read from the start again, at most every `AGAIN_S`.

**In charge.** `acts` is asked before anything nobody asked for by hand: routines and the nights. It says no
until the others were looked at once since the start, so a computer that comes back hears first that another
one took over."""

from __future__ import annotations

import contextlib
import hashlib
import json
import logging
import queue
import sqlite3
import threading
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast
from urllib.parse import quote

from athena.both.parts import Unfit
from athena.both.versions import Item, Versions, WrongClock, item_of
from athena.clock import now_iso
from athena.codes import Said, said
from athena.contracts import (
    BothCandidate,
    BothDevice,
    BothKeptList,
    BothOffer,
    BothOffers,
    BothState,
    BothView,
    BothWay,
)
from athena.errors import ApiError
from athena.openwork import reader
from athena.openwork import store as openwork
from athena.peer.client import CallResult, call, fetch_file
from athena.peer.listener import BinaryReply, PeerRequest, PeerRoute, Reply, peer_error, peer_of
from athena.spaces import SPACE_ID

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.peer.listener import PeerHost
    from athena.peer.registry import PeerRow

log = logging.getLogger(__name__)

GRANT = "memory"
#: Goes up when an older build could no longer read what this one sends.
WIRE = 1
#: How often it is looked whether something was written here, and how much of the time that may take.
TICK_S, SHARE = 2.0, 0.1
#: Copies that differ although nothing is left to read are read from the start at most this often.
AGAIN_S = 600.0
CALL_S = 20.0
ANSWER_MAX = 64 * 1024 * 1024
PAGES_MAX = 200  # of one pass
KEPT_SHOWN = 100
FOUND_MAX = 5  # folders named for an offer
LOOKED_AT = 200  # folders asked for their first commit at most

_ENDED: tuple[BothState, ...] = ("declined", "ended")


def first_commit(folder: Path) -> str | None:
    """The first commit of a folder's main line, by which two copies of one repository know each other."""
    out = reader.git(folder, "rev-list", "--max-parents=0", "--first-parent", "HEAD")
    lines = out.split() if out else []
    return lines[-1] if lines else None


def digest_of(way: BothWay) -> str:
    return hashlib.sha256(json.dumps(way, sort_keys=True).encode()).hexdigest()


class Both:
    def __init__(self) -> None:
        self._daemon: Daemon | None = None
        self._host: PeerHost | None = None
        self._versions: Versions | None = None
        self._pass = threading.RLock()  # one pass at a time, and no act of the person's in the middle of one
        self._lock = threading.Lock()  # guards what follows
        self._offers: dict[tuple[str, str], BothOffer] = {}
        self._builds: dict[str, int] = {}  # what each computer's Athena speaks; 0: she does not know this
        self._settled: set[tuple[str, str]] = set()  # looked at once since the start
        self._again: dict[tuple[str, str], float] = {}
        self._asked: set[tuple[str, str]] = set()  # what was asked to be read now
        self._wrote = -1
        self._next_scan = 0.0
        self._thread: threading.Thread | None = None
        self._closed = threading.Event()
        self._inbox: queue.Queue[dict[str, Any]] | None = None

    # --- the daemon's life ----------------------------------------------------------------------------

    def bind(self, daemon: Daemon) -> None:
        """Without other devices (`--no-peer`) this is all there is: what is on another computer too waits,
        since nobody can say who is in charge."""
        self._daemon = daemon

    def join(self, host: PeerHost, daemon: Daemon) -> None:
        self._daemon, self._host = daemon, host
        self._versions = Versions(daemon, host.identity.identity.device_id)
        host.on_start.append(self.start)
        host.on_close.append(self.close)
        host.on_trust.append(self._trust)

    def start(self) -> None:
        if self._thread is None and self._host is not None:
            self._inbox = self._host.bus.subscribe()
            self._thread = threading.Thread(target=self._run, name="both", daemon=True)
            self._thread.start()

    def close(self) -> None:
        self._closed.set()
        self._wake()
        if self._thread is not None and self._thread is not threading.current_thread():
            self._thread.join(timeout=10.0)

    def _wake(self) -> None:
        if self._inbox is not None:
            with contextlib.suppress(queue.Full):
                self._inbox.put_nowait({"kind": "__look__"})

    def _need(self) -> tuple[Daemon, PeerHost, Versions]:
        if self._daemon is None or self._host is None or self._versions is None:
            raise ApiError("bad_request", said("both.off"))
        return self._daemon, self._host, self._versions

    # --- what the rest of the daemon asks -------------------------------------------------------------

    def is_on(self, space_id: str) -> bool:
        daemon = self._daemon
        return daemon is not None and bool(
            daemon.store.query("SELECT 1 FROM both_projects WHERE space_id = ?", (space_id,))
        )

    def count(self) -> int:
        """The projects here that are on another computer too, and not closed: they are kept in step."""
        daemon = self._daemon
        if daemon is None or self._host is None:
            return 0
        rows = daemon.store.query(
            "SELECT COUNT(DISTINCT p.space_id) AS n FROM both_projects p JOIN spaces s ON s.id = p.space_id"
            " JOIN both_devices d ON d.space_id = p.space_id"
            " WHERE COALESCE(s.phase, '') != 'closed' AND d.state NOT IN ('offered', 'declined', 'ended')"
        )
        return int(rows[0]["n"])

    def acts(self, space_id: str) -> bool:
        """Whether this computer does what nobody asked for by hand in this project."""
        daemon = self._daemon
        if daemon is None:
            return True
        rows = daemon.store.query("SELECT charge FROM both_projects WHERE space_id = ?", (space_id,))
        if not rows:
            return True
        if self._versions is None or rows[0]["charge"] != self._versions.me:
            return False
        with self._lock:
            return all((space_id, r["device"]) in self._settled for r in self._devices(space_id, live=True))

    def charge_of(self, space_id: str) -> tuple[str, str] | None:
        """The computer in charge, by id and name; None for a project that is only here."""
        if self._daemon is None:
            return None
        rows = self._daemon.store.query("SELECT charge FROM both_projects WHERE space_id = ?", (space_id,))
        return (rows[0]["charge"], self.name_of(rows[0]["charge"])) if rows else None

    def name_of(self, device: str) -> str:
        if self._host is None:
            return device
        own = self._host.identity.identity
        if device == own.device_id:
            return own.name
        return next((r.name for r in self._host.registry.rows() if r.peer_id == device), device)

    # --- the person's acts ----------------------------------------------------------------------------

    def view(self, space_id: str) -> BothView:
        daemon, host, versions = self._need()
        daemon.spaces.get(space_id)
        on = self.is_on(space_id)
        rows = self._devices(space_id)
        out: BothView = {
            "space_id": space_id,
            "on": on,
            "devices": [],
            "others": [],
            "here": versions.me,
            "kept": int(
                daemon.store.query("SELECT COUNT(*) AS n FROM both_kept WHERE space_id = ?", (space_id,))[0][
                    "n"
                ]
            ),
        }
        for r in rows:
            one: BothDevice = {"device": r["device"], "name": self.name_of(r["device"]), "state": r["state"]}
            if r["heard"]:
                one["heard"] = r["heard"]
            out["devices"].append(one)
        has = {r["device"] for r in rows if r["state"] not in _ENDED}
        for row in host.registry.rows():
            if row.kind != "pc" or row.peer_id in has:
                continue
            other: BothCandidate = {"device": row.peer_id, "name": row.name}
            if (why := self._cannot_there(row)) is not None:
                other["reason"], other["reason_code"] = why.text, why.code
            out["others"].append(other)
        if (charge := self.charge_of(space_id)) is not None:
            out["charge"], out["charge_name"] = charge
        if on and openwork.began(daemon, space_id) and openwork.folder_of(daemon, space_id) is None:
            out["folder_missing"] = True
        if (not_so := self._cannot(space_id)) is not None:
            out["reason"], out["reason_code"] = not_so.text, not_so.code
        return out

    def _cannot(self, space_id: str) -> Said | None:
        daemon, _, _ = self._need()
        if daemon.spaces.is_need(space_id) or daemon.spaces.is_talk(space_id):
            return said("both.not_kept")
        if daemon.spaces.phase(space_id) == "closed":
            return said("both.closed")
        if daemon.store.query("SELECT 1 FROM people_projects WHERE space_id = ?", (space_id,)):
            return said("both.shared")
        return None

    def _cannot_there(self, row: PeerRow) -> Said | None:
        if GRANT not in row.grants:
            return said("both.no_memory", device=row.name)
        with self._lock:
            speaks = self._builds.get(row.peer_id)
        if speaks is None:
            return said("both.not_known", device=row.name)
        return said("both.older", device=row.name) if speaks != WIRE else None

    def offer(self, space_id: str, device: Any) -> BothView:
        daemon, host, versions = self._need()
        daemon.spaces.get(space_id)
        row = next((r for r in host.registry.rows() if r.peer_id == device and r.kind == "pc"), None)
        if row is None:
            raise ApiError("bad_request", said("both.no_device"))
        if (why := self._cannot(space_id)) is not None:
            raise ApiError("bad_request", why)
        folder = openwork.folder_of(daemon, space_id)
        repo = first_commit(folder) if folder is not None else None
        with self._pass:
            self._look_offers(row.peer_id)  # what is known of it may be from before it was updated
            if (why := self._cannot_there(row)) is not None:
                raise ApiError("bad_request", why)
            with daemon.store.tx() as db:
                db.execute(
                    "INSERT OR IGNORE INTO both_projects(space_id, charge, created) VALUES (?,?,?)",
                    (space_id, versions.me, now_iso()),
                )
                self._put_device(db, space_id, row.peer_id, "offered")
                if repo is not None:
                    openwork.began_with(daemon, space_id, repo)
            versions.scan(space_id)
        self._tell(space_id)
        self._call(row.peer_id, "POST", "/peer/both/look", {"space_id": space_id})
        return self.view(space_id)

    def offers(self, *, look: bool = False) -> BothOffers:
        _, host, _ = self._need()
        if look:
            with self._pass:
                for row in host.registry.rows():
                    if row.kind == "pc":
                        self._look_offers(row.peer_id)
        with self._lock:
            found = [cast("BothOffer", dict(one)) for one in self._offers.values()]
        if look:
            for one in found:
                if "repo" in one:
                    one["found"] = self._folders(one)
        return {"offers": sorted(found, key=lambda o: (o["name"], o["device"]))}

    def _folders(self, offer: BothOffer) -> list[str]:
        """Folders here that began with the same commit: those beside the projects she knows and beside her
        own checkout, the one of the same name first."""
        daemon, _, _ = self._need()
        known = [
            Path(r["folder"]) for r in daemon.store.query("SELECT folder FROM open_projects") if r["folder"]
        ]
        root = Path(__file__).resolve().parents[3]
        near = dict.fromkeys(p.parent for p in [*known, *([root] if (root / ".git").exists() else [])])
        there: list[Path] = []
        for parent in near:
            with contextlib.suppress(OSError):
                there += [p for p in parent.iterdir() if (p / ".git").is_dir()]
        there.sort(key=lambda p: (p.name.lower() != offer.get("folder_name", "").lower(), str(p)))
        out: list[str] = []
        for folder in dict.fromkeys(there[:LOOKED_AT]):
            if first_commit(folder) == offer.get("repo") and openwork.project_of(daemon, folder) is None:
                out.append(str(folder))
                if len(out) == FOUND_MAX:
                    break
        return out

    def take_offer(self, space_id: str, device: Any, path: Any, way: Any) -> BothView:
        """The person's yes on this computer."""
        from athena.buildup import adopt  # here: it is built on the daemon

        daemon, _, versions = self._need()
        with self._pass:
            if isinstance(device, str):
                self._look_offers(device)
            with self._lock:
                offer = self._offers.get((space_id, device))
            if offer is None:
                raise ApiError("bad_request", said("both.no_offer"))
            if self._shares(space_id, offer["device"]):
                raise ApiError("bad_request", said("both.here_already"))
            if way is not None and ("way" not in offer or way != offer["digest"]):
                raise ApiError("bad_request", said("both.stale"))
            folder = self._folder(offer.get("repo"), offer["device_name"], path) if path else None
            if folder is not None and (has := openwork.project_of(daemon, folder)) not in (None, space_id):
                assert has is not None
                raise adopt.taken(daemon, has)
            first = not self._devices(space_id, live=True)  # no other computer has it with this one now
            with daemon.store.tx() as db:
                if first:
                    self._forget(space_id)
                if not daemon.spaces.exists(space_id):  # one that was on both before comes together again
                    daemon.spaces.receive(space_id, offer["name"], offer["brief"], open_ended="way" in offer)
                db.execute(
                    "INSERT OR IGNORE INTO both_projects(space_id, charge, created) VALUES (?,?,?)",
                    (space_id, device, now_iso()),
                )
                self._put_device(db, space_id, device, "catching_up")
                if folder is not None:
                    openwork.point_at(daemon, space_id, folder)
                if way is not None and "way" in offer:
                    openwork.agree_way(daemon, space_id, offer["way"])
                versions.scan(space_id, yields=first)
            with self._lock:
                self._offers.pop((space_id, device), None)
                self._asked.add((space_id, device))
        self._wake()
        self._tell(space_id)
        self._tell(None)
        return self.view(space_id)

    def _folder(self, repo: str | None, device_name: str, path: Any) -> Path:
        from athena.buildup import adopt  # here: it is built on the daemon

        daemon, _, _ = self._need()
        if repo is None:
            raise ApiError("bad_request", said("both.no_folder_there", device=device_name))
        folder = adopt.folder(daemon, path)
        if first_commit(folder) != repo:
            raise ApiError("bad_request", said("both.other_repo"))
        return folder

    def point(self, space_id: str, path: Any) -> BothView:
        """The project's folder on this computer, named or changed later."""
        from athena.buildup import adopt  # here: it is built on the daemon

        daemon, _, _ = self._need()
        if not self.is_on(space_id):
            raise ApiError("bad_request", said("both.not_on"))
        repo = openwork.began(daemon, space_id)
        if repo is None:
            raise ApiError("bad_request", said("both.no_folder"))
        folder = adopt.folder(daemon, path)
        if (has := openwork.project_of(daemon, folder)) is not None and has != space_id:
            raise adopt.taken(daemon, has)
        if first_commit(folder) != repo:
            raise ApiError("bad_request", said("both.other_repo"))
        openwork.point_at(daemon, space_id, folder)
        self._tell(space_id)
        return self.view(space_id)

    def decline(self, space_id: str, device: Any) -> BothOffers:
        with self._pass, self._lock:
            known = self._offers.get((space_id, device))
        if known is None:
            raise ApiError("bad_request", said("both.no_offer"))
        answer = self._call(device, "POST", "/peer/both/answer", {"space_id": space_id, "answer": "declined"})
        if answer.status != 200:  # it is offered still, and is shown again
            raise ApiError("bad_request", said("both.not_reached", device=known["device_name"]))
        with self._lock:
            self._offers.pop((space_id, device), None)
        self._tell(None)
        return self.offers()

    def take_charge(self, space_id: str) -> BothView:
        daemon, _, versions = self._need()
        if not self.is_on(space_id):
            raise ApiError("bad_request", said("both.not_on"))
        with self._pass:
            daemon.store.run(
                "UPDATE both_projects SET charge = ? WHERE space_id = ?", (versions.me, space_id)
            )
            versions.scan(space_id)
        self._tell(space_id)
        self._nudge(space_id)
        return self.view(space_id)

    def stop(self, space_id: str) -> BothView:
        """This computer keeps its copy for itself; the others keep theirs."""
        daemon, _, _ = self._need()
        daemon.spaces.get(space_id)
        with self._pass:
            devices = [r["device"] for r in self._devices(space_id, live=True)]
            self._forget(space_id)
        for device in devices:  # one that is away hears it when it asks
            self._call(device, "POST", "/peer/both/answer", {"space_id": space_id, "answer": "ended"})
        self._tell(space_id)
        return self.view(space_id)

    def _forget(self, space_id: str) -> None:
        daemon, _, _ = self._need()
        with daemon.store.tx() as db:
            for table in ("both_projects", "both_devices", "both_items"):
                db.execute(f"DELETE FROM {table} WHERE space_id = ?", (space_id,))

    def kept(self, space_id: str) -> BothKeptList:
        daemon, _, versions = self._need()
        daemon.spaces.get(space_id)
        out: BothKeptList = {"kept": []}
        for r in daemon.store.query(
            "SELECT * FROM both_kept WHERE space_id = ? ORDER BY at DESC, id LIMIT ?", (space_id, KEPT_SHOWN)
        ):
            part = versions.parts.get(r["kind"])
            title, text = part.words(json.loads(r["body"])) if part is not None else ("", "")
            out["kept"].append(
                {
                    "id": r["id"],
                    "what": r["kind"],
                    "title": title,
                    "text": text,
                    "device_name": self.name_of(r["device"]),
                    "at": r["at"],
                }
            )
        return out

    # --- rows -----------------------------------------------------------------------------------------

    def _shares(self, space_id: str, device: str) -> bool:
        """Whether that computer and this one have the project together now."""
        return any(r["device"] == device for r in self._devices(space_id, live=True))

    def _devices(self, space_id: str, *, live: bool = False) -> list[sqlite3.Row]:
        assert self._daemon is not None
        rows = self._daemon.store.query(
            "SELECT * FROM both_devices WHERE space_id = ? ORDER BY device", (space_id,)
        )
        return [r for r in rows if r["state"] not in (*_ENDED, "offered")] if live else rows

    @staticmethod
    def _put_device(db: sqlite3.Connection, space_id: str, device: str, state: BothState) -> None:
        """A computer the project is offered to, or taken from: read from the start."""
        db.execute(
            "INSERT OR REPLACE INTO both_devices(space_id, device, state, cursor) VALUES (?,?,?,0)",
            (space_id, device, state),
        )

    def _stands(self, space_id: str, device: str, state: BothState, *, heard: bool = False) -> None:
        assert self._daemon is not None
        moved = self._daemon.store.run(
            "UPDATE both_devices SET state = ? WHERE space_id = ? AND device = ? AND state != ?",
            (state, space_id, device, state),
        )
        if heard:
            self._daemon.store.run(
                "UPDATE both_devices SET heard = ? WHERE space_id = ? AND device = ?",
                (now_iso(), space_id, device),
            )
        if moved:
            self._tell(space_id)

    def _gone_there(self, space_id: str, device: str, state: BothState) -> None:
        """The other computer has no part in it any more. Was it in charge, and is nobody else left, this one
        is."""
        daemon, _, versions = self._need()
        self._stands(space_id, device, state)
        charge = self.charge_of(space_id)
        alone = charge is not None and charge[0] == device and not self._devices(space_id, live=True)
        if state == "ended" and alone:
            daemon.store.run(
                "UPDATE both_projects SET charge = ? WHERE space_id = ?", (versions.me, space_id)
            )

    def _trust(self) -> None:
        """Which computers are connected changed: offers of one that is not any more are gone."""
        if self._host is None:
            return
        have = {r.peer_id for r in self._host.registry.rows()}
        with self._lock:
            self._offers = {k: v for k, v in self._offers.items() if k[1] in have}
            self._builds = {k: v for k, v in self._builds.items() if k in have}

    def _tell(self, space_id: str | None) -> None:
        daemon, _, _ = self._need()
        if space_id is None:
            daemon.events.publish({"type": "both_changed"})
            return
        daemon.events.publish({"type": "both_changed", "space_id": space_id})

    # --- the loop -------------------------------------------------------------------------------------

    def _run(self) -> None:
        assert self._inbox is not None and self._host is not None
        due = 0.0
        try:
            while not self._closed.is_set():
                with contextlib.suppress(queue.Empty):
                    if self._inbox.get(timeout=TICK_S).get("kind") == "__closed__":
                        return
                if self._closed.is_set():
                    return
                try:
                    if self._changed():
                        self._scan_all()
                    if time.monotonic() >= due:
                        self.look_all()
                        assert self._daemon is not None
                        due = time.monotonic() + self._daemon.usage.params.number("both_look_s")
                    else:
                        self._looks()
                except Exception as e:  # a pass's fault never ends the loop
                    log.warning("projects on several computers were not looked at (%s)", type(e).__name__)
        finally:
            self._host.bus.unsubscribe(self._inbox)

    def _changed(self) -> bool:
        """Whether anything was written since the last scan, asked of the database: no part has to tell."""
        assert self._daemon is not None
        return time.monotonic() >= self._next_scan and self._daemon.store.written() != self._wrote

    def _scan_all(self) -> None:
        daemon, _, versions = self._need()
        began = time.monotonic()
        for r in daemon.store.query("SELECT space_id FROM both_projects"):
            if daemon.spaces.phase(r["space_id"]) == "closed":  # a close that was cut off (`retention.close`)
                self.stop(r["space_id"])
                continue
            if versions.scan(r["space_id"]):
                self._nudge(r["space_id"])
        self._wrote = daemon.store.written()
        self._next_scan = time.monotonic() + (time.monotonic() - began) / SHARE

    def _nudge(self, space_id: str) -> None:
        for r in self._devices(space_id, live=True):
            if r["state"] not in ("away", "refused"):  # one that comes back is read at the next look
                self._call(r["device"], "POST", "/peer/both/look", {"space_id": space_id})

    def look_all(self) -> None:
        """One look at every other computer: what it offers, and each project that is on both."""
        daemon, host, _ = self._need()
        with self._pass:
            for row in host.registry.rows():
                if row.kind == "pc" and GRANT in row.grants:
                    self._look_offers(row.peer_id)
        for r in daemon.store.query("SELECT space_id, device FROM both_devices"):
            if self._closed.is_set():
                return
            self.pull(r["space_id"], r["device"])

    def _looks(self) -> None:
        with self._lock:
            asked, self._asked = self._asked, set()
        for space_id, device in asked:
            if not space_id:
                with self._pass:
                    self._look_offers(device)
            else:
                self.pull(space_id, device)

    def _look_offers(self, device: str) -> None:
        answer = self._call(device, "GET", "/peer/both")
        if answer.status == 404:
            self._speaks(device, 0)
            return
        raw = answer.body.get("projects")
        if answer.status != 200 or not isinstance(raw, list):
            return
        assert self._daemon is not None
        speaks = answer.body.get("wire")
        found: dict[tuple[str, str], BothOffer] = {}
        for one in raw if speaks == WIRE else ():
            offer = self._offer_of(one, device)
            if offer is not None and not self._shares(offer["space_id"], device):
                found[(offer["space_id"], device)] = offer
        self._speaks(device, speaks if isinstance(speaks, int) else 0)
        with self._lock:
            before = {k: v for k, v in self._offers.items() if k[1] == device}
            self._offers = {**{k: v for k, v in self._offers.items() if k[1] != device}, **found}
        if before != found:
            self._tell(None)

    def _speaks(self, device: str, wire: int) -> None:
        """What another computer's Athena can read; the windows hear when that is news."""
        with self._lock:
            before, self._builds[device] = self._builds.get(device), wire
        if before != wire:
            self._tell(None)

    def _offer_of(self, raw: Any, device: str) -> BothOffer | None:
        """An offer as it came, typed again. None when it does not read."""
        if not isinstance(raw, dict):
            return None
        words = [raw.get(k) for k in ("space_id", "name", "brief")]
        if not all(isinstance(w, str) for w in words) or not SPACE_ID.fullmatch(str(words[0])):
            return None
        out: BothOffer = {
            "space_id": str(words[0]),
            "device": device,
            "device_name": self.name_of(device),
            "name": str(words[1]),
            "brief": str(words[2]),
            "digest": "",
        }
        if isinstance(raw.get("repo"), str) and isinstance(raw.get("folder_name"), str):
            out["repo"], out["folder_name"] = raw["repo"], raw["folder_name"]
        if raw.get("way") is not None:
            way = openwork.way_of(raw["way"])
            if way is None:
                return None
            out["way"], out["digest"] = way, digest_of(way)
        return out

    # --- one project, one computer --------------------------------------------------------------------

    def pull(self, space_id: str, device: str) -> BothState | None:
        """Reads what another computer has that is not here. None when there is nothing to read it for."""
        daemon, _, versions = self._need()
        with self._pass:
            rows = [r for r in self._devices(space_id, live=True) if r["device"] == device]
            if not rows or not daemon.spaces.exists(space_id):
                return None
            try:
                state = self._read(versions, space_id, device, int(rows[0]["cursor"]))
            except WrongClock:
                state = "clock"
            if state in _ENDED:
                self._gone_there(space_id, device, state)
            else:
                self._stands(space_id, device, state, heard=state == "in_step")
                if state == "in_step" != rows[0]["state"]:  # the other one may have looked too early to know
                    self._call(device, "POST", "/peer/both/look", {"space_id": space_id})
            with self._lock:
                self._settled.add((space_id, device))
            return state

    def _read(self, versions: Versions, space_id: str, device: str, since: int) -> BothState:
        daemon, _, _ = self._need()
        changed = unfit = False
        digest = ""
        try:
            for _ in range(PAGES_MAX):
                answer = self._call(
                    device, "POST", "/peer/both/items", {"space_id": space_id, "since": since}
                )
                if answer.status == 404:
                    return "ended"
                if answer.status in (401, 403):
                    return "refused"
                body = answer.body
                if answer.status != 200 or body.get("wire") != WIRE or type(body.get("next")) is not int:
                    return "away"
                for raw in body["items"]:
                    if self._closed.is_set():
                        return "catching_up"
                    try:
                        item = item_of(raw)
                        if not self._bytes(versions, space_id, device, item):
                            return "catching_up"  # the bytes did not come: from here again at the next look
                        changed = versions.take(space_id, item) or changed
                    except (Unfit, ValueError) as e:
                        unfit = True
                        log.warning("a thing from another computer was left out (%s)", e)
                since, digest = body["next"], str(body.get("digest", ""))
                daemon.store.run(
                    "UPDATE both_devices SET cursor = ? WHERE space_id = ? AND device = ?",
                    (since, space_id, device),
                )
                if body.get("more") is not True:
                    break
            else:
                return "catching_up"
        finally:
            if changed:
                daemon.events.publish({"type": "space_changed", "space_id": space_id})
                daemon.events.publish({"type": "memory_changed", "space_id": space_id})
        versions.scan(space_id)  # what was changed here meanwhile is a difference
        if versions.digest(space_id) == digest:
            return "in_step"
        # It lacks what is here, which it hears of now; or something was lost on the way, and it is read
        # again.
        key, now = (space_id, device), time.monotonic()
        if not changed and not unfit and now >= self._again.get(key, 0.0):
            self._again[key] = now + AGAIN_S
            daemon.store.run(
                "UPDATE both_devices SET cursor = 0 WHERE space_id = ? AND device = ?", (space_id, device)
            )
        self._call(device, "POST", "/peer/both/look", {"space_id": space_id})
        return "catching_up"

    def _bytes(self, versions: Versions, space_id: str, device: str, item: Item) -> bool:
        """The bytes a thing stands for are here before it is. False when they did not come."""
        part = versions.parts.get(item.kind)
        needs = part.bytes_of(item.body) if part is not None and item.body is not None else None
        if needs is None or not versions.wants(space_id, item):
            return True
        daemon, host, _ = self._need()
        dest = daemon.files.incoming(space_id) / needs.sha256
        target = dest.parent.parent / needs.sha256
        if target.exists():
            return True
        url, token = host.keys.url(device), host.keys.token(device)
        if not url or not token:
            return False
        path = f"/peer/both/file?space={quote(space_id)}&sha={quote(needs.sha256)}"
        got = fetch_file(url, path, dest, token=token, cap=needs.size)
        if got.status == 404:
            raise Unfit("its bytes are not there")
        if got.status != 200 or got.failure:
            return False
        with dest.open("rb") as f:
            whole = hashlib.file_digest(f, "sha256").hexdigest() == needs.sha256
        if not whole:
            dest.unlink(missing_ok=True)
            return False
        dest.replace(target)
        return True

    def _call(self, device: str, method: str, path: str, body: dict[str, Any] | None = None) -> CallResult:
        _, host, _ = self._need()
        url = host.keys.url(device)
        token = host.keys.token(device) if url else None
        if not url or not token:
            return CallResult(401, {}, "no key")
        return call(url, method, path, body, token=token, timeout=CALL_S, max_answer=ANSWER_MAX)

    # --- what the others ask --------------------------------------------------------------------------

    def _with(self, request: PeerRequest, space_id: Any) -> sqlite3.Row | None:
        """The row of the asking computer in a project that is on both, or was offered to it."""
        if not isinstance(space_id, str):
            return None
        rows = [r for r in self._devices(space_id) if r["device"] == peer_of(request).peer_id]
        return rows[0] if rows and rows[0]["state"] not in _ENDED else None

    def _serve_offers(self, request: PeerRequest) -> Reply:
        daemon, _, _ = self._need()
        out: list[dict[str, Any]] = []
        for r in daemon.store.query(
            "SELECT space_id FROM both_devices WHERE device = ? AND state = 'offered'",
            (peer_of(request).peer_id,),
        ):
            space = daemon.spaces.get(r["space_id"])
            one: dict[str, Any] = {"space_id": space["id"], "name": space["name"], "brief": space["brief"]}
            folder = openwork.folder_of(daemon, space["id"])
            if folder is not None and (repo := first_commit(folder)) is not None:
                one["repo"], one["folder_name"] = repo, folder.name
            if space.get("life") == "open":
                one["way"] = openwork.way(daemon, space["id"])
            out.append(one)
        return 200, {"wire": WIRE, "projects": out}

    def _serve_items(self, request: PeerRequest) -> Reply:
        _, _, versions = self._need()
        space_id, since = request.body.get("space_id"), request.body.get("since")
        row = self._with(request, space_id)
        if row is None:
            return peer_error(404, "not_on", "this project is not shared with that computer")
        if type(since) is not int or since < 0:
            return peer_error(400, "bad_request", "since is a place in the order")
        if row["state"] == "offered":  # it asks, so the person said yes there
            self._stands(row["space_id"], row["device"], "catching_up")
            with self._lock:
                self._asked.add((row["space_id"], row["device"]))
            self._wake()
        return 200, {"wire": WIRE, **versions.page(row["space_id"], since)}

    def _serve_file(self, request: PeerRequest) -> Reply | BinaryReply:
        daemon, _, _ = self._need()
        row = self._with(request, request.query.get("space"))
        found = (
            daemon.store.query(
                "SELECT id FROM files WHERE space_id = ? AND sha256 = ?",
                (row["space_id"], request.query.get("sha", "")),
            )
            if row is not None and row["state"] != "offered"
            else []
        )
        if row is None or not found:
            return peer_error(404, "not_found", "there is no such file")
        path = daemon.files.path(daemon.files.get(row["space_id"], found[0]["id"]))
        if not path.is_file():
            return peer_error(404, "not_found", "there is no such file")
        return BinaryReply(200, b"", "application/octet-stream", {"Cache-Control": "no-store"}, path=path)

    def _serve_look(self, request: PeerRequest) -> Reply:
        """Said of a project that is not here yet, it is about an offer."""
        space_id = request.body.get("space_id")
        row = self._with(request, space_id)
        with self._lock:
            self._asked.add((row["space_id"] if row is not None else "", peer_of(request).peer_id))
        self._wake()
        return 200, {"ok": True}

    def _serve_answer(self, request: PeerRequest) -> Reply:
        row = self._with(request, request.body.get("space_id"))
        answer = request.body.get("answer")
        if answer not in _ENDED:
            return peer_error(400, "bad_request", "answer is declined or ended")
        if row is not None:
            self._gone_there(row["space_id"], row["device"], cast("BothState", answer))
        return 200, {"ok": True}

    def peer_routes(self) -> list[PeerRoute]:
        return [
            PeerRoute("GET", "/peer/both", self._serve_offers, grant=GRANT),
            PeerRoute("POST", "/peer/both/items", self._serve_items, grant=GRANT),
            PeerRoute("GET", "/peer/both/file", self._serve_file, grant=GRANT),
            PeerRoute("POST", "/peer/both/look", self._serve_look, grant=GRANT),
            PeerRoute("POST", "/peer/both/answer", self._serve_answer, grant=GRANT),
        ]
