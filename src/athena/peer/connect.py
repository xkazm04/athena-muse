"""Connecting two computers of one person with one request: who to ask, asking, and where it stands
(ADR 0201).

``connect`` on ``GET /devices``, and what the three loopback routes answer. An absent value is a key left out.

:meth:`Connecting.beat` runs on the host's outbound beat and takes one step at a time: it knocks until that
computer has the request, claims until its person answered, and then waits for this side's own approval. The
two are ``connected`` once each holds the key the other gave it, and that is asked rather than concluded: the
other computer's hello says the fingerprint of the key it holds for this one. So it does not matter which side
asked, whether both did, or in which order the two approvals came.
"""

from __future__ import annotations

import secrets
import threading
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Literal, NotRequired, TypedDict

from athena.peer.classify import peer_class
from athena.peer.client import call
from athena.peer.identity import now_iso
from athena.peer.overlay import OverlayPeer, read_status
from athena.peer.pairing import (
    APPROVED,
    CLAIMED,
    DECLINED,
    NONCE_BYTES,
    PAIR_BACK_TTL_S,
    PENDING,
    RETAIN_S,
)
from athena.peer.presence import authorized_hello, build_here
from athena.peer.registry import GRANTS, WIRE

if TYPE_CHECKING:
    from athena.peer.listener import PeerHost, Reply

__all__ = ["ConnectState", "ConnectView", "Connecting"]

#: ``asking``: that computer has not answered yet (Athena there is closed, or not findable).
#: ``waiting_there``: it shows the request and its person has not answered. ``waiting_here``:
#: approved there, and this computer's own approval waits. The rest are ends.
ConnectState = Literal[
    "asking", "waiting_there", "waiting_here", "connected", "declined", "expired", "wire_mismatch"
]
ENDS = frozenset({"connected", "declined", "expired", "wire_mismatch"})
#: How long a key the other computer was just given may take to be put away there, before this one asks its
#: person again.
SETTLE_S = 10.0
#: On the private network and no computer: Athena does not run there.
NOT_COMPUTERS = frozenset({"ios", "ipados", "tvos", "android"})

#: Do the two hold each other's keys? ``none``: no row or no key here. ``half``: that computer removed this
#: one, or holds another key than the one given. ``silent``: it did not answer.
Held = Literal["both", "half", "silent", "none"]


class ConnectView(TypedDict):
    connect_id: str
    state: ConnectState
    name: str  # as the private network calls it
    address: str
    started: str
    expires_at: str
    peer_id: NotRequired[str]  # once connected
    older: NotRequired[Literal["here", "there"]]  # with wire_mismatch: which of the two has to be updated


@dataclass
class Ask:
    connect_id: str
    name: str
    address: str
    url: str
    nonce: str
    started: datetime
    expires_at: datetime
    state: ConnectState = "asking"
    #: The record there, once it has the request.
    pairing_id: str = ""
    claim_secret: str = ""
    #: That computer, once its person approved; and the request that waits here.
    peer_id: str | None = None
    card: str = ""
    older: Literal["here", "there"] | None = None
    ended: datetime | None = None

    def view(self) -> ConnectView:
        view: ConnectView = {
            "connect_id": self.connect_id,
            "state": self.state,
            "name": self.name,
            "address": self.address,
            "started": now_iso(self.started),
            "expires_at": now_iso(self.expires_at),
        }
        if self.state == "connected" and self.peer_id is not None:
            view["peer_id"] = self.peer_id
        if self.older is not None:
            view["older"] = self.older
        return view


def other_computers() -> Iterable[OverlayPeer]:
    """The computers signed in with this one's account, itself left out."""
    status = read_status()
    if not status.logged_in or status.user is None:
        return ()
    return tuple(p for p in status.peers if p.user == status.user and not p.tagged)


class Connecting:
    """The one connection this computer is asking for, if any."""

    def __init__(self, host: PeerHost) -> None:
        self.host = host
        #: Asks the private network's client; a test puts its own here.
        self.computers: Callable[[], Iterable[OverlayPeer]] = other_computers
        #: Where the other Athena listens: fixed, as the firewall's rule names it.
        self.port: int | None = None
        self._lock = threading.Lock()
        self._ask: Ask | None = None

    # -- what the routes answer ------------------------------------------------------------------

    def view(self) -> ConnectView | None:
        """The connection asked for; one that ended stays for :data:`RETAIN_S`, or until it is no longer
        so."""
        ask = self._ask
        if ask is None:
            return None
        if ask.ended is not None and (self.host.now() - ask.ended).total_seconds() > RETAIN_S:
            return None
        if ask.state == "connected" and self.host.registry.get(ask.peer_id or "") is None:
            return None
        return ask.view()

    def start(self, address: str | None = None) -> Reply:
        """``200 {ok, connect}``. With no address: the one other computer of this account that is online and
        not connected. Refused: 409 ``overlay_absent``, ``overlay_logged_out``, ``no_other_computer``,
        ``choose_computer`` (with ``choices: [{name, address, online}]``), ``already_connected``.
        Asking again for the computer that is being asked changes nothing."""
        from athena.peer.listener import DEFAULT_PEER_PORT, peer_error

        if address is not None and not self._may_dial(address):
            return peer_error(400, "bad_request", "The address must be on the private network.")
        mine = self.host.overlay(fresh=True)
        if mine.state == "absent":
            return peer_error(409, "overlay_absent", "Tailscale is not installed on this computer.")
        if mine.state != "up":
            return peer_error(409, "overlay_logged_out", "Tailscale is not signed in on this computer.")
        known = {p.ip: p for p in self.computers() if p.ip and p.os.lower() not in NOT_COMPUTERS}
        if address is None:
            chosen = self._choose(list(known.values()))
            if not isinstance(chosen, str):
                return chosen
            address = chosen
        elif address == mine.address and (self.port or DEFAULT_PEER_PORT) == self.host.port:
            return peer_error(400, "bad_request", "That is this computer's own address.")
        elif self._connected(address):
            return self._already()
        name = known[address].name if address in known else address
        now = self.host.now()
        with self._lock:
            ask = self._ask
            if ask is None or ask.address != address or ask.state in ENDS:
                self.host.pairings.forgive(address)
                ask = self._ask = Ask(
                    connect_id=f"conn_{secrets.token_hex(6)}",
                    name=name,
                    address=address,
                    url=self._url(address),
                    nonce=secrets.token_urlsafe(NONCE_BYTES),
                    started=now,
                    expires_at=now + timedelta(seconds=self.host.knock_wait_s()),
                )
            view = ask.view()
        self.host.publish("peer.changed", peer_id=None)
        return 200, {"ok": True, "connect": view}

    def stop(self) -> Reply:
        """``200 {ok, stopped: bool}``: stop asking. A request already shown there is not taken back."""
        with self._lock:
            ask, self._ask = self._ask, None
        if ask is not None:
            self.host.publish("peer.changed", peer_id=None)
        return 200, {"ok": True, "stopped": ask is not None and ask.state not in ENDS}

    def _choose(self, others: list[OverlayPeer]) -> str | Reply:
        from athena.peer.listener import peer_error

        joined = {p.ip for p in others if p.ip and self._connected(p.ip)}
        left = [p for p in others if p.ip not in joined]
        online = [p for p in left if p.online]
        if len(online) == 1 and online[0].ip:
            return online[0].ip
        if joined and not online:
            return self._already()
        if not left:
            return peer_error(
                409, "no_other_computer", "No other computer is signed in to your Tailscale account."
            )
        choices = [{"name": p.name, "address": p.ip, "online": p.online} for p in online or left]
        return peer_error(409, "choose_computer", "Which computer should it be?", choices=choices)

    @staticmethod
    def _already() -> Reply:
        from athena.peer.listener import peer_error

        return peer_error(409, "already_connected", "The two computers are connected already.")

    def _may_dial(self, address: str) -> bool:
        klass = peer_class(address)
        return klass == "overlay" or (klass == "loopback" and self.host.admit_loopback)

    def _url(self, address: str) -> str:
        from athena.peer.listener import DEFAULT_PEER_PORT

        port = self.port or DEFAULT_PEER_PORT
        return f"http://{f'[{address}]' if ':' in address else address}:{port}"

    # -- do the two hold each other's keys -------------------------------------------------------

    def _connected(self, address: str) -> bool:
        """A computer that does not answer now is taken to be as connected as it was."""
        peer_id = self._keyed_at(self._url(address))
        return peer_id is not None and self._held(peer_id) in ("both", "silent")

    def _keyed_at(self, url: str) -> str | None:
        keys, registry = self.host.keys, self.host.registry
        return next((p for p in keys.known() if keys.url(p) == url and registry.get(p) is not None), None)

    def _held(self, peer_id: str) -> Held:
        row, url = self.host.registry.get(peer_id), self.host.keys.url(peer_id)
        token = self.host.keys.token(peer_id) if url else None
        if row is None or url is None or token is None:
            return "none"
        status, body = authorized_hello(url, token)
        if status == 200 and body is not None:
            return "both" if body.get("holds", row.token_sha256) == row.token_sha256 else "half"
        return "half" if status == 401 else "silent"

    # -- one step --------------------------------------------------------------------------------

    def beat(self) -> None:
        """One step of the connection asked for; each move is told by itself."""
        ask = self._ask
        if ask is None or ask.state in ENDS:
            return
        if ask.state == "waiting_here":
            self._wait_here(ask)
            return
        # the other side may have asked too, and be further along
        known = self._keyed_at(ask.url)
        held = self._held(known) if known is not None else "none"
        if held == "both":
            ask.peer_id = known
            self._end(ask, "connected")
            return
        if ask.pairing_id:
            self._claim(ask, silent=held == "silent")
        else:
            self._knock(ask)
        if ask.state in ("asking", "waiting_there") and self.host.now() >= ask.expires_at:
            self._end(ask, "expired")

    def _knock(self, ask: Ask) -> None:
        me = self.host.identity.identity
        answer = call(
            ask.url,
            "POST",
            "/peer/knock",
            {
                "nonce": ask.nonce,
                "name": me.name,
                "device_id": me.device_id,
                "requested_grants": list(GRANTS),
                "wire": WIRE,
                "build": build_here(),
            },
        )
        error = answer.body.get("error")
        if answer.status == 200:
            ask.pairing_id = str(answer.body.get("pairing_id") or "")
            ask.claim_secret = str(answer.body.get("claim_secret") or "")
            if ask.pairing_id:
                self._move(ask, "waiting_there")
        elif answer.status == 401:
            ask.older = "there"  # it has no such door: a build from before there was one
            self._end(ask, "wire_mismatch")
        elif error == "wire_mismatch":
            theirs = answer.body.get("wire")
            ask.older = "here" if isinstance(theirs, int) and theirs > WIRE else "there"
            self._end(ask, "wire_mismatch")
        elif error == "declined_lately":
            self._end(ask, "declined")

    def _claim(self, ask: Ask, *, silent: bool) -> None:
        from athena.peer.listener import Join

        answer = call(
            ask.url,
            "POST",
            "/peer/pair/claim",
            {"pairing_id": ask.pairing_id, "nonce": ask.nonce, "claim_secret": ask.claim_secret},
        )
        error = answer.body.get("error")
        if answer.status == 200:
            joined = Join(
                join_id=ask.pairing_id,
                url=ask.url,
                code="",
                claim_secret="",
                name=ask.name,
                device_id=None,
                started=ask.started,
                expires_at=ask.expires_at,
            )
            peer_id = self.host.keep_claimed(joined, answer.body)
            if peer_id is None:
                self._end(ask, "expired")
                return
            ask.peer_id = peer_id
            ask.expires_at = self.host.now() + timedelta(seconds=PAIR_BACK_TTL_S)
            self._ask_here(ask, answer.body)
        elif error == "pairing_declined":
            self._end(ask, "declined")
        elif error == "pairing_expired" and not silent:
            self._end(ask, "expired")
        elif error == "claim_spent" and not silent:
            # it handed a key over and the answer was lost: only a new request gets another
            ask.nonce, ask.pairing_id = secrets.token_urlsafe(NONCE_BYTES), ""
            self._move(ask, "asking")
        elif error in ("pairing_unknown", "wrong_nonce", "wrong_secret"):
            ask.pairing_id = ""  # Athena there was started again and forgot: the same knock files it anew
            self._move(ask, "asking")

    # -- this side's own approval ----------------------------------------------------------------

    def _ask_here(self, ask: Ask, body: Any) -> None:
        """Approved there. This side's person is asked in return, unless they were already."""
        assert ask.peer_id is not None
        if self._held(ask.peer_id) == "both":
            self._end(ask, "connected")
            return
        back = body.get("pair_back") if isinstance(body.get("pair_back"), dict) else {}
        wanted = back.get("requested_grants")
        book = self.host.pairings
        before = {r.pairing_id for r in book.pending()}
        record = book.file_pair_back(
            device_id=ask.peer_id,
            name=back.get("name") or ask.name,
            requested_grants=[g for g in GRANTS if g in wanted] if isinstance(wanted, list) else list(GRANTS),
            deliver_to=ask.url,
            settling_s=SETTLE_S,
        )
        ask.card = record.pairing_id
        ask.expires_at = max(ask.expires_at, record.expires_at)
        self._move(ask, "waiting_here")
        if record.state == PENDING and record.pairing_id not in before:
            self.host.publish("pair.requested", pending=self.host.pending_view(record))

    def _wait_here(self, ask: Ask) -> None:
        assert ask.peer_id is not None
        now = self.host.now()
        card = self.host.pairings.get(ask.card)
        if card is not None and card.state == PENDING:
            pass
        elif (held := self._held(ask.peer_id)) == "both":
            self._end(ask, "connected")
        elif card is not None and card.state == APPROVED:
            pass  # its key is on the way
        elif card is not None and card.state == DECLINED:
            self._end(ask, "declined")
        elif card is not None and card.state != CLAIMED:
            self._end(ask, "expired")
        elif card is not None and card.resolved_at and (now - card.resolved_at).total_seconds() < SETTLE_S:
            pass
        elif held != "silent":
            # the key given here never arrived there
            if self.host.keys.url(ask.peer_id) is None:
                self._end(ask, "expired")
            else:
                self._ask_here(ask, {})
        if ask.state == "waiting_here" and now >= ask.expires_at:
            self._end(ask, "expired")

    # -- telling ---------------------------------------------------------------------------------

    def _end(self, ask: Ask, state: ConnectState) -> None:
        ask.ended = self.host.now()
        if state == "connected":
            self.host.presence.probe_all()  # so the list says at once what the other one is
        self._move(ask, state)

    def _move(self, ask: Ask, state: ConnectState) -> None:
        if ask.state == state:
            return
        ask.state = state
        if self._ask is ask:
            self.host.publish("peer.changed", peer_id=ask.peer_id)
