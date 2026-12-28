"""Routes over what a project may read (ADR NEXT-in)."""

from __future__ import annotations

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission
from athena.app import Daemon
from athena.contracts import ROUTES
from athena.errors import ApiError


def routes(daemon: Daemon) -> list[BaseRoute]:
    def there(request: Request) -> str:
        space_id = str(request.path_params["id"])
        if not space_id or not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", admission.GONE)
        return space_id

    async def reads(request: Request) -> Response:
        space_id = there(request)
        if request.method == "GET":
            return JSONResponse({"reads": await run_in_threadpool(admission.reads, daemon, space_id)})
        kind, ref = request.query_params.get("kind", ""), request.query_params.get("ref", "")
        left = await run_in_threadpool(admission.take_back, daemon, space_id, kind, ref)
        return JSONResponse({"reads": left})

    return [Route(ROUTES["space_reads"], reads, methods=["GET", "DELETE"])]
