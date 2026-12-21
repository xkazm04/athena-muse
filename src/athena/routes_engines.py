"""Routes over one engine before it is chosen (ADR 0095): the models it offers. Nothing here chooses an
engine or stores anything; the turn routes (routes_turn.py) hold the key custody and pass it in."""

from __future__ import annotations

from collections.abc import Callable

import httpx
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import EngineId
from athena.engine import models
from athena.errors import ApiError
from athena.keys import KeyStore


def engine_id(request: Request) -> EngineId:
    raw = str(request.path_params["id"])
    found = engine_mod.known(raw)
    if found is None:
        raise ApiError("unknown_ref", f"There is no engine {raw[: engine_mod.UNKNOWN_SHOWN]!r}")
    return found


def routes(
    daemon: Daemon, keys: KeyStore, transport: Callable[[], httpx.BaseTransport | None]
) -> list[BaseRoute]:
    async def engine_models(request: Request) -> Response:
        engine = engine_id(request)
        # the provider or the program is asked, which takes a moment: off the event loop
        listed = await run_in_threadpool(
            models.listing,
            engine,
            keys,
            local_only=daemon.settings.local_only(),
            transport=transport(),
        )
        return JSONResponse(listed)

    return [Route("/engines/{id}/models", engine_models, methods=["GET"])]
