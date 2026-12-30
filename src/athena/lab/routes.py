"""Routes over the labs (ADR 0101). Every change answers the whole lab and the round it made, with what
she began to prepare after it; only the person's own words (`say`) wait for a model."""

from __future__ import annotations

import json
from typing import Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission
from athena.app import Daemon
from athena.contracts import ROUTES, LabMoved
from athena.errors import ApiError
from athena.lab import beside, places, session, think
from athena.offloop import body_of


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
    def labs(request: Request) -> Response:
        if request.method == "GET":
            return JSONResponse({"labs": session.listed(daemon)})
        body = body_of(_body, request)
        return JSONResponse(session.start(daemon, body.get("sentence")), status_code=201)

    def lab(request: Request) -> Response:
        return JSONResponse(session.view(daemon, request.path_params["id"]))

    def answer(request: Request) -> Response:
        body = body_of(_body, request)
        ask_id, option_id = body.get("ask_id"), body.get("option_id")
        skip = "skip" in body and _flag(body, "skip")
        if not isinstance(ask_id, str):
            raise ApiError("bad_request", "send the question's ask_id")
        if skip == isinstance(option_id, str):
            raise ApiError("bad_request", "send option_id or skip, one of them")
        moved = _followed(
            daemon, session.answer(daemon, request.path_params["id"], ask_id, option_id, skip=skip)
        )
        return JSONResponse(moved)

    def hand(request: Request) -> Response:
        changes = body_of(_body, request).get("changes")
        if not isinstance(changes, list) or not changes:
            raise ApiError("bad_request", "send changes as a list")
        return JSONResponse(_followed(daemon, session.hand(daemon, request.path_params["id"], changes)))

    def keep(request: Request) -> Response:
        body = body_of(_body, request)
        ids, wanted = _ids(body.get("ids")), _flag(body, "keep")
        if not ids:
            raise ApiError("bad_request", "send ids as a list of points or areas")
        moved = _followed(daemon, session.keep(daemon, request.path_params["id"], ids, keep=wanted))
        return JSONResponse(moved)

    def say(request: Request) -> Response:
        """What they said, as changes: one model call, so it answers after seconds."""
        body = body_of(_body, request)
        about, ask_id, option_id = _ids(body.get("about", [])), body.get("ask_id"), body.get("option_id")
        if about is None or not (ask_id is None or isinstance(ask_id, str)):
            raise ApiError("bad_request", "send about as a list of points or areas, and one ask_id")
        if option_id is not None and not (isinstance(option_id, str) and ask_id):
            raise ApiError("bad_request", "send option_id with the ask_id of its question")
        first = body.get("first") is True
        moved = think.say(
            daemon, request.path_params["id"], body.get("text"), about, ask_id, option_id, first=first
        )
        return JSONResponse(moved)

    def idea(request: Request) -> Response:
        take, p = _flag(body_of(_body, request), "take"), request.path_params
        return JSONResponse(_followed(daemon, session.idea(daemon, p["id"], p["idea_id"], take=take)))

    def way(request: Request) -> Response:
        """Changes nothing of the design, and starts nothing."""
        chosen = body_of(_body, request).get("way")
        return JSONResponse(session.way(daemon, request.path_params["id"], chosen))

    def offer(request: Request) -> Response:
        body = body_of(_body, request)
        take, leave = _ids(body.get("take")), _ids(body.get("leave"))
        if take is None or leave is None or not (take or leave):
            raise ApiError("bad_request", "send take and leave as lists of parts, with at least one in them")
        return JSONResponse(_followed(daemon, session.settle(daemon, request.path_params["id"], take, leave)))

    def undo(request: Request) -> Response:
        space_id = request.path_params["id"]
        return JSONResponse(_followed(daemon, session.undo(daemon, space_id), undone=True))

    def again(request: Request) -> Response:
        space_id = request.path_params["id"]
        return JSONResponse(_followed(daemon, session.stand_again(daemon, space_id), undone=True))

    def thinking(request: Request) -> Response:
        """Starts what is not under way and answers the lab at once, with what she is on."""
        space_id = request.path_params["id"]

        def begin() -> Any:
            session.view(daemon, space_id)  # unknown_ref first
            admission.admit(daemon, space_id, session.DOING)
            think.think(daemon, space_id)
            return session.view(daemon, space_id)

        return JSONResponse(begin())

    def sheet(request: Request) -> Response:
        """Begins to write the design on one page and answers the lab at once; the page comes with it."""
        space_id = request.path_params["id"]
        session.view(daemon, space_id)  # unknown_ref first
        think.sheet(daemon, space_id)
        return JSONResponse(session.view(daemon, space_id))

    def besides(request: Request) -> Response:
        """The tool the thing is built with. `bring` waits for a model, `propose` writes there."""
        body, space_id = body_of(_body, request), request.path_params["id"]
        do, at, keys = body.get("do"), body.get("address"), _ids(body.get("keys", []))
        if do == "games":
            return JSONResponse(beside.games(daemon, space_id, at))
        if do == "connect":
            return JSONResponse(beside.connect(daemon, space_id, at, body.get("game")))
        if do == "leave":
            return JSONResponse(beside.leave(daemon, space_id))
        if do == "look":
            return JSONResponse(beside.look(daemon, space_id))
        if do == "compare":
            beside.compare(daemon, space_id)
            think.think(daemon, space_id)
            return JSONResponse(session.view(daemon, space_id))
        if do == "fits" and keys:
            return JSONResponse(beside.fits(daemon, space_id, keys))
        if do == "bring" and keys and len(keys) == 1:
            return JSONResponse(beside.bring(daemon, space_id, keys[0]))
        if do == "propose" and keys and len(keys) == 1:
            return JSONResponse(beside.propose(daemon, space_id, keys[0], body.get("words")))
        raise ApiError("bad_request", "send do, and the keys it is about")

    def stop(request: Request) -> Response:
        """Ends what runs. Never refused for a closed project: nothing starts."""
        space_id = request.path_params["id"]

        def end() -> Any:
            session.view(daemon, space_id)  # unknown_ref first
            think.stop(daemon, space_id)
            return session.view(daemon, space_id)

        return JSONResponse(end())

    def rounds(request: Request) -> Response:
        listed = session.rounds(daemon, request.path_params["id"])
        return JSONResponse({"rounds": listed})

    def stands(request: Request) -> Response:
        """How the map was left. The design did not move, so nothing follows."""
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(places.read(daemon, space_id))
        return JSONResponse(places.put(daemon, space_id, body_of(_body, request)))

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
        Route(ROUTES["lab_sheet"], sheet, methods=["POST"]),
        Route(ROUTES["lab_beside"], besides, methods=["POST"]),
        Route(ROUTES["lab_rounds"], rounds, methods=["GET"]),
        Route(ROUTES["lab_way"], way, methods=["POST"]),
        Route(ROUTES["lab_offer"], offer, methods=["POST"]),
        Route(ROUTES["lab_places"], stands, methods=["GET", "PUT"]),
    ]
