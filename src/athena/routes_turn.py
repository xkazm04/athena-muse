"""Routes over the engine and the turn: /engine, /engine/key, /engine/probe, /run and Stop on it, Settings'
(routes_settings.py), which shares this module's key custody and engine announcement, one engine before it
is chosen (routes_engines.py), and what she is asked in the first meeting (meeting.py)."""

from __future__ import annotations

import json
from collections.abc import AsyncGenerator
from contextlib import aclosing
from typing import Any

import httpx
from starlette.requests import Request
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import meeting, routes_engines, routes_settings, updates
from athena.app import Daemon
from athena.contracts import EngineId, EngineStatus, KeyProvider, TurnStopped
from athena.engine import Engine, EngineError, cli
from athena.errors import ApiError
from athena.keydesk import desk
from athena.keydesk import routes as routes_keys
from athena.keys import PROVIDERS, KeyStore
from athena.offloop import body_of
from athena.turn import execute, run_turn
from athena.usage.accounts import account_of

# Tests inject a mock transport here; the engine is built per request so it is read each time.
TRANSPORT: httpx.BaseTransport | None = None


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def _line(event: dict[str, Any]) -> bytes:
    return (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")


def _provider(raw: object) -> KeyProvider:
    for provider in PROVIDERS:
        if raw == provider:
            return provider
    raise ApiError("bad_request", f"provider must be one of {', '.join(PROVIDERS)}")


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)
    daemon.gate.set_executor(lambda card: execute(daemon, card))

    def current() -> EngineStatus:
        try:
            return engine_mod.daemon_status(daemon, keys)
        except EngineError as e:  # a bad ATHENA_ENGINE: say how to fix it
            raise ApiError("engine_unavailable", e.reason) from e

    def announce() -> EngineStatus:
        status = current()
        daemon.events.publish({"type": "engine", "status": status})
        return status

    def get_engine(_: Request) -> Response:
        return JSONResponse(current())

    def engine_key(request: Request) -> Response:
        # One sealed key per provider (ADR 0033 as amended); Meta's when none is named.
        if request.method == "DELETE":
            provider = _provider(request.query_params.get("provider", "meta"))
            keys.delete(provider)
            desk.note_gone(daemon, {"provider": provider, "kind": "model"})
        else:
            data = body_of(_body, request)
            key = data.get("key")
            if not isinstance(key, str):
                raise ApiError("bad_request", "send the key as text")
            provider = _provider(data.get("provider", "meta"))
            keys.save(key, provider)
            desk.note_saved(daemon, {"provider": provider, "kind": "model"}, checked=False)
        return JSONResponse(announce())

    def probe(_: Request) -> Response:
        cli.look_again()  # pressing Check is how a program just installed is found at once
        # Which engine was tried comes from the one choice function, even when building it failed.
        engine_id: EngineId | None
        try:
            engine_id = engine_mod.choose(keys, daemon.settings.engine_choice())
        except EngineError:
            engine_id = None
        tried: Engine | None = None
        try:
            engine = tried = engine_mod.for_daemon(daemon, keys, transport=TRANSPORT)
            result = engine.probe()  # a CLI engine's probe takes seconds
            model = result.get("model", engine.model)
        except EngineError as e:
            result = {"ok": False, "error": e.reason}
            model = engine_mod.engine_model(engine_id) if engine_id else ""
        if engine_id is None:
            return JSONResponse(result)  # nothing was called, so nothing to put on the ledger
        row: dict[str, Any] = {
            "surface": "probe",
            "space_id": "",
            "engine": engine_id,
            "model": model,
            "latency_ms": result.get("latency_ms", 0),
            "ok": result["ok"],
        }
        if "error" in result:
            row["error"] = result["error"]
        if tried is not None:
            row["account"] = account_of(daemon.store, tried)
        daemon.ledger.record(**row)
        return JSONResponse(result)

    def run(request: Request) -> Response:
        data = body_of(_body, request)
        text, space_id = data.get("text"), data.get("space_id", "")
        if not isinstance(text, str) or not isinstance(space_id, str):
            raise ApiError("bad_request", "send text and space_id as strings")
        try:  # the project's own engine when it has one (ADR 0032 as amended)
            engine = engine_mod.for_daemon(daemon, keys, space_id=space_id, transport=TRANSPORT)
        except EngineError as e:
            raise ApiError("engine_unavailable", e.reason) from e
        # raises the 4xx before any streaming; `exclude`: memories left out of this turn (ADR 0048);
        # `answers`: the person's picks of a need's asks, by ask id (LIFECYCLE.md §2)
        events = run_turn(
            daemon, engine, text, space_id, exclude=data.get("exclude"), answers=data.get("answers")
        )
        first = next(events)  # takes the project's turn slot now, so a busy project answers 409
        # ADR NEXT-f: the turn runs off the request; a window that leaves stops reading, not the turn
        turn = daemon.turns.drive(first, events)

        async def lines() -> AsyncGenerator[bytes]:
            async with aclosing(turn.heard()) as heard:
                async for event in heard:
                    yield _line(event)

        return StreamingResponse(lines(), media_type="application/x-ndjson")

    def stop_turn(request: Request) -> Response:
        turn_id = request.path_params["id"]
        stopped: TurnStopped = {"turn_id": turn_id, "stopped": daemon.turns.stop(turn_id)}
        return JSONResponse(stopped)

    return [
        Route("/engine", get_engine, methods=["GET"]),
        Route("/engine/key", engine_key, methods=["POST", "DELETE"]),
        Route("/engine/probe", probe, methods=["POST"]),
        Route("/run", run, methods=["POST"]),
        Route("/turns/{id}/stop", stop_turn, methods=["POST"]),
        *routes_settings.routes(daemon, keys, announce),
        *updates.routes(daemon),
        *routes_engines.routes(daemon, keys, lambda: TRANSPORT),
        *routes_keys.routes(daemon, keys),
        *meeting.routes(daemon, keys, lambda: TRANSPORT),
    ]
