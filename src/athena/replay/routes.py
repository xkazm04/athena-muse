"""Routes over a project's judged examples (ADR 0053) and their replays (ADR 0054).

- GET /spaces/{id}/examples lists the examples without what the model read; GET
  /spaces/{id}/examples/{ex_id} answers one with it, redacted, as a replay sends it; DELETE takes one out.
- POST /spaces/{id}/replays starts a replay on two arms (202, the run as it starts; it works in the
  background), GET lists the project's replays without their cases; GET /replays/{id} answers one with
  each example's decisions side by side.
- GET /spaces/{id}/replay-hold answers whether the project replays before switching; POST sets it
  (`{on, bar?}`, ADR 0055).
- GET /spaces/{id}/report/savings replays three ways of keeping the report's layout over the project's
  record changes (simulated: nothing is composed).
"""

from __future__ import annotations

from typing import Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import routes_turn
from athena.app import Daemon
from athena.contracts import ROUTES, ExampleDeleted, ExampleList, ReplayHold, ReplayList
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.replay import examples, hold, savings
from athena.replay import run as replays


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return cast("dict[str, Any]", data)


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)

    async def index(request: Request) -> Response:
        space_id = str(request.path_params["id"])
        listed: ExampleList = {"examples": await run_in_threadpool(examples.listing, daemon, space_id)}
        return JSONResponse(listed)

    async def item(request: Request) -> Response:
        space_id, ex_id = str(request.path_params["id"]), str(request.path_params["ex_id"])
        if request.method == "DELETE":
            await run_in_threadpool(examples.delete, daemon, space_id, ex_id)
            deleted: ExampleDeleted = {"id": ex_id, "deleted": True}
            return JSONResponse(deleted)
        return JSONResponse(await run_in_threadpool(examples.one, daemon, space_id, ex_id))

    async def runs(request: Request) -> Response:
        space_id = str(request.path_params["id"])
        if request.method == "POST":
            body = await _body(request)
            started = await run_in_threadpool(
                replays.start, daemon, keys, space_id, body, routes_turn.TRANSPORT
            )
            return JSONResponse(started, status_code=202)
        listed: ReplayList = {"replays": await run_in_threadpool(replays.listing, daemon, space_id)}
        return JSONResponse(listed)

    async def one_run(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(replays.one, daemon, str(request.path_params["id"])))

    async def held(request: Request) -> Response:
        space_id = str(request.path_params["id"])
        if request.method == "POST":
            body = await _body(request)
            setting: ReplayHold = await run_in_threadpool(hold.set_setting, daemon, space_id, body)
            daemon.events.publish({"type": "space_changed", "space_id": space_id})
        else:
            setting = await run_in_threadpool(hold.setting, daemon, space_id)
        return JSONResponse(setting)

    async def saved(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(savings.savings, daemon, str(request.path_params["id"])))

    return [
        Route(ROUTES["space_examples"], index, methods=["GET"]),
        Route(ROUTES["space_example"], item, methods=["GET", "DELETE"]),
        Route(ROUTES["space_replays"], runs, methods=["GET", "POST"]),
        Route(ROUTES["replay"], one_run, methods=["GET"]),
        Route(ROUTES["space_replay_hold"], held, methods=["GET", "POST"]),
        Route(ROUTES["space_report_savings"], saved, methods=["GET"]),
    ]
