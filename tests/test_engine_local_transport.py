"""An engine called on this computer is called directly (ADR 0059): proxy variables in the environment
are ignored, no redirect is followed, and the local engine checks its destination on every call.

The two servers here are real, on loopback: one stands in for the model, the other for a proxy that
the environment names. Nothing leaves the computer."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import httpx
import pytest

from athena.engine import EngineError, TextDelta
from athena.engine.meta import LocalEngine, MuseEngine

PROXY_VARS = ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy")
NO_PROXY_VARS = ("NO_PROXY", "no_proxy")
KEY = "sk-test-loopback-0789"


def _sse(text: str) -> bytes:
    chunks = [
        {"choices": [{"delta": {"content": text}}]},
        {"choices": [], "usage": {"prompt_tokens": 3, "completion_tokens": 1}},
    ]
    return ("".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n").encode()


@contextmanager
def serving(answer: Any) -> Iterator[tuple[str, list[dict[str, str]]]]:
    """A loopback HTTP server that records each request (its target line and headers) and answers
    with `answer(path) -> (status, headers, body)`."""
    seen: list[dict[str, str]] = []

    class Handler(BaseHTTPRequestHandler):
        def _any(self) -> None:
            length = int(self.headers.get("content-length") or 0)
            if length:
                self.rfile.read(length)
            seen.append({"target": self.path, **{k.lower(): v for k, v in self.headers.items()}})
            status, headers, body = answer(self.path)
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        do_GET = do_POST = do_CONNECT = _any

        def log_message(self, *_: Any) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}", seen
    finally:
        server.shutdown()
        server.server_close()


def model_answer(_: str) -> tuple[int, dict[str, str], bytes]:
    return 200, {"content-type": "text/event-stream"}, _sse("from the model")


def proxy_answer(_: str) -> tuple[int, dict[str, str], bytes]:
    return 502, {"content-type": "text/plain"}, b"the proxy"


@pytest.fixture
def proxied(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[dict[str, str]]]:
    """The environment names a proxy for every scheme, with no bypass; answers what reached it."""
    for name in NO_PROXY_VARS:
        monkeypatch.delenv(name, raising=False)
    with serving(proxy_answer) as (proxy, seen):
        for name in PROXY_VARS:
            monkeypatch.setenv(name, proxy)
        yield seen


@pytest.mark.parametrize("flavour", ["local", "muse"])
def test_an_engine_on_this_computer_ignores_proxy_variables(
    proxied: list[dict[str, str]], flavour: str
) -> None:
    with serving(model_answer) as (model, reached):
        engine = (
            LocalEngine(None, model="llama3.2", base_url=f"{model}/v1")
            if flavour == "local"
            else MuseEngine(KEY, model="muse-spark-1.3", base_url=f"{model}/v1")  # a local stand-in
        )
        out = list(engine.complete([{"role": "user", "content": "hi"}], []))
    assert [c.text for c in out if isinstance(c, TextDelta)] == ["from the model"]
    assert proxied == []  # neither the words nor the key went through the proxy
    assert len(reached) == 1 and reached[0]["target"] == "/v1/chat/completions"
    with serving(model_answer) as (model, reached):
        probe = LocalEngine(None, model="llama3.2", base_url=f"{model}/v1").probe()
    assert probe["ok"] is True and proxied == [] and len(reached) == 1


@pytest.mark.parametrize("status", [301, 302, 307, 308])
def test_a_redirect_is_refused_never_followed(status: int) -> None:
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        return httpx.Response(status, headers={"location": "http://198.51.100.7/v1/chat/completions"})

    engine = LocalEngine(None, model="llama3.2", base_url="http://127.0.0.1:11434/v1")
    engine._transport = httpx.MockTransport(handler)
    with pytest.raises(EngineError) as e:
        list(engine.complete([{"role": "user", "content": "hi"}], []))
    assert "redirect" in e.value.reason and "198.51.100.7" in e.value.reason
    assert "does not follow" in e.value.reason
    assert len(seen) == 1  # one request, to this computer; nothing to the redirect's host
    assert engine.probe() == {"ok": False, "error": e.value.reason}
    assert len(seen) == 2


@pytest.mark.parametrize("url", ["http://192.0.2.10:11434/v1", "https://ollama.example.test/v1"])
def test_the_local_engine_checks_its_destination_on_every_call(url: str) -> None:
    # Built around `build_engine`'s check (a caller holding an engine, a base changed later): the
    # engine itself refuses before anything is sent.
    seen: list[httpx.Request] = []
    engine = LocalEngine(
        None,
        model="llama3.2",
        base_url=url,
        transport=httpx.MockTransport(lambda r: seen.append(r) or httpx.Response(200)),
    )
    host = httpx.URL(url).host
    with pytest.raises(EngineError) as e:
        list(engine.complete([{"role": "user", "content": "hi"}], []))
    assert host in e.value.reason and "not this computer" in e.value.reason
    assert engine.probe() == {"ok": False, "error": e.value.reason}
    assert seen == []
