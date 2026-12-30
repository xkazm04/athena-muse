"""What really works between this computer and a connected one, line by line (ADR NEXT-ca)."""

from __future__ import annotations

from typing import TYPE_CHECKING, Literal, NotRequired, TypedDict

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.peer.listener import PeerHost, Reply

__all__ = ["CheckLine", "CheckState", "CheckWhat", "run"]

CheckWhat = Literal["hello_out", "hello_back", "build", "memory", "message", "apps", "work"]
CheckState = Literal["works", "failed", "not_ready"]


class CheckLine(TypedDict):
    what: CheckWhat
    state: CheckState
    reason: NotRequired[str]  # one plain sentence, with failed and not_ready


def run(host: PeerHost, daemon: Daemon, peer_id: str) -> Reply:
    """``POST /devices/{peer_id}/check``: ``200 {ok, lines}``, every line once and in order;
    404 ``unknown_ref``."""
    raise NotImplementedError("WP2")
