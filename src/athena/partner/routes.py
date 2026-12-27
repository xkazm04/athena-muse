"""The routes of the conversation outside any project (contracts/partner.py)."""

from __future__ import annotations

from typing import Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.contracts import ROUTES, PartnerView
from athena.errors import ApiError
from athena.partner import focus, opening, sight


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError as e:
        raise ApiError("bad_request", "send a JSON object") from e
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def routes(daemon: Daemon) -> list[BaseRoute]:
    async def view(_: Request) -> Response:
        def read() -> PartnerView:
            out: PartnerView = {"opened_today": opening.said_today(daemon)}
            if (now := focus.current(daemon)) is not None:
                out["focus"] = now
            return out

        return JSONResponse(await run_in_threadpool(read))

    async def correct(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(focus.correct, daemon, await _body(request)))

    async def opened(_: Request) -> Response:
        return JSONResponse(await run_in_threadpool(opening.open_day, daemon))

    async def switch(request: Request) -> Response:
        space_id = request.path_params["id"]
        on = (await _body(request)).get("on")
        updated = await run_in_threadpool(sight.switch, daemon, space_id, on)
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
        return JSONResponse(updated)

    return [
        Route(ROUTES["partner"], view, methods=["GET"]),
        Route(ROUTES["partner_focus"], correct, methods=["POST"]),
        Route(ROUTES["partner_opening"], opened, methods=["POST"]),
        Route(ROUTES["space_partner_sight"], switch, methods=["POST"]),
    ]
