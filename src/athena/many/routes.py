"""Routes of all the person's projects at once (ADR 0189): the look over the folder they lie in, and the one
list to check."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.many.checklist import Checklist
from athena.offloop import body_of

if TYPE_CHECKING:
    from athena.app import Daemon


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = json.loads(await request.body())
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def routes(daemon: Daemon) -> list[BaseRoute]:
    held = Checklist(daemon)

    def many(request: Request) -> Response:
        if request.method == "POST":
            return JSONResponse(held.look(body_of(_body, request).get("path")), status_code=202)
        if request.method == "DELETE":
            return JSONResponse(held.forget())
        return JSONResponse(held.view())

    def stop(request: Request) -> Response:
        return JSONResponse(held.stop())

    def change(request: Request) -> Response:
        return JSONResponse(held.change(body_of(_body, request)))

    return [
        Route(ROUTES["many"], many, methods=["GET", "POST", "DELETE"]),
        Route(ROUTES["many_stop"], stop, methods=["POST"]),
        Route(ROUTES["many_change"], change, methods=["POST"]),
    ]
