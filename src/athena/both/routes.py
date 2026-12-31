"""The window's routes over a project on several computers (ADR 0206). Each reads tables, git or another
computer, so each works off the event loop. No paired computer reaches them. What they do, an app the person
signed for does too (`links.projects`, ADR 0231), but for declining and ending."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.offloop import body_of

if TYPE_CHECKING:
    from athena.app import Daemon


def _body(request: Request) -> dict[str, Any]:
    try:
        body = body_of(request.json)
    except ValueError:
        body = None
    if not isinstance(body, dict):
        raise ApiError("bad_request", "send a JSON object")
    return body


def routes(daemon: Daemon) -> list[BaseRoute]:
    both = daemon.both

    def of_space(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "POST":
            return JSONResponse(both.offer(space_id, _body(request).get("device")))
        return JSONResponse(both.stop(space_id) if request.method == "DELETE" else both.view(space_id))

    def charge(request: Request) -> Response:
        return JSONResponse(both.take_charge(request.path_params["id"]))

    def folder(request: Request) -> Response:
        return JSONResponse(both.point(request.path_params["id"], _body(request).get("path")))

    def kept(request: Request) -> Response:
        return JSONResponse(both.kept(request.path_params["id"]))

    def offers(request: Request) -> Response:
        return JSONResponse(both.offers(look=request.query_params.get("look") == "1"))

    def take(request: Request) -> Response:
        body = _body(request)
        taken = both.take_offer(
            request.path_params["id"], body.get("device"), body.get("path"), body.get("way")
        )
        return JSONResponse(taken, status_code=201)

    def decline(request: Request) -> Response:
        return JSONResponse(both.decline(request.path_params["id"], _body(request).get("device")))

    return [
        Route(ROUTES["space_both"], of_space, methods=["GET", "POST", "DELETE"]),
        Route(ROUTES["space_both_charge"], charge, methods=["POST"]),
        Route(ROUTES["space_both_folder"], folder, methods=["POST"]),
        Route(ROUTES["space_both_kept"], kept, methods=["GET"]),
        Route(ROUTES["both_offers"], offers, methods=["GET"]),
        Route(ROUTES["both_take"], take, methods=["POST"]),
        Route(ROUTES["both_decline"], decline, methods=["POST"]),
    ]
