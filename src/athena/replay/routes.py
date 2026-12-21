"""Routes over a project's judged examples (ADR 0053): GET /spaces/{id}/examples lists them without what
the model read; GET /spaces/{id}/examples/{ex_id} answers one with it, redacted, as a replay would send
it; DELETE takes one out."""

from __future__ import annotations

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.contracts import ROUTES, ExampleList
from athena.replay import examples


def routes(daemon: Daemon) -> list[BaseRoute]:
    async def index(request: Request) -> Response:
        space_id = str(request.path_params["id"])
        listed: ExampleList = {"examples": await run_in_threadpool(examples.listing, daemon, space_id)}
        return JSONResponse(listed)

    async def item(request: Request) -> Response:
        space_id, ex_id = str(request.path_params["id"]), str(request.path_params["ex_id"])
        if request.method == "DELETE":
            await run_in_threadpool(examples.delete, daemon, space_id, ex_id)
            return JSONResponse({"id": ex_id, "deleted": True})
        return JSONResponse(await run_in_threadpool(examples.one, daemon, space_id, ex_id))

    return [
        Route(ROUTES["space_examples"], index, methods=["GET"]),
        Route(ROUTES["space_example"], item, methods=["GET", "DELETE"]),
    ]
