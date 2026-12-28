"""Work for a paired computer, on the peer listener (docs/concepts/swarms, ADR NEXT-sw-b). All of it needs the
grant ``work``, which a phone and a friend's computer never hold.

``GET /peer/work``
    :class:`~athena.contracts.WorkOffers`: the repositories this computer agreed to work on for the one that
    asks, each by its first commit, with how many agents are free and which commits it has.
``POST /peer/work``
    One line of JSON (:class:`~athena.contracts.WorkOrder`, at most :data:`HEAD_MAX` bytes, ended by a line
    break) and then a git bundle, whose one ref is ``refs/athena/work/<job>`` and stands at ``base``; no
    bundle when this computer has that commit. Answers :class:`~athena.contracts.WorkState`. The same order
    again answers where the job stands.
``GET /peer/work/<job>``, ``GET /peer/work/<job>/result``, ``POST /peer/work/<job>/stop``
    Where a job of the asking computer's stands; the bundle of what came of it, once ``head`` is there; and
    the end of it, which after a result says that it arrived.

A refusal carries ``reason_code`` beside its words, for the asking computer's window."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

from athena.peer.listener import BinaryReply, BodyStream, PeerRequest, PeerRoute, Reply, peer_error, peer_of
from athena.swarm.helping import GRANT, Refused

if TYPE_CHECKING:
    from athena.app import Daemon

PATH, PREFIX = "/peer/work", "/peer/work/"
#: The longest an order's words may be, all together.
HEAD_MAX = 512 * 1024
_READ = 64 * 1024


def _no(refusal: Refused) -> Reply:
    return peer_error(refusal.status, refusal.word, refusal.why.text, reason_code=refusal.why.code)


class _After:
    """A body behind its first line: what was read past the line, then the rest."""

    def __init__(self, stream: BodyStream) -> None:
        self._stream = stream
        self._held = b""

    def line(self) -> bytes | None:
        """The first line; None when there is none within `HEAD_MAX`."""
        while (end := self._held.find(b"\n")) < 0:
            block = self._stream.read(_READ) if len(self._held) <= HEAD_MAX else b""
            if not block:
                return None
            self._held += block
        found, self._held = self._held[:end], self._held[end + 1 :]
        return found if len(found) <= HEAD_MAX else None

    @property
    def left(self) -> int:
        return len(self._held) + self._stream.left

    def read(self, most: int) -> bytes:
        if not self._held:
            return self._stream.read(most)
        found, self._held = self._held[:most], self._held[most:]
        return found


def order(daemon: Daemon, request: PeerRequest) -> Reply:
    assert request.stream is not None  # the route is streamed
    body = _After(request.stream)
    raw = body.line()
    try:
        head = json.loads(raw) if raw is not None else None
    except (ValueError, RecursionError):
        head = None
    try:
        return 200, dict(daemon.helping.take(peer_of(request), head, body.left, body.read))
    except Refused as refusal:
        return _no(refusal)


def one(daemon: Daemon, request: PeerRequest) -> Reply | BinaryReply:
    job, _, tail = request.path[len(PREFIX) :].partition("/")
    key = (peer_of(request).peer_id, job)
    try:
        if request.method == "POST" and tail == "stop":
            return 200, dict(daemon.helping.done_with(key))
        if request.method == "GET" and tail == "result":
            return BinaryReply(
                200,
                b"",
                "application/octet-stream",
                {"Cache-Control": "no-store"},
                path=daemon.helping.result(key),
            )
        if request.method == "GET" and not tail:
            return 200, dict(daemon.helping.state(key))
    except Refused as refusal:
        return _no(refusal)
    return peer_error(404, "not_found", "no such work route")


def peer_routes(daemon: Daemon) -> list[PeerRoute]:
    return [
        PeerRoute("GET", PATH, lambda r: (200, dict(daemon.helping.offers(peer_of(r)))), grant=GRANT),
        PeerRoute("POST", PATH, lambda r: order(daemon, r), grant=GRANT, streamed=True),
        PeerRoute("GET", PREFIX, lambda r: one(daemon, r), grant=GRANT, prefix=True),
        PeerRoute("POST", PREFIX, lambda r: one(daemon, r), grant=GRANT, prefix=True),
    ]
