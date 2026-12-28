"""Routes over the labs (ADR 0101). Every change answers the whole lab and the round it made, with what
she began to prepare after it; only the person's own words (`say`) wait for a model."""

from __future__ import annotations

import json
from typing import Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission
from athena.app import Daemon
from athena.contracts import ROUTES, LabMoved
from athena.errors import ApiError
from athena.lab import places, session, think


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


def _ids(value: Any) -> list[str] | None:
    return value if isinstance(value, list) and all(isinstance(i, str) for i in value) else None


def _followed(daemon: Daemon, moved: LabMoved, *, undone: bool = False) -> LabMoved:
    """The person's move, with what she prepares after it already under way."""
    space_id = moved["lab"]["space_id"]
    think.after(daemon, space_id, undone=undone)
    return {**moved, "lab": session.view(daemon, space_id)}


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
            lambda: _followed(
                daemon, session.answer(daemon, request.path_params["id"], ask_id, option_id, skip=skip)
            )
        )
        return JSONResponse(moved)

    async def hand(request: Request) -> Response:
        changes = (await _body(request)).get("changes")
        if not isinstance(changes, list) or not changes:
            raise ApiError("bad_request", "send changes as a list")
        moved = await run_in_threadpool(
            lambda: _followed(daemon, session.hand(daemon, request.path_params["id"], changes))
        )
        return JSONResponse(moved)

    async def keep(request: Request) -> Response:
        body = await _body(request)
        ids, wanted = _ids(body.get("ids")), _flag(body, "keep")
        if not ids:
            raise ApiError("bad_request", "send ids as a list of points or areas")
        moved = await run_in_threadpool(
            lambda: _followed(daemon, session.keep(daemon, request.path_params["id"], ids, keep=wanted))
        )
        return JSONResponse(moved)

    async def say(request: Request) -> Response:
        """What they said, as changes: one model call, so it answers after seconds."""
        body = await _body(request)
        about, ask_id = _ids(body.get("about", [])), body.get("ask_id")
        if about is None or not (ask_id is None or isinstance(ask_id, str)):
            raise ApiError("bad_request", "send about as a list of points or areas, and one ask_id")
        moved = await run_in_threadpool(
            think.say, daemon, request.path_params["id"], body.get("text"), about, ask_id
        )
        return JSONResponse(moved)

    async def idea(request: Request) -> Response:
        take, p = _flag(await _body(request), "take"), request.path_params
        return JSONResponse(
            await run_in_threadpool(
                lambda: _followed(daemon, session.idea(daemon, p["id"], p["idea_id"], take=take))
            )
        )

    async def way(request: Request) -> Response:
        """Changes nothing of the design, and starts nothing."""
        chosen = (await _body(request)).get("way")
        return JSONResponse(await run_in_threadpool(session.way, daemon, request.path_params["id"], chosen))

    async def offer(request: Request) -> Response:
        body = await _body(request)
        take, leave = _ids(body.get("take")), _ids(body.get("leave"))
        if take is None or leave is None or not (take or leave):
            raise ApiError("bad_request", "send take and leave as lists of parts, with at least one in them")
        moved = await run_in_threadpool(
            lambda: _followed(daemon, session.settle(daemon, request.path_params["id"], take, leave))
        )
        return JSONResponse(moved)

    async def undo(request: Request) -> Response:
        space_id = request.path_params["id"]
        return JSONResponse(
            await run_in_threadpool(lambda: _followed(daemon, session.undo(daemon, space_id), undone=True))
        )

    async def again(request: Request) -> Response:
        space_id = request.path_params["id"]
        return JSONResponse(
            await run_in_threadpool(
                lambda: _followed(daemon, session.stand_again(daemon, space_id), undone=True)
            )
        )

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

    async def stands(request: Request) -> Response:
        """Where things stand on the canvas. The design did not move, so nothing follows."""
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(places.read, daemon, space_id))
        body = await _body(request)
        put, clear = body.get("set"), _ids(body.get("clear"))
        if not isinstance(put, list) or clear is None:
            raise ApiError("bad_request", "send set as a list of places and clear as a list of ids")
        rest = (body.get("settled"), body.get("look"))
        return JSONResponse(await run_in_threadpool(places.put, daemon, space_id, put, clear, *rest))

    return [
        Route(ROUTES["labs"], labs, methods=["GET", "POST"]),
        Route(ROUTES["lab"], lab, methods=["GET"]),
        Route(ROUTES["lab_answer"], answer, methods=["POST"]),
        Route(ROUTES["lab_say"], say, methods=["POST"]),
        Route(ROUTES["lab_hand"], hand, methods=["POST"]),
        Route(ROUTES["lab_keep"], keep, methods=["POST"]),
        Route(ROUTES["lab_idea"], idea, methods=["POST"]),
        Route(ROUTES["lab_undo"], undo, methods=["POST"]),
        Route(ROUTES["lab_again"], again, methods=["POST"]),
        Route(ROUTES["lab_think"], thinking, methods=["POST"]),
        Route(ROUTES["lab_stop"], stop, methods=["POST"]),
        Route(ROUTES["lab_rounds"], rounds, methods=["GET"]),
        Route(ROUTES["lab_way"], way, methods=["POST"]),
        Route(ROUTES["lab_offer"], offer, methods=["POST"]),
        Route(ROUTES["lab_places"], stands, methods=["GET", "PUT"]),
    ]
