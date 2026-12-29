"""This device as a client of others: the outbound call and the keys it calls with (ADR 0017).

``peers.json`` holds who may call *this* device, and only as fingerprints. The other direction - the
token another PC minted for this one, which this device presents on every call it makes there -
has to be kept in a form that can be presented again, so it cannot be a fingerprint. It is sealed
by the operating system exactly as a connector's credential is (:mod:`athena.connectors.seal`:
DPAPI on Windows), one sealed value per peer, and is never written in plain by anything here.
Where that peer is reached (``http://<overlay-ip>:<port>``) is not a secret and sits beside it in
``$ATHENA_HOME/peer/reach.json``; a credential sealed on one machine opens on that machine only,
which is the seal law (``seal.py``: a copy must never carry credentials).

:func:`call` is the one outbound request: fixed timeout, JSON in and out, ``Authorization: Bearer``
when a token is given, ``Connection: close``. It never logs, and an exception is reduced to its
type before anything reports it, because a message could quote the URL or the body. The presence
probe and the pairing hand-back use it and :class:`PeerKeys` through the host; neither opens a
socket of its own.
"""

from __future__ import annotations

import io
import json
import select
import threading
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass
from http.client import HTTPConnection, HTTPException
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from athena.connectors.seal import SealPort, SealUnavailable
from athena.peer.identity import write_whole

__all__ = [
    "CALL_TIMEOUT_S",
    "CUT_SHORT",
    "REACH_FILENAME",
    "TOO_LARGE",
    "CallResult",
    "PeerKeys",
    "call",
    "fetch_file",
    "send_file",
]

CALL_TIMEOUT_S = 5.0
REACH_FILENAME = "reach.json"
#: The largest answer a peer call reads. A peer's JSON is a few kilobytes; this is a cap on a
#: broken or hostile peer, not on an honest one.
MAX_ANSWER_BYTES = 1_048_576
#: How long one block of a file may stall on its way before it is given up, and how large a block is.
FILE_WAIT_S = 30.0
FILE_BLOCK = 1 << 20
#: Why a file that began to come is not there (:func:`fetch_file`).
TOO_LARGE, CUT_SHORT = "too large", "cut short"


@dataclass(frozen=True)
class CallResult:
    """A peer's answer: the status and the decoded object, or ``status == 0`` and why not."""

    status: int
    body: dict[str, Any]
    failure: str = ""

    @property
    def reached(self) -> bool:
        return self.status != 0


def call(
    base_url: str,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    *,
    token: str | None = None,
    timeout: float = CALL_TIMEOUT_S,
    raw: bytes | None = None,
    max_answer: int = MAX_ANSWER_BYTES,
) -> CallResult:
    """One request to a peer listener at ``base_url`` (``http://host:port``). ``raw`` is a JSON body
    already encoded, sent as it is (a parcel for another person, ADR 0070); ``body`` is ignored then.
    ``max_answer``: the most this call reads back."""
    parts = urlsplit(base_url)
    if parts.scheme != "http" or not parts.hostname:
        return CallResult(0, {}, "not an http peer url")
    headers = {"Connection": "close"}
    payload: bytes | None = None
    if raw is not None:
        payload = raw
        headers["Content-Type"] = "application/json"
    elif body is not None:
        payload = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    connection = HTTPConnection(parts.hostname, parts.port or 80, timeout=timeout)
    try:
        connection.request(method, path, body=payload, headers=headers)
        reply = connection.getresponse()
        raw = reply.read(max_answer + 1)
    except (OSError, ValueError) as exc:
        return CallResult(0, {}, type(exc).__name__)
    finally:
        connection.close()
    if len(raw) > max_answer:
        return CallResult(reply.status, {}, "answer too large")
    return CallResult(reply.status, _object(raw))


def send_file(
    base_url: str,
    path: str,
    head: bytes,
    file: Path | None,
    *,
    token: str,
    answer_s: float,
    given_up: Callable[[], bool] = lambda: False,
) -> CallResult:
    """A POST whose body is ``head`` and then a file, sent as it is read, never held in memory. The peer may
    answer before it has all of it (a refusal): then the rest is not sent. ``answer_s``: how long it may take
    to answer once it has. ``given_up`` ends it between two blocks."""
    parts = urlsplit(base_url)
    if parts.scheme != "http" or not parts.hostname:
        return CallResult(0, {}, "not an http peer url")
    connection = HTTPConnection(parts.hostname, parts.port or 80, timeout=FILE_WAIT_S)
    try:
        with file.open("rb") if file is not None else io.BytesIO() as source:
            size = file.stat().st_size if file is not None else 0
            connection.putrequest("POST", path)
            connection.putheader("Authorization", f"Bearer {token}")
            connection.putheader("Content-Type", "application/octet-stream")
            connection.putheader("Content-Length", str(len(head) + size))
            connection.putheader("Connection", "close")
            connection.endheaders()
            connection.send(head)
            while block := source.read(FILE_BLOCK):
                if given_up():
                    return CallResult(0, {}, "given up")
                if select.select([connection.sock], [], [], 0)[0]:
                    break
                connection.send(block)
        connection.sock.settimeout(answer_s)
        reply = connection.getresponse()
        raw = reply.read(MAX_ANSWER_BYTES + 1)
    except (OSError, ValueError, HTTPException) as exc:
        return CallResult(0, {}, type(exc).__name__)
    finally:
        connection.close()
    return CallResult(reply.status, _object(raw))


def fetch_file(base_url: str, path: str, dest: Path, *, token: str, cap: int) -> CallResult:
    """A GET whose answer is a file, written to ``dest`` as it comes. ``failure`` is empty when it is there
    whole; with status 200 it is :data:`TOO_LARGE` (over ``cap`` bytes) or :data:`CUT_SHORT`. Nothing is left
    at ``dest`` otherwise."""
    parts = urlsplit(base_url)
    if parts.scheme != "http" or not parts.hostname:
        return CallResult(0, {}, "not an http peer url")
    connection = HTTPConnection(parts.hostname, parts.port or 80, timeout=FILE_WAIT_S)
    whole = False
    try:
        try:
            connection.request(
                "GET", path, headers={"Authorization": f"Bearer {token}", "Connection": "close"}
            )
            reply = connection.getresponse()
            if reply.status != 200:
                return CallResult(reply.status, _object(reply.read(MAX_ANSWER_BYTES)), "refused")
        except (OSError, ValueError, HTTPException) as exc:
            return CallResult(0, {}, type(exc).__name__)
        try:
            length = int(reply.getheader("Content-Length") or "-1")
        except ValueError:
            length = -1
        if length > cap:
            return CallResult(200, {}, TOO_LARGE)
        written = 0
        try:
            with dest.open("wb") as out:
                while block := reply.read(FILE_BLOCK):
                    written += len(block)
                    if written > cap:
                        return CallResult(200, {}, TOO_LARGE)
                    out.write(block)
        except (OSError, HTTPException):
            return CallResult(200, {}, CUT_SHORT)
        if length >= 0 and written != length:
            return CallResult(200, {}, CUT_SHORT)
        whole = True
        return CallResult(200, {})
    finally:
        connection.close()
        if not whole:
            with suppress(OSError):
                dest.unlink(missing_ok=True)


def _object(raw: bytes) -> dict[str, Any]:
    """An answer's JSON object; an empty one when it is none."""
    try:
        decoded = json.loads(raw) if raw else {}
    except (json.JSONDecodeError, UnicodeDecodeError):
        return {}
    return decoded if isinstance(decoded, dict) else {}


class PeerKeys:
    """The tokens this device calls other devices with, sealed, and where each one is reached."""

    def __init__(self, root: Path, seal: SealPort | Callable[[], SealPort]) -> None:
        self._seal = seal
        self.reach_path = root / REACH_FILENAME
        self._lock = threading.Lock()
        self._reach = self._load()

    @property
    def seal(self) -> SealPort:
        """The seal, built on first use (a seal's directory is created when it is built)."""
        if callable(self._seal) and not isinstance(self._seal, SealPort):
            self._seal = self._seal()
        assert isinstance(self._seal, SealPort)
        return self._seal

    def keep(self, peer_id: str, url: str, token: str) -> None:
        """Seal ``token`` for ``peer_id`` and remember where that peer listens."""
        with self._lock:
            self.seal.seal(_name(peer_id), token)
            self._reach[peer_id] = url
            write_whole(self.reach_path, self._reach)

    def url(self, peer_id: str) -> str | None:
        with self._lock:
            return self._reach.get(peer_id)

    def token(self, peer_id: str) -> str | None:
        """The sealed token, or ``None``: never kept, destroyed, or the seal would not open."""
        try:
            return self.seal.unseal(_name(peer_id))
        except SealUnavailable:
            return None

    def forget(self, peer_id: str) -> None:
        with self._lock:
            with suppress(SealUnavailable):
                self.seal.destroy(_name(peer_id))
            if self._reach.pop(peer_id, None) is not None:
                write_whole(self.reach_path, self._reach)

    def known(self) -> list[str]:
        with self._lock:
            return sorted(self._reach)

    def _load(self) -> dict[str, str]:
        try:
            data = json.loads(self.reach_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError, UnicodeDecodeError):
            return {}
        if not isinstance(data, dict):
            return {}
        return {str(k): str(v) for k, v in data.items() if isinstance(v, str)}


def _name(peer_id: str) -> str:
    return f"peer.{peer_id}"
