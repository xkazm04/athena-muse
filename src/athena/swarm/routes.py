"""Routes over the swarms (docs/concepts/swarms). They answer the window alone: no tool of Athena's, no MCP
call and no paired computer drafts, changes, signs, stops or answers one."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, Swarm, SwarmAnswer
from athena.errors import ApiError
from athena.offloop import body_of

if TYPE_CHECKING:
    from athena.app import Daemon

_PLAN = frozenset({"pieces", "chapters", "limits", "devices", "test_with"})


def _object(request: Request, *known: str) -> dict[str, Any]:
    try:
        data = body_of(request.json)
    except ValueError:
        data = None
    if not isinstance(data, dict) or not data.keys() <= set(known):
        raise ApiError("bad_request", f"send a JSON object with {', '.join(known)}")
    return data


def _answer(swarm: Swarm) -> Response:
    answer: SwarmAnswer = {"swarm": swarm}
    return JSONResponse(answer)


def routes(daemon: Daemon) -> list[BaseRoute]:
    swarms = daemon.swarms

    def of_space(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(swarms.view(space_id))
        return _answer(swarms.draft(space_id, _object(request, "goal", "question")))

    def change(request: Request) -> Response:
        return _answer(swarms.change(request.path_params["id"], _object(request, *sorted(_PLAN))))

    def sign(request: Request) -> Response:
        rev = _object(request, "rev").get("rev")
        if not isinstance(rev, int) or isinstance(rev, bool):
            raise ApiError("bad_request", "send the rev of the plan that was read")
        return _answer(swarms.sign(request.path_params["id"], rev))

    def stop(request: Request) -> Response:
        hand_over = _object(request, "hand_over").get("hand_over")
        if not isinstance(hand_over, bool):
            raise ApiError("bad_request", "hand_over is true or false")
        return _answer(swarms.stop(request.path_params["id"], hand_over=hand_over))

    def answer(request: Request) -> Response:
        body = _object(request, "question", "option")
        question, option = body.get("question"), body.get("option")
        if not isinstance(question, str) or not isinstance(option, int) or isinstance(option, bool):
            raise ApiError("bad_request", "send the question's id and the place of an answer")
        return _answer(swarms.answer(request.path_params["id"], question, option))

    return [
        Route(ROUTES["space_swarms"], of_space, methods=["GET", "POST"]),
        Route(ROUTES["swarm"], change, methods=["POST"]),
        Route(ROUTES["swarm_sign"], sign, methods=["POST"]),
        Route(ROUTES["swarm_stop"], stop, methods=["POST"]),
        Route(ROUTES["swarm_answer"], answer, methods=["POST"]),
    ]
