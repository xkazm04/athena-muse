"""Routes over the agent runs (LIFECYCLE.md, 6). Each reads a table or starts and stops programs, so each
works off the event loop."""

from __future__ import annotations

from typing import TYPE_CHECKING, cast, get_args

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, RunAnswer, RunWay, Told
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon


async def _goal(request: Request) -> str | None:
    """The goal a "run now" names; None (an empty body too) means the top queued one."""
    raw = await request.body()
    if not raw.strip():
        return None
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    goal = data.get("goal")
    if goal is not None and not isinstance(goal, str):
        raise ApiError("bad_request", "goal is a goal's id")
    return goal or None


def routes(daemon: Daemon) -> list[BaseRoute]:
    runs = daemon.runs

    async def of_space(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(runs.view, space_id))
        goal = await _goal(request)
        started: RunAnswer = {"run": await run_in_threadpool(runs.begin, space_id, goal)}
        return JSONResponse(started)

    async def stop(request: Request) -> Response:
        stopped: RunAnswer = {"run": await run_in_threadpool(runs.stop, request.path_params["id"])}
        return JSONResponse(stopped)

    async def way(request: Request) -> Response:
        try:
            body = await request.json()
        except ValueError:
            body = None
        wanted = body.get("way") if isinstance(body, dict) else None
        if wanted not in get_args(RunWay):
            raise ApiError("bad_request", f"way is one of {', '.join(get_args(RunWay))}")
        said = await run_in_threadpool(runs.way, request.path_params["id"], cast("RunWay", wanted))
        told: Told = {"said": said.text, "said_code": said.code}
        return JSONResponse(told)

    return [
        Route(ROUTES["space_runs"], of_space, methods=["GET", "POST"]),
        Route(ROUTES["run_stop"], stop, methods=["POST"]),
        Route(ROUTES["run_way"], way, methods=["POST"]),
    ]
