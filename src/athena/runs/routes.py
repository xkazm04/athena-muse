"""Routes over the agent runs (LIFECYCLE.md, 6). Each reads a table or starts and stops programs, so each
works off the event loop."""

from __future__ import annotations

from typing import TYPE_CHECKING, cast, get_args

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, RunAnswer, RunWay, Told
from athena.errors import ApiError
from athena.offloop import body_of

if TYPE_CHECKING:
    from athena.app import Daemon


def _goal(request: Request) -> str | None:
    """The goal a "run now" names; None (an empty body too) means the top queued one."""
    raw = body_of(request.body)
    if not raw.strip():
        return None
    try:
        data = body_of(request.json)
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

    def of_space(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(runs.view(space_id))
        goal = _goal(request)
        started: RunAnswer = {"run": runs.begin(space_id, goal)}
        return JSONResponse(started)

    def puts_in(request: Request) -> Response:
        """The window's door to the standing word that finished work goes in (ADR 0213)."""
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(runs.putting.view(space_id))
        if request.method == "DELETE":
            return JSONResponse(runs.putting.take_back(space_id))
        try:
            body = body_of(request.json)
        except ValueError:
            body = None
        if not isinstance(body, dict):
            raise ApiError("bad_request", "send a JSON object")
        given = runs.putting.give(
            space_id, body.get("branch"), body.get("push"), body.get("remote"), body.get("open")
        )
        return JSONResponse(given)

    def stop(request: Request) -> Response:
        stopped: RunAnswer = {"run": runs.stop(request.path_params["id"])}
        return JSONResponse(stopped)

    def way(request: Request) -> Response:
        try:
            body = body_of(request.json)
        except ValueError:
            body = None
        wanted = body.get("way") if isinstance(body, dict) else None
        if wanted not in get_args(RunWay):
            raise ApiError("bad_request", f"way is one of {', '.join(get_args(RunWay))}")
        said = runs.way(request.path_params["id"], cast("RunWay", wanted))
        told: Told = {"said": said.text, "said_code": said.code}
        return JSONResponse(told)

    return [
        Route(ROUTES["space_runs"], of_space, methods=["GET", "POST"]),
        Route(ROUTES["space_puts_in"], puts_in, methods=["GET", "POST", "DELETE"]),
        Route(ROUTES["run_stop"], stop, methods=["POST"]),
        Route(ROUTES["run_way"], way, methods=["POST"]),
    ]
