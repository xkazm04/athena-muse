"""Parcels carried straight between two people's computers, over the overlay (ADR 0066, ADR 0070).

A bundle file is the transport every pair of people has. When two people's computers already share an
overlay, the same parcels go directly, through the peer listener, as a bonus:

- **The inbox.** One route on the peer listener, ``POST /people/inbox``: ``{parcel}`` in, ``{ok, parcel}``
  back, so one round trip carries both ways. It is address-gated like every peer route (the overlay, or
  loopback on a listener built with ``admit_loopback``, which only the tests are). It needs no device
  token and no device grant: a person is not a device, and only someone the roster, a yes or an answered
  invitation proves gets anything but one same refusal. A computer that shares nothing refuses without
  asking for its key.
- **The deliverer.** Every :data:`EVERY_S`, and whenever something may be on its way out (a nudge), it
  publishes what was written and exchanges parcels with everyone it has news for, for as long as either
  side has more. It also asks everyone :data:`HELLO_S` after the last word, since the other side may have
  no way to reach this one. Someone who does not answer is tried again after a minute, then two, up to an
  hour apart (``links.failed``), and at once when they reach this side.
- **The listener stays up** while this daemon waits on someone over the overlay
  (``PeerHost.listen_for_people``).
"""

from __future__ import annotations

import threading
import weakref
from dataclasses import dataclass
from datetime import timedelta
from typing import TYPE_CHECKING, Any, get_args
from urllib.parse import urlsplit

from athena import clock
from athena.peer.classify import peer_class
from athena.peer.client import CallResult, call
from athena.peer.listener import PeerRequest, PeerRoute, Reply, log, peer_error
from athena.people import envelope, inbound, links, members, roster, streams, sync
from athena.people.envelope import BROKEN
from athena.people.keys import b64, unb64
from athena.people.wire import DIRECT_MAX_BYTES, Refusal, RefusalError
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.peer.listener import PeerHost

INBOX_PATH = "/people/inbox"
EVERY_S = 60.0
HELLO_S = 900.0
TIMEOUT_S = 30.0
#: A parcel as JSON: base64 of the sealed bytes, with room for one envelope past the measure.
BODY_MAX_BYTES = 8_000_000
ROUNDS_MAX = 5000  # parcels in one exchange: far past the largest file, an end to one that never ends
REFUSAL_ERRORS: frozenset[str] = frozenset(get_args(RefusalError))


# --- the inbox -----------------------------------------------------------------------------------------


def inbox(daemon: Daemon, request: PeerRequest) -> Reply:
    """One parcel through the door, and what this side has for its sender in return."""
    if not shares_anything(daemon.store):
        return _refused(envelope.refuse("unknown_member"))
    if roster.opened(daemon) is None:
        return peer_error(503, "unavailable")  # no refusal: they keep what they have and try again later
    try:
        sealed = unb64(request.body["parcel"])
    except (*BROKEN, AttributeError):
        return _refused(envelope.refuse("bad_signature", envelope.MALFORMED))
    got = inbound.receive(daemon, sealed)
    if got is None:  # sealed for someone else, or not a parcel
        return _refused(envelope.refuse("unknown_member"))
    if not isinstance(got, inbound.Received):
        return _refused(got)
    daemon.friends.met(daemon, got.sender)
    back = sync.compose(
        daemon, got.share_id, got.sender, DIRECT_MAX_BYTES, straight=True, reach=my_reach(daemon)
    )
    if back is None:
        return 200, {"ok": True}
    sync.went(daemon.store, back, straight=True)
    return 200, {"ok": True, "parcel": b64(back.sealed)}


def _refused(refusal: Refusal) -> Reply:
    return envelope.STATUS[refusal["error"]], dict(refusal)


def too_large() -> Reply:
    return _refused(envelope.refuse("too_large"))


def shares_anything(store: Store) -> bool:
    """A shared project, or an invitation this computer was given."""
    return bool(store.query("SELECT 1 FROM people_projects UNION ALL SELECT 1 FROM people_offers LIMIT 1"))


# --- where each person is reached --------------------------------------------------------------------


def reach_of(store: Store, share_id: str, to_fp: str) -> str | None:
    """The address ``to_fp`` last gave in this share, or the one in the invitation this install answered."""
    found = roster.member(store, share_id, to_fp)
    if found is not None and found["reach"]:
        return str(found["reach"])
    offer = members.answered_offer(store, share_id)
    if offer is not None and offer["owner_fp"] == to_fp:
        reach = members.invitation(offer).get("reach")
        return str(reach) if reach is not None else None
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
    """Whether parcels may come to this computer over the overlay now: an invitation out, unused, that
    said where this computer is, a yes waiting for its answer, or a shared project this side is still in
    with someone who gave an address."""
    store = daemon.store
    if not shares_anything(store):
        return False  # nothing shared: the key is not even asked for
    keys = roster.opened(daemon)
    if keys is None:
        return False  # what came could not be read
    if store.query(
        "SELECT 1 FROM people_invites WHERE used IS NULL AND expires > ? AND reach IS NOT NULL",
        (clock.now_iso(),),
    ):
        return True
    return any(
        reach_of(store, share_id, fp) is not None for share_id, fp in sync.people(store, keys.fingerprint)
    )


# --- the deliverer ---------------------------------------------------------------------------------------


@dataclass
class Pass:
    """What one round did."""

    exchanged: int = 0  # people reached
    parcels: int = 0
    refused: int = 0
    unreachable: int = 0


def verdict(answer: CallResult) -> tuple[bytes | None, str | None, bool]:
    """``(the parcel that came back, why it failed, whether that was a refusal)``."""
    body: dict[str, Any] = answer.body
    if answer.status == 200 and body.get("ok") is True:
        try:
            return (unb64(body["parcel"]) if "parcel" in body else b""), None, False
        except (*BROKEN, AttributeError):
            return None, "its answer could not be read", False
    if answer.reached and body.get("ok") is False and body.get("error") in REFUSAL_ERRORS:
        return None, str(body["error"]), True
    return None, answer.failure or f"answered {answer.status}", False


@dataclass(frozen=True)
class Trip:
    """One parcel there, and what came of it."""

    got: inbound.Received | None = None  # what they sent back, once it is proven theirs
    moved: bool = False  # something is different here or there now
    why: str | None = None  # why it did not get there
    refused: bool = False  # their Athena answered, and takes nothing from here


def trip(
    daemon: Daemon,
    share_id: str,
    fp: str,
    url: str,
    *,
    room: int = DIRECT_MAX_BYTES,
    timeout: float = TIMEOUT_S,
) -> Trip | None:
    """One parcel to somebody's address and what they answered; None with no key to seal it with. Whether
    their Athena was there goes to the friends (ADR 0118)."""
    store = daemon.store
    going = sync.compose(daemon, share_id, fp, room, straight=True, reach=my_reach(daemon))
    if going is None:
        return None
    body = b'{"parcel":"' + b64(going.sealed).encode("ascii") + b'"}'
    answer = call(url, "POST", INBOX_PATH, raw=body, timeout=timeout, max_answer=BODY_MAX_BYTES)
    back, why, no = verdict(answer)
    if back is None:
        if not no:
            daemon.friends.missed(daemon, fp)
        return Trip(why=why or "", refused=no)
    links.tried(store, share_id, fp)
    before = links.standing_mark(store, share_id, fp)
    sync.went(store, going, straight=True)
    got = inbound.receive(daemon, back) if back else None
    if not isinstance(got, inbound.Received):
        return Trip()
    daemon.friends.met(daemon, fp)
    moved = got.placed or got.grew or links.standing_mark(store, share_id, fp) != before
    return Trip(got, bool(moved))


class Deliverer:
    """Exchanges parcels with each person who can be reached, one at a time."""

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
        links.on_nudge(self.daemon.store, self.nudge)
        self._thread = threading.Thread(target=self._run, name="people-delivery", daemon=True)
        self._thread.start()

    def nudge(self) -> None:
        """Something may be on its way out: go round now rather than at the next minute."""
        self._wake.set()

    def close(self, timeout: float = 10.0) -> None:
        """Stop after the parcel in hand (each try is bounded by its timeout), and wait for it."""
        self._closed.set()
        self._wake.set()
        links.on_nudge(self.daemon.store, None)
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
        """Publish what was written, then exchange with everyone due."""
        store, done = self.daemon.store, Pass()
        if not shares_anything(store) or (keys := roster.opened(self.daemon)) is None:
            return done
        streams.publish_all(self.daemon)
        for share_id, fp in sync.people(store, keys.fingerprint):
            if self._closed.is_set():
                return done
            reach = reach_of(store, share_id, fp)
            url = url_of(reach, admit_loopback=self.host.admit_loopback) if reach is not None else None
            if url is not None and self._due(share_id, fp):  # no address: it travels in a bundle
                self.exchange(share_id, fp, url, done)
        return done

    def _due(self, share_id: str, fp: str) -> bool:
        link, now = links.link(self.daemon.store, share_id, fp), clock.now()
        later = clock.parse_iso(link.next_at) if link.next_at is not None else None
        if later is not None and later > now:
            return False
        if sync.has_news(self.daemon.store, share_id, fp):
            return True
        last = max((t for t in (link.tried, link.heard) if t is not None), default=None)
        when = clock.parse_iso(last) if last is not None else None
        return when is None or when + timedelta(seconds=HELLO_S) <= now

    def exchange(self, share_id: str, fp: str, url: str, done: Pass) -> None:
        """Parcels back and forth with one person for as long as either side has something new."""
        store = self.daemon.store
        for _ in range(ROUNDS_MAX):
            if self._closed.is_set():
                return
            made = trip(self.daemon, share_id, fp, url)
            if made is None:
                return
            if made.why is not None:
                links.failed(store, share_id, fp, made.why, refused=made.refused)
                done.refused += made.refused
                done.unreachable += not made.refused
                return
            done.parcels += 1
            got = made.got
            if got is None:
                break
            if not (made.moved and (got.placed or got.grew or sync.has_news(store, share_id, fp))):
                break
        done.exchanged += 1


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
            max_body=BODY_MAX_BYTES,
            too_large=too_large(),
        )
    ]
