"""What the tests of engines share: OpenAI's stream as a mock transport gives it, and a server on loopback
that takes a call, says what it was given and then nothing, and sees the connection closed."""

from __future__ import annotations

import json
import socket
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import httpx


def sse(*chunks: dict[str, Any]) -> httpx.Response:
    body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def openai_reply(text: str, prompt: int = 40, completion: int = 12) -> httpx.Response:
    return sse(
        {"choices": [{"index": 0, "delta": {"content": text}, "finish_reason": None}]},
        {"choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]},
        {"choices": [], "usage": {"prompt_tokens": prompt, "completion_tokens": completion}},
    )


def never(request: httpx.Request) -> httpx.Response:
    raise AssertionError(f"nothing is sent: {request.url}")


class Server:
    def __init__(self, reply: bytes) -> None:
        self.reply = reply
        self.accepted = 0
        self.closed = 0  # connections the client closed
        self.sock = socket.create_server(("127.0.0.1", 0))
        self.url = f"http://127.0.0.1:{self.sock.getsockname()[1]}"
        self.threads: list[threading.Thread] = []

    def serve(self) -> None:
        while True:
            try:
                conn, _ = self.sock.accept()
            except OSError:
                return
            self.accepted += 1
            t = threading.Thread(target=self.hold, args=(conn,), daemon=True)
            self.threads.append(t)
            t.start()

    def hold(self, conn: socket.socket) -> None:
        conn.settimeout(10)
        try:
            conn.recv(65536)
            if self.reply:
                conn.sendall(self.reply)
            if b"connection: close" in self.reply:
                conn.shutdown(socket.SHUT_WR)
            while conn.recv(65536):
                pass
            self.closed += 1
        except ConnectionError:
            self.closed += 1
        except OSError:
            pass
        finally:
            conn.close()


@contextmanager
def serving(reply: bytes = b"") -> Iterator[Server]:
    server = Server(reply)
    thread = threading.Thread(target=server.serve, daemon=True)
    thread.start()
    try:
        yield server
    finally:
        server.sock.close()
        thread.join(2)


def settled(server: Server) -> None:
    """Every connection was closed by the client and no thread is left on one."""
    for t in server.threads:
        t.join(2)
    assert server.accepted >= 1 and server.closed == server.accepted
    assert not any(t.is_alive() for t in server.threads)
