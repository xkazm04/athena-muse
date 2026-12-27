"""Claude's API as it streams: the events of an answer, one by one."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import httpx

from athena.engine.claude_api import ClaudeApiEngine

KEY = "sk-ant-test-0123"


def sse(*events: dict[str, Any]) -> httpx.Response:
    body = "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def start(input_tokens: int = 10, **cache: int) -> dict[str, Any]:
    usage = {"input_tokens": input_tokens, "output_tokens": 1, **cache}
    return {"type": "message_start", "message": {"id": "msg_1", "model": "claude-sonnet-5-5", "usage": usage}}


def block(index: int, content: dict[str, Any]) -> dict[str, Any]:
    return {"type": "content_block_start", "index": index, "content_block": content}


def delta(index: int, step: dict[str, Any]) -> dict[str, Any]:
    return {"type": "content_block_delta", "index": index, "delta": step}


def stop_block(index: int) -> dict[str, Any]:
    return {"type": "content_block_stop", "index": index}


def end(stop_reason: str = "end_turn", output_tokens: int = 7) -> list[dict[str, Any]]:
    return [
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop_reason},
            "usage": {"output_tokens": output_tokens},
        },
        {"type": "message_stop"},
    ]


def engine(
    handler: Callable[[httpx.Request], httpx.Response], model: str = "claude-sonnet-5-5"
) -> ClaudeApiEngine:
    # A retry waits for nothing here: the waits themselves are checked in the hardening tests.
    return ClaudeApiEngine(KEY, model=model, transport=httpx.MockTransport(handler), wait=lambda _s: None)
