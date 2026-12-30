"""Routes of static projects (LIFECYCLE.md, 5): a project's schedules, what changed since the person
looked, and what keeps running with the window closed. Everything that reads the tables or starts a
program is off the event loop."""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, Routine, RoutineRemoved, StandingView
from athena.errors import ApiError
from athena.offloop import body_of
from athena.standing import awake, backstop, night, schedules, since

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


def routes(daemon: Daemon) -> list[BaseRoute]:
    def view() -> StandingView:
        out: StandingView = {
            "active": len(schedules.active(daemon)),
            "night": night.projects(daemon),
            "backstop": backstop.state(daemon),
            "awake": awake.state(daemon),
        }
        if daemon.renewal.renews():
            out["renews"] = True
        if shared := daemon.both.count():
            out["both"] = shared
        return out

    def add(space_id: str, body: dict[str, Any]) -> dict[str, Routine]:
        return {"routine": schedules.create(daemon, space_id, schedules.plan(daemon, space_id, body))}

    def removed(routine_id: str) -> RoutineRemoved:
        schedules.remove(daemon, routine_id)
        return {"ok": True}

    def answered(part: Callable[[Daemon, Any], None], agree: Any) -> StandingView:
        part(daemon, agree)
        return view()

    def space_schedules(request: Request) -> Response:
        body = body_of(_body, request)
        return JSONResponse(add(request.path_params["id"], body))

    def space_seen(request: Request) -> Response:
        until = body_of(_body, request).get("until") if body_of(request.body) else None
        return JSONResponse(since.seen(daemon, request.path_params["id"], until))

    def space_since(request: Request) -> Response:
        return JSONResponse(since.since(daemon, request.path_params["id"]))

    def standing(_: Request) -> Response:
        return JSONResponse(view())

    def standing_backstop(request: Request) -> Response:
        body = body_of(_body, request)
        return JSONResponse(answered(backstop.answer, body.get("agree")))

    def standing_awake(request: Request) -> Response:
        body = body_of(_body, request)
        return JSONResponse(answered(awake.answer, body.get("agree")))

    def routine_remove(request: Request) -> Response:
        return JSONResponse(removed(request.path_params["id"]))

    return [
        Route(ROUTES["space_schedules"], space_schedules, methods=["POST"]),
        Route(ROUTES["space_seen"], space_seen, methods=["POST"]),
        Route(ROUTES["space_since"], space_since, methods=["GET"]),
        Route(ROUTES["standing"], standing, methods=["GET"]),
        Route(ROUTES["standing_backstop"], standing_backstop, methods=["POST"]),
        Route(ROUTES["standing_awake"], standing_awake, methods=["POST"]),
        Route(ROUTES["routine"], routine_remove, methods=["DELETE"]),
    ]
