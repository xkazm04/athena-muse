"""The bridge a connected app starts: an MCP server over stdio that hands each call to Athena.

    athena-link --link <id> [--data <Athena's data folder>]

A desktop app (Claude Desktop, ChatGPT) starts it from the settings the person pasted, and keeps it running
while the app is open. It reads the link's own token from the operating system's seal (`links.sealed`) and
the port from `<data>/daemon.json`, and nothing else from that file: the daemon's token is never kept or
sent. The port is read again for every message, so Athena may close and start again on another one.

With Athena closed it still says hello and lists the tools the person ticked; a call answers
"Athena is not open" as a tool's error. Only protocol goes to stdout: anything else printed in this process
goes to stderr, and nothing it prints there names the token or what was asked. It leaves when the app
closes its stdin.
"""

from __future__ import annotations

import argparse
import contextlib
import http.client
import json
import os
import sys
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any, BinaryIO

from athena import identity
from athena.connectors.seal import SealUnavailable
from athena.links import offer, sealed

#: The door, spelled here so the bridge loads no routes; a test holds it equal to the contract's.
PATH = "/links/mcp"
#: How long a hello or a list waits for Athena before the bridge answers it itself.
QUICK_S = 5.0
#: How long one call may take: an answer of hers can take minutes, and her engines end theirs sooner.
CALL_S = 900.0
#: How long what is being answered may still finish once the app has closed stdin.
GRACE_S = 1.0

CLOSED = "Athena is not open. Open Athena, then try again."
CUT_OFF = "Athena closed before she answered. Open Athena and look there before you ask again."
SLOW = "Athena took too long to answer. Look in Athena before you ask again."
REVOKED = "This app is not connected to Athena any more. The person can connect it again in Athena."
NO_SEAL = "This computer's own key store cannot be opened, so Athena cannot be reached."
BROKEN = "Athena did not answer this. Try again."


class Closed(Exception):
    """Nothing of Athena's answers now, and nothing was sent to it."""


class CutOff(Exception):
    """The message was sent, and no whole answer came back: it may have been done."""


class Refused(Exception):
    """Athena does not know this link's token (any more)."""


def default_data() -> Path:
    """Where this copy of the desktop app keeps Athena's data (`identity`), unless `ATHENA_DATA_DIR` says
    otherwise. What the person pastes always names the folder (`links.config`): this is for a run by hand."""
    given = os.environ.get("ATHENA_DATA_DIR")
    if given:
        return Path(given)
    home = Path.home()
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA") or home / "AppData" / "Roaming")
    elif sys.platform == "darwin":
        base = home / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or home / ".local" / "share")
    return base / identity.current()


class Bridge:
    def __init__(self, link_id: str, data_dir: Path, write: Callable[[bytes], None]) -> None:
        self._link_id = link_id
        self._data_dir = data_dir
        self._write = write
        self._lock = threading.Lock()
        self._kept: sealed.Sealed | None = None
        self._going: dict[str, threading.Thread] = {}  # by the request id's JSON
        self._cancelled: set[str] = set()

    # --- the sealed token ----------------------------------------------------------------------------

    def _sealed(self) -> sealed.Sealed | None:
        """The link's token and ticked tools; None once it was revoked. Raises SealUnavailable."""
        with self._lock:
            if self._kept is None and (self._data_dir / "links" / "sealed").is_dir():
                self._kept = sealed.get(sealed.seal_for(self._data_dir), self._link_id)
            return self._kept

    def _tools(self) -> list[dict[str, Any]]:
        try:
            kept = self._sealed()
        except (SealUnavailable, OSError):
            return []
        return offer.listed(kept.tools) if kept is not None else []

    # --- Athena --------------------------------------------------------------------------------------

    def _port(self) -> int:
        """The port alone; whatever else the file holds is dropped here."""
        try:
            port = json.loads((self._data_dir / "daemon.json").read_text(encoding="utf-8"))["port"]
        except (OSError, ValueError, KeyError, TypeError):
            raise Closed from None
        if not isinstance(port, int) or not 0 < port < 65536:
            raise Closed
        return port

    def _open(self) -> int:
        """The port, once Athena answers on it: a file left by a run that ended names a port that nothing,
        or something else, listens on, and the token is sent to neither."""
        port = self._port()
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=QUICK_S)
        try:
            conn.request("GET", "/health")
            answer = json.loads(conn.getresponse().read(4096))
        except (OSError, http.client.HTTPException, ValueError):
            raise Closed from None
        finally:
            conn.close()
        if not isinstance(answer, dict) or answer.get("ok") is not True or "version" not in answer:
            raise Closed
        return port

    def _send(self, message: dict[str, Any], timeout: float) -> dict[str, Any]:
        """One message to the door, once. Raises Closed (not sent), CutOff, Refused, TimeoutError."""
        kept = self._sealed()
        if kept is None:
            raise Refused
        conn = http.client.HTTPConnection("127.0.0.1", self._open(), timeout=timeout)
        try:
            try:
                conn.connect()
            except OSError:
                raise Closed from None
            headers = {"Content-Type": "application/json", "Authorization": f"Bearer {kept.token}"}
            conn.request("POST", PATH, json.dumps(message).encode("utf-8"), headers)
            response = conn.getresponse()
            body = response.read()
        except TimeoutError:
            raise
        except (OSError, http.client.HTTPException):
            raise CutOff from None
        finally:
            conn.close()
        if response.status == 401:
            raise Refused
        try:
            answer = json.loads(body)
        except ValueError:
            raise CutOff from None
        if response.status != 200 or not isinstance(answer, dict) or answer.get("jsonrpc") != "2.0":
            raise CutOff
        return answer

    # --- the protocol --------------------------------------------------------------------------------

    def _say(self, message: dict[str, Any]) -> None:
        self._write(json.dumps(message).encode("ascii") + b"\n")

    def _answer(self, message: dict[str, Any], params: dict[str, Any]) -> dict[str, Any]:
        """The answer to one request. A hello and a list fall back to what the bridge knows itself."""
        msg_id, method = message["id"], message["method"]
        out: dict[str, Any] = {"jsonrpc": "2.0", "id": msg_id}
        if method == "ping":
            return {**out, "result": {}}
        if method in ("initialize", "tools/list"):
            try:
                answer = self._send(message, QUICK_S)
                if "result" in answer:
                    return {**answer, "id": msg_id}
            except Refused:
                if method == "tools/list":
                    return {**out, "result": {"tools": []}}
            except (Closed, CutOff, TimeoutError, SealUnavailable, OSError):
                pass
            local = offer.hello(params) if method == "initialize" else {"tools": self._tools()}
            return {**out, "result": local}
        if method == "tools/call":
            try:
                return {**self._send(message, CALL_S), "id": msg_id}
            except Closed:
                said = CLOSED
            except Refused:
                said = REVOKED
            except TimeoutError:
                said = SLOW
            except CutOff:
                said = CUT_OFF
            except (SealUnavailable, OSError):
                said = NO_SEAL
            return {**out, "result": offer.said(said, error=True)}
        return {**out, "error": {"code": -32601, "message": "no such method"}}

    def call(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        """One call and its answer, for the command line (`links.cli`)."""
        params = {"name": name, "arguments": arguments}
        answer = self._answer({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": params}, params)
        result = answer.get("result")
        return result if isinstance(result, dict) else offer.said(BROKEN, error=True)

    def _work(self, key: str, message: dict[str, Any], params: dict[str, Any]) -> None:
        try:
            answer = self._answer(message, params)
        except Exception as e:  # every request is answered; the reason names nothing of the person's
            print(f"athena-link: a message failed ({type(e).__name__})", file=sys.stderr)
            answer = {"jsonrpc": "2.0", "id": message["id"], "error": {"code": -32603, "message": BROKEN}}
        with self._lock:
            self._going.pop(key, None)
            dropped = key in self._cancelled
            self._cancelled.discard(key)
        if not dropped:  # the protocol: a request the app gave up on gets no answer
            self._say(answer)

    def take(self, line: bytes) -> None:
        """One line from the app: a request is answered on its own thread, so a long one holds up none."""
        try:
            message = json.loads(line)
        except (ValueError, RecursionError):
            self._say({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "not JSON"}})
            return
        if not isinstance(message, dict) or not isinstance(message.get("method"), str):
            if not (isinstance(message, dict) and ("result" in message or "error" in message)):
                self._say(
                    {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "send one message"}}
                )
            return
        params = message.get("params") or {}
        if "id" not in message:
            if message["method"] == "notifications/cancelled" and isinstance(params, dict):
                key = json.dumps(params.get("requestId"))
                with self._lock:
                    if key in self._going:
                        self._cancelled.add(key)
            return
        if not isinstance(params, dict):
            error = {"code": -32602, "message": "params must be an object"}
            self._say({"jsonrpc": "2.0", "id": message["id"], "error": error})
            return
        key = json.dumps(message["id"])
        worker = threading.Thread(target=self._work, args=(key, message, params), daemon=True)
        with self._lock:
            self._going[key] = worker
        worker.start()

    def run(self, lines: BinaryIO) -> None:
        """Until the app closes stdin; what is nearly answered then gets a moment."""
        for line in iter(lines.readline, b""):
            if line.strip():
                self.take(line)
        with self._lock:
            left = list(self._going.values())
        for worker in left:
            worker.join(GRACE_S / len(left))


def _protocol_only() -> Callable[[bytes], None]:
    """Keeps the real stdout for the protocol and points everything else that prints at stderr."""
    out = os.dup(sys.stdout.fileno())
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    sys.stdout = sys.stderr
    lock = threading.Lock()

    def write(data: bytes) -> None:
        with lock:
            try:
                while data:
                    data = data[os.write(out, data) :]
            except OSError:  # the app is gone: nobody is left to answer
                os._exit(0)

    return write


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="athena-link", description="Connects an app to Athena.")
    parser.add_argument("--link", required=True, help="the connection's id, from Athena")
    parser.add_argument("--data", type=Path, default=None, help="Athena's data folder")
    args = parser.parse_args(argv)
    if not sealed.LINK_ID.match(args.link):
        parser.error("--link is not a connection's id")
    write = _protocol_only()
    with contextlib.suppress(KeyboardInterrupt):
        Bridge(args.link, args.data or default_data(), write).run(sys.stdin.buffer)


if __name__ == "__main__":
    main()
