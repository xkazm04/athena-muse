"""Routes over what a project may read, and what was read of a file (ADR NEXT-in)."""

from __future__ import annotations

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission
from athena.app import Daemon
from athena.contracts import ROUTES, FileItem
from athena.errors import ApiError
from athena.intake import reading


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

    async def read(request: Request) -> Response:
        space_id, file_id = there(request), str(request.path_params["file_id"])
        if request.method == "POST":
            days = request.query_params.get("days")
            return JSONResponse(await run_in_threadpool(again, space_id, file_id, days))
        asked = request.query_params
        start, limit = number(asked.get("start"), 0), number(asked.get("limit"), reading.SHOWN_MAX)
        found = await run_in_threadpool(
            lambda: reading.parts(daemon, space_id, file_id, at=asked.get("at", ""), start=start, limit=limit)
        )
        return JSONResponse(found)

    def again(space_id: str, file_id: str, days: str | None) -> FileItem:
        admission.admit(daemon, space_id, "nothing is read for it")
        if days is not None:
            return reading.order_days(daemon, space_id, file_id, days)
        item = daemon.files.get(space_id, file_id)
        reading.ask_again(daemon, space_id, item)
        return reading.begin(daemon, space_id, item)

    return [
        Route(ROUTES["space_reads"], reads, methods=["GET", "DELETE"]),
        Route(ROUTES["space_file_read"], read, methods=["GET", "POST"]),
    ]


def number(raw: str | None, otherwise: int) -> int:
    if raw is None:
        return otherwise
    if not raw.isdigit() or len(raw) > 9:
        raise ApiError("bad_request", "send start and limit as whole numbers")
    return int(raw)
