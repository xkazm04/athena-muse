"""Connecting two computers of one person with one request: who to ask, asking, and where it stands
(ADR NEXT-ca).

``connect`` on ``GET /devices``, and what the three loopback routes answer. An absent value is a key left out.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Literal, NotRequired, TypedDict

if TYPE_CHECKING:
    from athena.peer.listener import PeerHost, Reply

__all__ = ["ConnectState", "ConnectView", "Connecting"]

#: ``asking``: that computer has not answered yet (Athena there is closed, or not findable).
#: ``waiting_there``: it shows the request and its person has not answered. ``waiting_here``:
#: approved there, and this computer's own approval waits. The rest are ends.
ConnectState = Literal[
    "asking", "waiting_there", "waiting_here", "connected", "declined", "expired", "wire_mismatch"
]


class ConnectView(TypedDict):
    connect_id: str
    state: ConnectState
    name: str  # as the private network calls it
    address: str
    started: str
    expires_at: str
    peer_id: NotRequired[str]  # once connected
    older: NotRequired[Literal["here", "there"]]  # with wire_mismatch: which of the two has to be updated


class Connecting:
    """The one connection this computer is asking for, if any."""

    def __init__(self, host: PeerHost) -> None:
        self.host = host

    def view(self) -> ConnectView | None:
        return None

    def start(self, address: str | None = None) -> Reply:
        """``200 {ok, connect}``. With no address: the one other computer of this account that is online and
        not connected. Refused: 409 ``overlay_absent``, ``overlay_logged_out``, ``no_other_computer``,
        ``choose_computer`` (with ``choices: [{name, address, online}]``), ``already_connected``."""
        raise NotImplementedError("WP1")

    def stop(self) -> Reply:
        """``200 {ok, stopped: bool}``: stop asking. A request already shown there is not taken back."""
        raise NotImplementedError("WP1")
