"""Routes over the keys (ADR NEXT-uk). A key comes in with one of them and goes out with none. They share the
turn routes' key custody; a provider is asked in a worker thread."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.keydesk.desk import named
from athena.keys import KeyStore
from athena.offloop import body_of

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


def routes(daemon: Daemon, keys: KeyStore) -> list[BaseRoute]:
    desk = daemon.keydesk

    def view(_: Request) -> Response:
        return JSONResponse(desk.view(daemon, keys))

    def one(request: Request) -> Response:
        ref = named(request.path_params["kind"], request.path_params["provider"])
        if request.method == "DELETE":
            desk.remove(daemon, keys, ref)
            return view(request)
        return JSONResponse(desk.offer(daemon, keys, ref, body_of(_body, request).get("key")))

    def keep(request: Request) -> Response:
        return JSONResponse(desk.keep(daemon, keys, body_of(_body, request).get("held")))

    def close(_: Request) -> Response:
        desk.close()
        return JSONResponse({"ok": True})

    return [
        Route(ROUTES["keys"], view, methods=["GET"]),
        Route(ROUTES["keys_keep"], keep, methods=["POST"]),
        Route(ROUTES["keys_close"], close, methods=["POST"]),
        Route(ROUTES["key"], one, methods=["POST", "DELETE"]),
    ]
