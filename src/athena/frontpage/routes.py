"""Routes over the page of a project added from a folder (ADR 0240). No route takes a page in: a connected app
brings it through its own door (`links.fronts`), and the person puts an earlier one back here."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, cast, get_args

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.contracts import ROUTES, FrontBackBody, FrontFirstBody, FrontKind, FrontShowBody
from athena.errors import ApiError
from athena.frontpage import show, store
from athena.offloop import body_of
from athena.pages import bodies


def routes(daemon: Daemon) -> list[BaseRoute]:
    def page(request: Request) -> Response:
        return JSONResponse(show.view(daemon, request.path_params["id"]))

    def ticket(request: Request) -> Response:
        body = body_of(bodies.read, request, FrontShowBody)
        daemon.spaces.get(request.path_params["id"])
        return JSONResponse(show.ticket(daemon, request.path_params["id"], body))

    def stamp(request: Request) -> Response:
        daemon.spaces.get(request.path_params["id"])
        return JSONResponse(show.now(daemon, request.path_params["id"]))

    def back(request: Request) -> Response:
        space_id, body = request.path_params["id"], body_of(bodies.read, request, FrontBackBody)
        store.back(daemon, space_id, body.get("n"))
        return JSONResponse(show.view(daemon, space_id))

    def first(request: Request) -> Response:
        space_id, body = request.path_params["id"], body_of(bodies.read, request, FrontFirstBody)
        daemon.spaces.get(space_id)
        store.opens_first(daemon, space_id, body["first"])
        return JSONResponse(show.view(daemon, space_id))

    def leads(request: Request) -> Response:
        kind, ref = request.query_params.get("kind", ""), request.query_params.get("id", "")
        if kind not in get_args(FrontKind):
            raise ApiError("bad_request", "kind is run, goal or work")
        return JSONResponse(show.leads(daemon, request.path_params["id"], cast("FrontKind", kind), ref))

    def at(key: str, endpoint: Callable[..., Any], method: str) -> Route:
        return Route(ROUTES[key], endpoint, methods=[method])

    return [
        at("space_front", page, "GET"),
        at("space_front_show", ticket, "POST"),
        at("space_front_stamp", stamp, "GET"),
        at("space_front_back", back, "POST"),
        at("space_front_first", first, "POST"),
        at("space_front_leads", leads, "GET"),
    ]
