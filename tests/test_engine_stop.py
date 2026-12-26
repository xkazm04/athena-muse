"""Stop and the time limit reach an HTTP engine wherever it is (ADR NEXT-p): waiting for the first byte,
between words, in a retry's wait. A mock transport cannot show this, so a real server on loopback accepts
and then says nothing, and sees the connection closed afterwards."""

from __future__ import annotations

import socket
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.codes import said
from athena.engine import EngineError, TextDelta
from athena.engine.claude_api import ClaudeApiEngine
from athena.engine.cli import STOPPED, CallLimits, Stop, call_limits, check_stopped
from athena.engine.meta import LocalEngine, MuseEngine
from athena.engine.openai_api import OpenAiEngine

HEAD = b"HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\n\r\n"
CHAT_WORD = b'data: {"choices":[{"delta":{"content":"Half"}}]}\n\n'
CLAUDE_WORD = (
    b'data: {"type":"message_start","message":{"usage":{"input_tokens":900}}}\n\n'
    b'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n'
    b'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Half"}}\n\n'
)


def busy(wait: float) -> bytes:
    return (
        f"HTTP/1.1 529 Busy\r\nretry-after: {wait}\r\ncontent-length: 0\r\nconnection: close\r\n\r\n"
    ).encode()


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


def engines(url: str) -> dict[str, Any]:
    return {
        "local": LocalEngine(None, model="llama3.2", base_url=url),
        "muse": MuseEngine("sk-1", model="muse-spark-1.3", base_url=url),
        "openai": OpenAiEngine("sk-1", base_url=url),
        "claude": ClaudeApiEngine("sk-1", base_url=url),
    }


NAMES = ("local", "muse", "openai", "claude")


def stopped_after(engine: Any, seconds: float) -> tuple[list[Any], str, float]:
    """Runs a call and presses Stop `seconds` in: what it handed back, its reason, and how long after."""
    cancel = threading.Event()
    pressed: list[float] = []

    def press() -> None:
        pressed.append(time.monotonic())
        cancel.set()

    timer = threading.Timer(seconds, press)
    got: list[Any] = []
    with call_limits(CallLimits(30, cancel)):
        timer.start()
        with pytest.raises(EngineError) as err:
            for item in engine.complete([{"role": "user", "content": "hi"}], []):
                got.append(item)
    return got, err.value.reason, time.monotonic() - pressed[0]


def settled(server: Server) -> None:
    """Every connection was closed by the client and no thread is left on one."""
    for t in server.threads:
        t.join(2)
    assert server.accepted >= 1 and server.closed == server.accepted
    assert not any(t.is_alive() for t in server.threads)


@pytest.mark.parametrize("name", NAMES)
def test_stop_while_waiting_for_the_first_byte(name: str) -> None:
    before = threading.active_count()
    with serving() as server:
        engine = engines(server.url)[name]
        got, reason, took = stopped_after(engine, 0.3)
        assert got == [] and reason == STOPPED and took < 1.0
        settled(server)
    assert threading.active_count() == before


@pytest.mark.parametrize("name", NAMES)
def test_stop_between_words(name: str) -> None:
    with serving(HEAD + (CLAUDE_WORD if name == "claude" else CHAT_WORD)) as server:
        got, reason, took = stopped_after(engines(server.url)[name], 0.5)
        assert [g.text for g in got if isinstance(g, TextDelta)] == ["Half"]
        assert reason == STOPPED and took < 1.0
        settled(server)


@pytest.mark.parametrize("name", ["openai", "claude"])
def test_stop_in_a_retrys_wait(name: str) -> None:
    with serving(busy(15)) as server:
        _, reason, took = stopped_after(engines(server.url)[name], 0.5)
        assert reason == STOPPED and took < 1.0 and server.accepted == 1


@pytest.mark.parametrize("name", NAMES)
def test_a_stop_already_pressed_sends_nothing(name: str) -> None:
    cancel = threading.Event()
    cancel.set()
    with serving() as server, call_limits(CallLimits(30, cancel)):
        with pytest.raises(EngineError, match="You stopped her"):
            list(engines(server.url)[name].complete([], []))
        assert server.accepted == 0


def test_a_stop_nobody_pressed_ends_the_call_in_its_own_words() -> None:
    overtaken, pressed = Stop(), threading.Event()
    overtaken.why = said("lab.overtaken")
    with call_limits(CallLimits(30, pressed)), call_limits(CallLimits(30, overtaken)):
        check_stopped()  # neither is set
        overtaken.set()
        for ends in (check_stopped, lambda: list(engines("http://127.0.0.1:9")["openai"].complete([], []))):
            with pytest.raises(EngineError) as err:
                ends()
            assert err.value.reason == "Your next step made this unnecessary."
            assert getattr(err.value, "code", None) == {"code": "lab.overtaken", "values": {}}
        pressed.set()  # the Stop of the work around it is the person's, and says so
        with pytest.raises(EngineError, match="You stopped her"):
            check_stopped()


@pytest.mark.parametrize("name", NAMES)
def test_the_time_limit_ends_a_silent_call_and_names_itself(name: str) -> None:
    with serving() as server, call_limits(CallLimits(1, named=True)):
        started = time.monotonic()
        with pytest.raises(EngineError) as err:
            list(engines(server.url)[name].complete([], []))
        assert 0.9 < time.monotonic() - started < 2.0
        assert "time limit of 1 seconds" in err.value.reason
        assert "End an answer that takes longer than this" in err.value.reason
        settled(server)


@pytest.mark.parametrize("name", ["openai", "claude"])
def test_the_time_limit_is_over_every_retry(name: str) -> None:
    with serving(busy(0.7)) as server, call_limits(CallLimits(1, named=True)):
        started = time.monotonic()
        with pytest.raises(EngineError, match="time limit of 1 seconds"):
            list(engines(server.url)[name].complete([], []))
        assert time.monotonic() - started < 2.0 and server.accepted == 2


def test_stop_ends_a_driven_turn_on_a_silent_model(daemon: Daemon) -> None:
    with serving() as server:
        engine = LocalEngine(None, model="llama3.2", base_url=server.url)
        events = turn.run_turn(daemon, engine, "hi", "")
        first = next(events)
        driven = daemon.turns.drive(first, events)
        time.sleep(0.4)
        pressed = time.monotonic()
        assert daemon.turns.stop(driven.turn_id)
        assert driven.ended.wait(2) and time.monotonic() - pressed < 1.0
        settled(server)
