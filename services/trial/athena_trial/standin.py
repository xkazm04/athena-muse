"""A stand-in for Anthropic, for tests and for a try on one computer. It speaks the wire format
`athena.engine.claude_api` reads, answers with a few fixed words that say they are simulated, and costs
nothing. It is an httpx transport: the gateway's own client talks to it and nothing leaves the computer."""

from __future__ import annotations

import json
import secrets
from collections.abc import AsyncIterator, Iterable
from typing import Any

import anyio
import httpx

WORDS = (
    "This is a simulated answer of the trial's stand-in. Nobody at Anthropic was asked, and nothing was paid."
)


def sse(event: dict[str, Any]) -> bytes:
    return f"event: {event['type']}\ndata: {json.dumps(event)}\n\n".encode()


def start(model: str, input_tokens: int, **cache: int) -> dict[str, Any]:
    usage = {"input_tokens": input_tokens, "output_tokens": 1, **cache}
    message = {"id": f"msg_{secrets.token_hex(8)}", "type": "message", "role": "assistant", "model": model}
    return {
        "type": "message_start",
        "message": {**message, "content": [], "stop_reason": None, "usage": usage},
    }


def block(index: int, content: dict[str, Any]) -> dict[str, Any]:
    return {"type": "content_block_start", "index": index, "content_block": content}


def delta(index: int, step: dict[str, Any]) -> dict[str, Any]:
    return {"type": "content_block_delta", "index": index, "delta": step}


def text(index: int, words: Iterable[str]) -> list[dict[str, Any]]:
    said = [delta(index, {"type": "text_delta", "text": w}) for w in words]
    return [block(index, {"type": "text", "text": ""}), *said, {"type": "content_block_stop", "index": index}]


def end(stop_reason: str = "end_turn", output_tokens: int = 7, **details: Any) -> list[dict[str, Any]]:
    usage = {"output_tokens": output_tokens}
    return [
        {"type": "message_delta", "delta": {"stop_reason": stop_reason, **details}, "usage": usage},
        {"type": "message_stop"},
    ]


class Pieces(httpx.AsyncByteStream):
    """A body that comes piece by piece."""

    def __init__(self, pieces: AsyncIterator[bytes]) -> None:
        self._pieces = pieces

    def __aiter__(self) -> AsyncIterator[bytes]:
        return self._pieces


class StandIn(httpx.AsyncBaseTransport):
    def __init__(self, pause_s: float = 0.05) -> None:
        self._pause_s = pause_s

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(await request.aread() or b"{}")
        if request.url.path == "/v1/user_profiles":
            return httpx.Response(200, json={"type": "user_profile", "id": f"uprof_{secrets.token_hex(12)}"})
        if request.url.path != "/v1/messages":
            return httpx.Response(200, json={})
        model, words = body["model"], [f"{w} " for w in WORDS.split()]
        input_tokens = len(request.content) // 4 + 1
        if not body.get("stream"):
            begun = start(model, input_tokens)["message"]
            usage = {**begun["usage"], "output_tokens": 2 * len(words)}
            content = [{"type": "text", "text": WORDS}]
            return httpx.Response(
                200, json={**begun, "content": content, "stop_reason": "end_turn", "usage": usage}
            )

        async def pieces() -> AsyncIterator[bytes]:
            for event in [start(model, input_tokens), *text(0, words), *end(output_tokens=2 * len(words))]:
                yield sse(event)
                await anyio.sleep(self._pause_s)

        return httpx.Response(200, headers={"content-type": "text/event-stream"}, stream=Pieces(pieces()))
