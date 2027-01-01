"""Connected apps: a desktop app reaches Athena until the person revokes it (spark llm-tooling-wiring).

`/links`, `/links/{id}` and `/links/{id}/config` are the window's, behind the daemon's token. `/links/mcp`
is the apps': it is outside that guard (`server.OPEN_PATHS`) and checks the link's own token.
"""

from __future__ import annotations

import json

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import routes_turn
from athena.app import Daemon
from athena.contracts import ROUTES, LinkList
from athena.engine import Engine
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.links import door
from athena.links.tools import Desk
from athena.offloop import body_of
from athena.routines.host import Host

#: The route that checks its own bearer (a link's), not the daemon's token.
LINK_PATH = ROUTES["link_mcp"]
#: The most one message may hold: the longest question is far under it. And of an app that may bring a whole
#: page (`FRONT_BYTES_MAX`, each letter as JSON writes it).
BODY_MAX, PAGE_BODY_MAX = 256 * 1024, 3 * 1024 * 1024

_WRONG = "missing or wrong token, or this app was disconnected"


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)

    def engine_for(space_id: str = "") -> Engine:
        # the project's own engine when it has one (ADR 0032 as amended); raises EngineError
        return engine_mod.for_daemon(daemon, keys, space_id=space_id, transport=routes_turn.TRANSPORT)

    # The routines' claims are the daemon's, so this host and the lifespan's never overlap.
    desk = Desk(daemon, engine_for, Host(daemon, engine_for, engine_for=engine_for))

    async def serve(request: Request) -> Response:
        header = request.headers.get("authorization", "")
        given = header[7:].strip() if header.lower().startswith("bearer ") else ""
        asks = daemon.links.check(given) if given else None
        if asks is None:
            return ApiError("unauthorized", _WRONG).response()
        if request.method != "POST":
            return Response(status_code=405, headers={"Allow": "POST"})
        most = PAGE_BODY_MAX if "project_page_put" in asks.tools else BODY_MAX
        body = bytearray()
        async for chunk in request.stream():
            body += chunk
            if len(body) > most:
                return ApiError("bad_request", "that is too long for one message", status=413).response()
        try:
            message = json.loads(body)
        except (ValueError, RecursionError):
            return JSONResponse(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "not JSON"}}
            )
        link = daemon.links.check(given)  # read again: it may have been revoked while the body was read
        if link is None:
            return ApiError("unauthorized", _WRONG).response()
        answer = await run_in_threadpool(door.handle, desk, given, link, message)
        return Response(status_code=202) if answer is None else JSONResponse(answer)

    def index(request: Request) -> Response:
        if request.method == "GET":
            listed: LinkList = {"links": daemon.links.list()}
            return JSONResponse(listed)
        try:
            body = body_of(request.json)
        except ValueError:
            body = None
        return JSONResponse(daemon.links.add(daemon, body), status_code=201)

    def one(request: Request) -> Response:
        return JSONResponse(daemon.links.revoke(daemon, request.path_params["id"]))

    def config(request: Request) -> Response:
        return JSONResponse(daemon.links.config(request.path_params["id"]))

    return [
        Route(LINK_PATH, serve, methods=["POST", "GET", "DELETE"]),  # before /links/{id}, which it matches
        Route(ROUTES["links"], index, methods=["GET", "POST"]),
        Route(ROUTES["link"], one, methods=["DELETE"]),
        Route(ROUTES["link_config"], config, methods=["GET"]),
    ]
