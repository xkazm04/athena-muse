"""Envelopes delivered straight to the people they are for, over the overlay (ADR 0066).

A bundle file is the transport every pair of people has. When two people's computers already share an
overlay, the outbox is also delivered directly, through the peer listener, as a bonus:

- **The inbox.** One route on the peer listener, ``POST /people/inbox``, whose body is one envelope as
  its author signed it. It is address-gated like every peer route (the overlay, or loopback on a
  listener built with ``admit_loopback``, which only the tests are), and it needs no device token and
  no device grant: a person is not a device, and the envelope's signature is the authentication,
  checked by the one door (``inbound.receive``). The body is read before any answer, up to
  ``ENVELOPE_MAX_BYTES``; a larger one is read and dropped (bounded, as every peer body is) and
  answered ``too_large``. It answers ``{ok: true, result}`` (``InboxAnswer``) or the ``Refusal``. An
  invitation is never taken here (it is read in the app, from a file), and a computer that shares
  nothing gives every envelope the same refusal without asking for its key.
- **The deliverer.** Every :data:`EVERY_S` and whenever a row is filed (a nudge), each ``waiting``
  outbox row is posted, in the order filed, to its recipient's ``reach``, the ``host:port`` they gave
  with their invitation or their yes, when it is an overlay address (``peer/classify.py``; loopback
  only on a test listener), with a :data:`TIMEOUT_S` timeout. ``200``: ``delivered``. A refusal: the
  far side said no, ``refused`` with its error kept. No answer (or anything that is not one of the
  two): the row stays ``waiting`` with why in ``error``, reads ``unreachable``, and the rest for that
  person waits behind it, so their door never sees a later envelope first; a bundle still carries it.
  It starts and stops with the peer host (``on_start``/``on_close``), and never in a daemon without a
  data folder.
- **The listener stays up** while this daemon waits on someone over the overlay
  (``PeerHost.listen_for_people``): an invitation out and unused, a yes waiting for its welcome, or a
  shared project it is still in with someone else who gave an address.
"""

from __future__ import annotations

import threading
import weakref
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, cast, get_args
from urllib.parse import urlsplit

from athena import clock
from athena.contracts import InboxAnswer
from athena.peer.classify import peer_class
from athena.peer.client import CallResult, call
from athena.peer.listener import PeerRequest, PeerRoute, Reply, log
from athena.people import envelope, inbound, members, outbox
from athena.people.wire import ENVELOPE_MAX_BYTES, Refusal, RefusalError
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.peer.listener import PeerHost

INBOX_PATH = "/people/inbox"
EVERY_S = 60.0
TIMEOUT_S = 5.0
REFUSAL_ERRORS: frozenset[str] = frozenset(get_args(RefusalError))


# --- the inbox -----------------------------------------------------------------------------------------


def inbox(daemon: Daemon, request: PeerRequest) -> Reply:
    """One envelope through the door; its signature is the only authentication. It takes envelopes only
    from people this computer already deals with: an invitation is read in the app, never pushed here,
    and with nothing shared every envelope gets the same refusal (the key is not even asked for)."""
    body = request.body
    if body.get("type") == "invite" or not _shares_anything(daemon.store):
        return _refused(envelope.refuse("unknown_member"))
    got = inbound.receive(daemon.store, inbound.Ctx(daemon, members.keys_for(daemon)), body)
    if isinstance(got, inbound.ReceiveResult):
        return 200, dict(InboxAnswer(ok=True, result=got.status))
    return _refused(got)


def _refused(refusal: Refusal) -> Reply:
    return envelope.STATUS[refusal["error"]], dict(refusal)


def too_large() -> Reply:
    return _refused(envelope.refuse("too_large"))


def _shares_anything(store: Store) -> bool:
    """A shared project, or an invitation this computer was given."""
    return bool(store.query("SELECT 1 FROM people_projects UNION ALL SELECT 1 FROM people_offers LIMIT 1"))


# --- where each person is reached --------------------------------------------------------------------


def reach_of(store: Store, share_id: str, to_fp: str) -> str | None:
    """The address ``to_fp`` gave in this share (their yes, or the owner's invitation), or None."""
    found = members.member(store, share_id, to_fp)
    if found is not None and found["reach"]:
        return str(found["reach"])
    offer = members.offer_row(store, share_id, to_fp)  # before the welcome: the owner's invitation
    if offer is not None and offer["reach"]:
        return str(offer["reach"])
    return None


def url_of(reach: str, *, admit_loopback: bool = False) -> str | None:
    """``http://host:port`` for a reach on the overlay (loopback only for a test listener), else None:
    nothing is ever sent to an address on a home network or the internet."""
    try:
        parts = urlsplit("http://" + reach)
        port = parts.port
    except ValueError:
        return None
    address = parts.hostname
    if not address or port is None:
        return None
    klass = peer_class(address)
    if not (klass == "overlay" or (klass == "loopback" and admit_loopback)):
        return None
    return f"http://{f'[{address}]' if ':' in address else address}:{port}"


def my_reach(daemon: Daemon) -> str | None:
    """Where this computer takes envelopes, given with an invitation or a yes: its overlay address and
    the listener's port, while the overlay is up; None otherwise (bundles only)."""
    host = daemon.peers
    if host is None or daemon.data_dir is None:
        return None
    found = host.overlay()
    if found.state != "up" or not found.address:
        return None
    bound = host.bound
    port = bound[1] if bound is not None else host.port
    if not port:
        return None
    address = found.address
    return f"[{address}]:{port}" if ":" in address else f"{address}:{port}"


def expecting(daemon: Daemon) -> bool:
    """Whether envelopes may come to this computer over the overlay now: an invitation out and unused,
    a yes waiting for its welcome, or a shared project this side is still in with someone else who gave
    an address."""
    store = daemon.store
    if not _shares_anything(store):
        return False  # nothing shared: the key is not even asked for
    me = members.keys_for(daemon).fingerprint
    return bool(
        store.query(
            "SELECT 1 FROM people_invites WHERE used IS NULL AND expires > ? "
            "UNION ALL SELECT 1 FROM people_offers o WHERE o.answered IS NOT NULL AND o.reach IS NOT NULL "
            "AND o.share_id NOT IN (SELECT share_id FROM people_projects) "
            "UNION ALL SELECT 1 FROM people_members m JOIN people_members mine ON mine.share_id = m.share_id "
            "AND mine.fp = ? AND mine.state IN ('active', 'pending') "
            "WHERE m.fp != ? AND m.reach IS NOT NULL AND m.state IN ('active', 'pending') LIMIT 1",
            (clock.now_iso(), me, me),
        )
    )


# --- the deliverer ---------------------------------------------------------------------------------------


@dataclass
class Pass:
    """What one round did."""

    delivered: int = 0
    refused: int = 0
    unreachable: int = 0


def verdict(answer: CallResult) -> tuple[str, str | None]:
    """``delivered``, ``refused`` with the far side's refusal word, or ``unreachable`` with why."""
    body: dict[str, Any] = answer.body
    if answer.status == 200 and body.get("ok") is True:
        return "delivered", None
    if answer.reached and body.get("ok") is False and body.get("error") in REFUSAL_ERRORS:
        return "refused", str(body["error"])
    if not answer.reached:
        return "unreachable", answer.failure or "no answer"
    return "unreachable", f"answered {answer.status}"


class Deliverer:
    """Posts what waits in the outbox to each person's inbox, one round at a time."""

    def __init__(self, host: PeerHost, daemon: Daemon, *, every_s: float = EVERY_S) -> None:
        self.host = host
        self.daemon = daemon
        self.every_s = every_s
        self._wake = threading.Event()
        self._closed = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._thread is not None or self.daemon.data_dir is None:
            return
        outbox.on_enqueue(self.daemon.store, self.nudge)
        self._thread = threading.Thread(target=self._run, name="people-delivery", daemon=True)
        self._thread.start()

    def nudge(self) -> None:
        """A row was filed: go round now rather than at the next minute."""
        self._wake.set()

    def close(self, timeout: float = 10.0) -> None:
        """Stop after the envelope in hand (each try is bounded by its timeout), and wait for it."""
        self._closed.set()
        self._wake.set()
        outbox.on_enqueue(self.daemon.store, None)
        thread = self._thread
        if thread is not None and thread is not threading.current_thread():
            thread.join(timeout=timeout)

    def _run(self) -> None:
        while not self._closed.is_set():
            self._wake.clear()
            try:
                self.round()
            except Exception as exc:  # a round's bug must not end the deliverer
                log(f"people delivery raised {type(exc).__name__}")
            self._wake.wait(self.every_s)

    def round(self) -> Pass:
        """Each waiting row, in the order filed, to its recipient; one that finds nobody holds back the
        rest for that person in that share."""
        store = self.daemon.store
        done = Pass()
        rows = store.query(
            "SELECT envelope_id, share_id, to_fp FROM people_outbox WHERE state = 'waiting' ORDER BY rowid"
        )
        queues: dict[tuple[str, str], list[Any]] = {}
        for row in rows:
            queues.setdefault((str(row["share_id"]), str(row["to_fp"])), []).append(row)
        for (share_id, to_fp), queue in queues.items():
            reach = reach_of(store, share_id, to_fp)
            url = url_of(reach, admit_loopback=self.host.admit_loopback) if reach is not None else None
            if url is None:
                continue  # no address on the overlay: it travels in a bundle
            for row in queue:
                if self._closed.is_set():
                    return done
                env_id = str(row["envelope_id"])
                body = _waiting(store, env_id, to_fp)
                if body is None:  # its person was removed meanwhile, or a bundle took it
                    continue
                said, why = verdict(call(url, "POST", INBOX_PATH, raw=body, timeout=TIMEOUT_S))
                if said == "delivered":
                    outbox.mark(store, env_id, to_fp, "delivered")
                    done.delivered += 1
                elif said == "refused":
                    outbox.mark(store, env_id, to_fp, "refused", error=why)
                    done.refused += 1
                else:
                    outbox.failed(store, env_id, to_fp, cast(str, why))
                    done.unreachable += 1
                    break  # the rest for them waits behind it, in order
        return done


def _waiting(store: Store, envelope_id: str, to_fp: str) -> bytes | None:
    """The envelope as filed, read only when it is sent (a history can be large), while it still waits."""
    rows = store.query(
        "SELECT body FROM people_outbox WHERE envelope_id = ? AND to_fp = ? AND state = 'waiting'",
        (envelope_id, to_fp),
    )
    return str(rows[0]["body"]).encode("utf-8") if rows else None


_DELIVERERS: weakref.WeakKeyDictionary[Store, Deliverer] = weakref.WeakKeyDictionary()


def deliverer_of(daemon: Daemon) -> Deliverer | None:
    """The daemon's deliverer, when its peer host has one."""
    return _DELIVERERS.get(daemon.store)


def peer_routes(host: PeerHost, daemon: Daemon) -> list[PeerRoute]:
    """The inbox, and the deliverer that starts and stops with the host (with a data folder only); the
    host's listener is wanted while this daemon waits on someone over the overlay."""
    if daemon.data_dir is not None:
        deliverer = Deliverer(host, daemon)
        _DELIVERERS[daemon.store] = deliverer
        host.on_start.append(deliverer.start)
        host.on_close.append(deliverer.close)

    def listen() -> bool:
        try:
            return expecting(daemon)
        except Exception as exc:  # the listener's tick asks; a failure here keeps it down, never ends it
            log(f"people listening raised {type(exc).__name__}")
            return False

    host.listen_for_people = listen
    return [
        PeerRoute(
            "POST",
            INBOX_PATH,
            lambda request: inbox(daemon, request),
            open=True,
            max_body=ENVELOPE_MAX_BYTES,
            too_large=too_large(),
        )
    ]
