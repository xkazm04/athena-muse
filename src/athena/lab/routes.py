"""Routes over the labs (ADR NEXT-a). Every change answers the whole lab and the round it made; only the
person's own words (`say`, planned) would wait for a model."""

from __future__ import annotations

import json
from typing import Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission
from athena.app import Daemon
from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.lab import session, think


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = json.loads(await request.body())
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def _flag(body: dict[str, Any], key: str) -> bool:
    value = body.get(key)
    if not isinstance(value, bool):
        raise ApiError("bad_request", f"{key} must be true or false")
    return value


def routes(daemon: Daemon) -> list[BaseRoute]:
    async def labs(request: Request) -> Response:
        if request.method == "GET":
            return JSONResponse({"labs": await run_in_threadpool(session.listed, daemon)})
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(session.start, daemon, body.get("sentence")), status_code=201
        )

    async def lab(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(session.view, daemon, request.path_params["id"]))

    async def answer(request: Request) -> Response:
        body = await _body(request)
        ask_id, option_id = body.get("ask_id"), body.get("option_id")
        skip = "skip" in body and _flag(body, "skip")
        if not isinstance(ask_id, str):
            raise ApiError("bad_request", "send the question's ask_id")
        if skip == isinstance(option_id, str):
            raise ApiError("bad_request", "send option_id or skip, one of them")
        moved = await run_in_threadpool(
            lambda: session.answer(daemon, request.path_params["id"], ask_id, option_id, skip=skip)
        )
        return JSONResponse(moved)

    async def keep(request: Request) -> Response:
        body = await _body(request)
        ids, wanted = body.get("ids"), _flag(body, "keep")
        if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
            raise ApiError("bad_request", "send ids as a list of points or areas")
        moved = await run_in_threadpool(
            lambda: session.keep(daemon, request.path_params["id"], ids, keep=wanted)
        )
        return JSONResponse(moved)

    async def idea(request: Request) -> Response:
        take, p = _flag(await _body(request), "take"), request.path_params
        return JSONResponse(
            await run_in_threadpool(lambda: session.idea(daemon, p["id"], p["idea_id"], take=take))
        )

    async def undo(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(session.undo, daemon, request.path_params["id"]))

    async def thinking(request: Request) -> Response:
        """Starts what is not under way and answers the lab at once, with what she is on."""
        space_id = request.path_params["id"]

        def begin() -> Any:
            session.view(daemon, space_id)  # unknown_ref first
            admission.admit(daemon, space_id, session.DOING)
            think.think(daemon, space_id)
            return session.view(daemon, space_id)

        return JSONResponse(await run_in_threadpool(begin))

    async def stop(request: Request) -> Response:
        """Ends what runs. Never refused for a closed project: nothing starts."""
        space_id = request.path_params["id"]

        def end() -> Any:
            session.view(daemon, space_id)  # unknown_ref first
            think.stop(daemon, space_id)
            return session.view(daemon, space_id)

        return JSONResponse(await run_in_threadpool(end))

    async def rounds(request: Request) -> Response:
        listed = await run_in_threadpool(session.rounds, daemon, request.path_params["id"])
        return JSONResponse({"rounds": listed})

    return [
        Route(ROUTES["labs"], labs, methods=["GET", "POST"]),
        Route(ROUTES["lab"], lab, methods=["GET"]),
        Route(ROUTES["lab_answer"], answer, methods=["POST"]),
        Route(ROUTES["lab_keep"], keep, methods=["POST"]),
        Route(ROUTES["lab_idea"], idea, methods=["POST"]),
        Route(ROUTES["lab_undo"], undo, methods=["POST"]),
        Route(ROUTES["lab_think"], thinking, methods=["POST"]),
        Route(ROUTES["lab_stop"], stop, methods=["POST"]),
        Route(ROUTES["lab_rounds"], rounds, methods=["GET"]),
    ]
