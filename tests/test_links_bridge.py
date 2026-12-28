"""The bridge a connected app starts, `athena-link` (spark llm-tooling-wiring): the real program over real
pipes, against a real daemon on a loopback port that closes, comes back on another port and revokes it."""

from __future__ import annotations

import json
import socket
import subprocess
import sys
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

import pytest
import uvicorn
from starlette.testclient import TestClient

from athena import link_bridge
from athena.app import Daemon
from athena.contracts import ROUTES
from athena.server import create_app, write_handshake
from links_kit import Engine, linked, text, use

SECRET = "the-daemon-token"


@contextmanager
def serving(daemon: Daemon, data: Path) -> Iterator[int]:
    """The daemon on a free port, named in `daemon.json` as it names itself."""
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port: int = sock.getsockname()[1]
    config = uvicorn.Config(create_app(daemon, SECRET), log_level="error", lifespan="off")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=lambda: server.run(sockets=[sock]), daemon=True)
    thread.start()
    while not server.started:
        time.sleep(0.01)
    write_handshake(data, port, SECRET)
    try:
        yield port
    finally:
        server.should_exit = True
        thread.join(10)
        sock.close()


class App:
    """What a desktop app does: starts the bridge and speaks to it over its pipes."""

    def __init__(self, link_id: str, data: Path) -> None:
        argv = [sys.executable, "-I", "-m", "athena.link_bridge", "--link", link_id, "--data", str(data)]
        self.child = subprocess.Popen(
            argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=data
        )
        self.next = 0
        self.lines: list[bytes] = []

    def send(self, method: str, params: dict[str, Any] | None = None, **extra: Any) -> None:
        assert self.child.stdin is not None
        message = {"jsonrpc": "2.0", "method": method, "params": params or {}, **extra}
        self.child.stdin.write(json.dumps(message).encode() + b"\n")
        self.child.stdin.flush()

    def read(self) -> dict[str, Any]:
        assert self.child.stdout is not None
        line = self.child.stdout.readline()
        self.lines.append(line)
        answer: dict[str, Any] = json.loads(line)
        return answer

    def ask(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        self.next += 1
        self.send(method, params, id=self.next)
        answer = self.read()
        assert answer["id"] == self.next
        result: dict[str, Any] = answer["result"]
        return result

    def tool(self, name: str, /, **arguments: Any) -> dict[str, Any]:
        return self.ask("tools/call", {"name": name, "arguments": arguments})

    def end(self) -> tuple[int, bytes, bytes]:
        """Closes stdin; the exit code, what else came on stdout, and stderr."""
        out, err = self.child.communicate(timeout=15)
        return self.child.returncode, out, err


@pytest.fixture
def data(tmp_path: Path) -> Iterator[Path]:
    yield tmp_path


@pytest.fixture
def held(data: Path) -> Iterator[Daemon]:
    daemon = Daemon.open(data)
    yield daemon
    daemon.store.close()


def test_it_carries_on_while_athena_closes_opens_and_revokes(
    held: Daemon, data: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = held.spaces.create({"name": "Álbum"})["id"]
    window = TestClient(create_app(held, SECRET), headers={"Authorization": f"Bearer {SECRET}"})
    link_id, token = linked(window, held, tools=["projects_list", "ask_athena"])
    use(monkeypatch, Engine("Nine songs, “done”.\nTwo to go."))
    app = App(link_id, data)
    try:
        # Athena is closed: there is no daemon.json at all.
        hello = app.ask("initialize", {"protocolVersion": "2025-06-18", "clientInfo": {"name": "test-app"}})
        assert hello["serverInfo"]["name"] == "athena" and hello["protocolVersion"] == "2025-06-18"
        app.send("notifications/initialized")
        names = [t["name"] for t in app.ask("tools/list")["tools"]]
        assert names == ["projects_list", "ask_athena"]
        shut = app.tool("projects_list")
        assert shut["isError"] is True and text(shut) == link_bridge.CLOSED
        with serving(held, data) as first:
            assert app.tool("projects_list")["structuredContent"]["projects"][0]["name"] == "Álbum"
            answer = app.tool("ask_athena", space_id=space, text="How far?\nSay it in lines")
            assert answer["structuredContent"]["said"] == "Nine songs, “done”.\nTwo to go."
            app.ask("initialize", {"clientInfo": {"name": "test-app"}})
            assert held.links.view(link_id)["client"] == "test-app"
        assert text(app.tool("projects_list")) == link_bridge.CLOSED  # daemon.json still names the old port
        with serving(held, data) as second:
            assert second != first
            assert app.tool("projects_list")["isError"] is False
            window.delete(f"/links/{link_id}")
            gone = app.tool("projects_list")
            assert gone["isError"] is True and text(gone) == link_bridge.REVOKED
            assert app.ask("tools/list")["tools"] == []
    finally:
        code, rest, err = app.end()
    assert code == 0 and rest == b""
    whole = b"".join(app.lines)
    assert b"\r" not in whole and len(app.lines) == app.next  # one line an answer, and nothing else
    for secret in (token, token.partition(".")[2], SECRET):
        assert secret.encode() not in whole + err


def test_a_stale_port_gets_no_token(held: Daemon, data: Path) -> None:
    window = TestClient(create_app(held, SECRET), headers={"Authorization": f"Bearer {SECRET}"})
    link_id, _ = linked(window, held)
    seen: list[tuple[str, str | None]] = []

    class Other(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            seen.append((self.path, self.headers.get("Authorization")))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"some other program")

        do_POST = do_GET

        def log_message(self, *_a: Any) -> None:
            return

    other = HTTPServer(("127.0.0.1", 0), Other)
    threading.Thread(target=other.serve_forever, daemon=True).start()
    try:
        write_handshake(data, other.server_address[1], SECRET)
        out: list[dict[str, Any]] = []
        bridge = link_bridge.Bridge(link_id, data, lambda line: out.append(json.loads(line)))
        call = {"jsonrpc": "2.0", "id": "a", "method": "tools/call", "params": {"name": "projects_list"}}
        bridge.take(json.dumps(call).encode())
        deadline = time.monotonic() + 10
        while not out and time.monotonic() < deadline:
            time.sleep(0.01)
        assert out[0]["id"] == "a" and text(out[0]["result"]) == link_bridge.CLOSED
        assert seen == [("/health", None)]
    finally:
        other.shutdown()
        other.server_close()


def test_a_question_cut_off_is_not_asked_again(
    held: Daemon, data: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    window = TestClient(create_app(held, SECRET), headers={"Authorization": f"Bearer {SECRET}"})
    link_id, _ = linked(window, held)
    bridge = link_bridge.Bridge(link_id, data, lambda _line: None)
    posts: list[str] = []

    class Cuts(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"ok": true, "version": "0"}')

        def do_POST(self) -> None:
            posts.append(self.path)
            self.rfile.read(int(self.headers["Content-Length"]))
            self.connection.close()

        def log_message(self, *_a: Any) -> None:
            return

    cuts = HTTPServer(("127.0.0.1", 0), Cuts)
    cuts.handle_error = lambda *_a: None  # type: ignore[method-assign,assignment]
    threading.Thread(target=cuts.serve_forever, daemon=True).start()
    try:
        write_handshake(data, cuts.server_address[1], SECRET)
        answer = bridge._answer({"jsonrpc": "2.0", "id": 1, "method": "tools/call"}, {})
        assert text(answer["result"]) == link_bridge.CUT_OFF and posts == [link_bridge.PATH]
    finally:
        cuts.shutdown()
        cuts.server_close()


def test_a_request_the_app_gave_up_on_gets_no_answer(data: Path) -> None:
    out: list[dict[str, Any]] = []
    bridge = link_bridge.Bridge("lnk_000000000000", data, lambda line: out.append(json.loads(line)))
    go = threading.Event()
    bridge._answer = lambda m, _p: (go.wait(10), {"id": m["id"]})[1]  # type: ignore[method-assign]
    for n in (1, 2):
        bridge.take(json.dumps({"jsonrpc": "2.0", "id": n, "method": "tools/call"}).encode())
    bridge.take(b'{"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": 1}}')
    workers = list(bridge._going.values())
    go.set()
    for w in workers:
        w.join(10)
    assert out == [{"id": 2}]


def test_what_is_no_message_is_said_to_be_none(data: Path) -> None:
    out: list[dict[str, Any]] = []
    bridge = link_bridge.Bridge("lnk_000000000000", data, lambda line: out.append(json.loads(line)))
    for line in (b"{", b"[]", b'"x"', b'{"jsonrpc": "2.0", "id": 1, "method": "x", "params": [1]}'):
        bridge.take(line)
    bridge.take(b'{"jsonrpc": "2.0", "id": 5, "result": {}}')  # an answer to nothing it asked
    assert [m["error"]["code"] for m in out] == [-32700, -32600, -32600, -32602]


def test_other_prints_go_to_stderr() -> None:
    code = (
        "import os, sys; from athena.link_bridge import _protocol_only; w = _protocol_only();"
        "print('noise'); os.write(1, b'more noise'); w(b'{}\\n')"
    )
    ran = subprocess.run([sys.executable, "-c", code], capture_output=True, timeout=30, check=True)
    assert ran.stdout == b"{}\n" and b"noise" in ran.stderr


def test_its_door_is_the_contracts_and_a_wrong_id_does_not_start(tmp_path: Path) -> None:
    assert ROUTES["link_mcp"] == link_bridge.PATH
    argv = [sys.executable, "-m", "athena.link_bridge", "--link", "../x", "--data", str(tmp_path)]
    ran = subprocess.run(argv, capture_output=True, timeout=30, stdin=subprocess.DEVNULL)
    assert ran.returncode == 2 and ran.stdout == b""
    assert list(tmp_path.iterdir()) == []


def test_the_default_folder(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("ATHENA_DATA_DIR", str(tmp_path))
    assert link_bridge.default_data() == tmp_path
    monkeypatch.delenv("ATHENA_DATA_DIR")
    assert link_bridge.default_data().name == "ai.athena.meta"
    monkeypatch.setenv("ATHENA_IDENTITY", "ai.athena.desktop")
    assert link_bridge.default_data().name == "ai.athena.desktop"
