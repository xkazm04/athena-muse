"""Routes of a need answered once (docs/features/needs.md): start one, the quiet list, keep, forget now."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, NeedAnswer, NeedForgotten, NeedKept, NeedList
from athena.errors import ApiError
from athena.needs import lifecycle

if TYPE_CHECKING:
    from athena.app import Daemon


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def routes(daemon: Daemon) -> list[BaseRoute]:
    async def needs(request: Request) -> Response:
        if request.method == "GET":
            listed: NeedList = {"needs": await run_in_threadpool(lifecycle.listed, daemon)}
            return JSONResponse(listed)
        body = await _body(request)
        need = await run_in_threadpool(lifecycle.start, daemon, body.get("text"), body.get("title"))
        made: NeedAnswer = {"need": need}
        return JSONResponse(made, status_code=201)

    async def need(request: Request) -> Response:
        await run_in_threadpool(lifecycle.forget, daemon, request.path_params["id"])
        gone: NeedForgotten = {"ok": True}
        return JSONResponse(gone)

    async def keep(request: Request) -> Response:
        body = await _body(request)
        space = await run_in_threadpool(lifecycle.keep, daemon, request.path_params["id"], body)
        kept: NeedKept = {"space": space}
        return JSONResponse(kept)

    return [
        Route(ROUTES["needs"], needs, methods=["GET", "POST"]),
        Route(ROUTES["need"], need, methods=["DELETE"]),
        Route(ROUTES["need_keep"], keep, methods=["POST"]),
    ]
