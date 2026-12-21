"""Chat Completions (OpenAI-compatible), streamed, with a non-streamed fallback: Muse over Meta's API,
and a local model on this computer (Ollama's `/v1`, ADR 0034). One client; each flavour names itself
in its errors, so a refusal says who refused.

Every HTTP engine's client comes from `http_client` (ADR 0059): it follows no redirect, and an address
on this computer is called directly, never through a proxy the environment names. The local engine
also checks where each request goes, on every call."""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Iterator
from typing import Any
from urllib.parse import urlsplit

import httpx

from athena.clock import mint
from athena.contracts import EngineId, Probe
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.engine.manifest import endpoint_refusal, is_loopback, manifest

TIMEOUT = httpx.Timeout(60.0, connect=10.0)
MAX_TOKENS = 8192  # the most one reply may run to; a spend estimate reserves this much output


def _host(url: str) -> str:
    try:
        return (urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""


def http_client(
    base: str,
    *,
    timeout: httpx.Timeout,
    transport: httpx.BaseTransport | None = None,
    on_request: Callable[[httpx.Request], None] | None = None,
) -> httpx.Client:
    """The client an HTTP engine calls `base` with (ADR 0059). It follows no redirect. When `base` is
    on this computer, proxy variables in the environment are not read (`trust_env=False`): a proxy
    may sit off this computer, and would carry the words, and a key over plain http, away with it. A
    cloud host keeps the environment's proxy, which tunnels https to the same host. `on_request` sees
    every request before it is sent, and may raise to stop it."""
    hooks: dict[str, list[Callable[..., Any]]] = {"request": [on_request]} if on_request else {}
    return httpx.Client(
        timeout=timeout,
        transport=transport,
        follow_redirects=False,
        trust_env=not is_loopback(_host(base)),
        event_hooks=hooks,
    )


def redirected(resp: httpx.Response, who: str) -> EngineError:
    """The stop for a redirect answer: no engine follows one, so nothing more is sent."""
    who = who[:1].upper() + who[1:]
    where = _host(resp.headers.get("location", "")) or "another address"
    return EngineError(
        f"{who} answered with a redirect to {where}; Athena does not follow it, so nothing more was sent"
    )


def _http_error(status: int, who: str = "Meta") -> EngineError:
    who = who[:1].upper() + who[1:]  # it starts the sentence
    if status in (401, 403):
        return EngineError(f"{who} refused the key")
    if status == 429:
        return EngineError(f"{who} is rate limiting; try again in a minute")
    return EngineError(f"{who} answered with an error ({status})")


def _args(raw: str) -> dict[str, Any]:
    try:
        value = json.loads(raw) if raw.strip() else {}
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def _usage(raw: Any) -> Usage | None:
    """The call's usage when the reply reports both counts, else None: unknown usage stays unknown, so
    the call keeps its spend estimate rather than costing $0 (ADR 0059, ADR 0062). A stream chunk
    without counts therefore never replaces the counts an earlier chunk reported."""
    if not isinstance(raw, dict) or raw.get("prompt_tokens") is None or raw.get("completion_tokens") is None:
        return None
    return Usage(int(raw["prompt_tokens"]), int(raw["completion_tokens"]))


class ChatEngine:
    """The OpenAI-shaped client both flavours share. `_who` names the far side in every error."""

    id: EngineId
    simulated = False
    cost_estimated: bool
    _who: str
    #: The most one reply may run to, sent with every call: what a spend estimate reserves (ADR 0043).
    max_tokens = MAX_TOKENS

    def __init__(
        self, key: str | None, *, model: str, base_url: str, transport: httpx.BaseTransport | None = None
    ) -> None:
        self._key = key
        self.model = model
        self._base = base_url.rstrip("/")
        self._transport = transport

    def __repr__(self) -> str:
        return f"{type(self).__name__}(model={self.model!r}, key=***)"

    def _client(self) -> httpx.Client:
        return http_client(self._base, timeout=TIMEOUT, transport=self._transport, on_request=self._check)

    def _check(self, request: httpx.Request) -> None:
        """Every request before it is sent; the local engine holds each one to this computer."""

    def _refused(self) -> str | None:
        """Why this engine will not call its address now; None when it may (the local engine's rule)."""
        return None

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self._key:
            headers["Authorization"] = f"Bearer {self._key}"
        return headers

    def _error(self, status: int) -> EngineError:
        return _http_error(status, self._who)

    def _unreachable(self) -> str:
        return f"Could not reach {self._who}"

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        body: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "stream": True,
            "max_tokens": self.max_tokens,
        }
        if tools:
            body["tools"] = tools
        refused = self._refused()
        if refused is not None:
            raise EngineError(refused)
        try:
            with self._client() as client:
                for with_usage in (True, False):
                    if with_usage:
                        body["stream_options"] = {"include_usage": True}
                    else:
                        body.pop("stream_options", None)
                    with client.stream(
                        "POST", f"{self._base}/chat/completions", json=body, headers=self._headers()
                    ) as resp:
                        if resp.status_code >= 400:
                            text = resp.read().decode("utf-8", "replace")
                            if resp.status_code == 400 and with_usage and "stream_options" in text:
                                continue  # the API will not take usage on the stream; ask once without
                            raise self._error(resp.status_code)
                        if resp.is_redirect:
                            raise redirected(resp, self._who)
                        if "application/json" in resp.headers.get("content-type", ""):
                            yield from self._whole(json.loads(resp.read()))
                        else:
                            yield from self._sse(resp)
                        return
        except httpx.HTTPError as e:
            raise EngineError(self._unreachable()) from e

    def _whole(self, data: Any) -> Iterator[TextDelta | ToolCall | Usage]:
        try:
            message = data["choices"][0]["message"]
        except (KeyError, IndexError, TypeError) as e:
            who = self._who[:1].upper() + self._who[1:]
            raise EngineError(f"{who} sent a reply Athena could not read") from e
        if message.get("content"):
            yield TextDelta(str(message["content"]))
        for tc in message.get("tool_calls") or []:
            fn = tc.get("function") or {}
            call_id = str(tc.get("id") or mint("call_"))
            yield ToolCall(call_id, str(fn.get("name") or ""), _args(fn.get("arguments") or ""))
        usage = _usage(data.get("usage"))
        if usage:
            yield usage

    def _sse(self, resp: httpx.Response) -> Iterator[TextDelta | ToolCall | Usage]:
        calls: dict[int, dict[str, str]] = {}
        usage: Usage | None = None
        for line in resp.iter_lines():
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                break
            try:
                chunk = json.loads(payload)
            except ValueError:
                continue
            usage = _usage(chunk.get("usage")) or usage
            for choice in chunk.get("choices") or []:
                delta = choice.get("delta") or {}
                if delta.get("content"):
                    yield TextDelta(str(delta["content"]))
                for tc in delta.get("tool_calls") or []:
                    slot = calls.setdefault(int(tc.get("index") or 0), {"id": "", "name": "", "args": ""})
                    slot["id"] = str(tc.get("id") or slot["id"])
                    fn = tc.get("function") or {}
                    slot["name"] += str(fn.get("name") or "")
                    slot["args"] += str(fn.get("arguments") or "")
        for _, slot in sorted(calls.items()):
            yield ToolCall(slot["id"] or mint("call_"), slot["name"], _args(slot["args"]))
        if usage:
            yield usage

    def probe(self) -> Probe:
        body = {"model": self.model, "messages": [{"role": "user", "content": "ping"}], "max_tokens": 1}
        refused = self._refused()
        if refused is not None:
            return {"ok": False, "error": refused}
        started = time.monotonic()
        try:
            with self._client() as client:
                resp = client.post(f"{self._base}/chat/completions", json=body, headers=self._headers())
            if resp.status_code >= 400:
                raise self._error(resp.status_code)
            if resp.is_redirect:
                raise redirected(resp, self._who)
        except httpx.HTTPError:
            return {"ok": False, "error": self._unreachable()}
        except EngineError as e:
            return {"ok": False, "error": e.reason}
        return {"ok": True, "model": self.model, "latency_ms": int((time.monotonic() - started) * 1000)}


class MuseEngine(ChatEngine):
    """Muse over Meta's API, on the person's key; priced from prices.py, an estimate."""

    id: EngineId = "muse"
    cost_estimated = True
    _who = "Meta"

    def __init__(
        self, key: str, *, model: str, base_url: str, transport: httpx.BaseTransport | None = None
    ) -> None:
        super().__init__(key, model=model, base_url=base_url, transport=transport)


class LocalEngine(ChatEngine):
    """A model on this computer behind an OpenAI-compatible endpoint (Ollama's `/v1` by default). No
    key, no bill: its calls are unpriced, never $0. The endpoint is held to loopback where it is
    built (`build_engine`, the manifest's rule), and again on every call and every request (ADR 0059),
    so an engine kept past a change, or built around the check, still sends nothing away."""

    id: EngineId = "local"
    cost_estimated = False
    _who = "the local model"

    def _refused(self) -> str | None:
        return endpoint_refusal(manifest(self.id), self._base, "ATHENA_LOCAL_URL")

    def _check(self, request: httpx.Request) -> None:
        if not is_loopback(request.url.host):
            raise EngineError(
                f"The local model's request was about to go to {request.url.host}, which is not this "
                "computer; Athena stopped it, so your words stayed here"
            )

    def _error(self, status: int) -> EngineError:
        if status == 404:  # Ollama answers 404 for a model it has not pulled
            return EngineError(
                f"The local model {self.model} is not there; pull it first (ollama pull {self.model})"
            )
        return super()._error(status)

    def _unreachable(self) -> str:
        return (
            f"Could not reach the local model at {self._base}; is Ollama (or another local server) running?"
        )
