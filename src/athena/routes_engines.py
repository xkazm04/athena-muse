"""Routes over one engine before it is chosen (ADR 0095): the models it offers, and the test call that
tries it, which in the first meeting carries the person's own first message (ADR 0113). Nothing here
chooses an engine or stores anything; the turn routes (routes_turn.py) hold the key custody and pass it in."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import httpx
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import meeting_words
from athena.app import Daemon
from athena.contracts import EngineId
from athena.driven import attended
from athena.engine import KEYED, LABELS, candidate, cli, models, sign_in
from athena.errors import ApiError
from athena.keys import KEY_MAX, KeyStore
from athena.spaces import MODEL_MAX


def engine_id(request: Request) -> EngineId:
    raw = str(request.path_params["id"])
    found = engine_mod.known(raw)
    if found is None:
        raise ApiError("unknown_ref", f"There is no engine {raw[: engine_mod.UNKNOWN_SHOWN]!r}")
    return found


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def _model(raw: object) -> str:
    if not isinstance(raw, str):
        raise ApiError("bad_request", "send the model as text")
    name = raw.strip()
    if len(name) > MODEL_MAX or any(c.isspace() for c in name):
        raise ApiError("bad_request", f"a model is a name without spaces, at most {MODEL_MAX} characters")
    return name


def _key(raw: object, engine: EngineId) -> str | None:
    """A key typed for this probe, checked as one being kept is (`KeyStore.save`), and never repeated."""
    if raw is None:
        return None
    if engine not in KEYED:
        raise ApiError("bad_request", f"{LABELS[engine]} does not take a key")
    if not isinstance(raw, str):
        raise ApiError("bad_request", "send the key as text")
    key = raw.strip()
    if not key:
        raise ApiError("bad_request", "the key is empty")
    if any(c.isspace() for c in key):
        raise ApiError("bad_request", "a key has no spaces in it; check what you pasted")
    if len(key) > KEY_MAX:
        raise ApiError("bad_request", "that is too long to be a key")
    return key


def _plan(daemon: Daemon, engine: EngineId) -> str | None:
    """The plan the Claude account in use names (ADR 0072), asked of Claude Code on this computer."""
    program = cli.which(engine_mod.PROGRAMS[engine]) if engine == "claude_code" else None
    if program is None:
        return None
    return sign_in.status(engine, program, daemon.usage.accounts.folder()).plan


def routes(
    daemon: Daemon, keys: KeyStore, transport: Callable[[], httpx.BaseTransport | None]
) -> list[BaseRoute]:
    async def engine_models(request: Request) -> Response:
        engine = engine_id(request)
        # the provider or the program is asked, which takes a moment: off the event loop
        listed = await run_in_threadpool(
            lambda: models.listing(
                engine,
                keys,
                local_only=daemon.settings.local_only(),
                transport=transport(),
                plan=_plan(daemon, engine),
            )
        )
        return JSONResponse(listed)

    async def candidate_probe(request: Request) -> Response:
        engine = engine_id(request)
        data = await _body(request)
        model = _model(data.get("model", ""))
        key = _key(data.get("key"), engine)
        first = meeting_words.said(data["text"]) if "text" in data else None
        preview = data.get("preview", False)
        if not isinstance(preview, bool):
            raise ApiError("bad_request", "preview is true or false")
        # a CLI engine is asked whether it is signed in, and the call takes seconds: off the event loop
        tried = await attended(
            request,
            lambda: candidate.try_engine(
                engine,
                keys,
                daemon.spend,
                model=model,
                key=key,
                first=first,
                preview=preview,
                local_only=daemon.settings.local_only(),
                transport=transport(),
                claude_folder=daemon.usage.accounts.folder(),
            ),
        )
        return JSONResponse(tried)

    return [
        Route("/engines/{id}/models", engine_models, methods=["GET"]),
        Route("/engines/{id}/probe", candidate_probe, methods=["POST"]),
    ]
