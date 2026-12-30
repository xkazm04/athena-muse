"""Routes over the free trial (contracts/trial.py). Behind the daemon's token; what asks our service or opens
the seal is off the event loop. The pass is in no answer."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, TrialPlanPage
from athena.errors import ApiError
from athena.offloop import body_of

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
    trial = daemon.trial

    def view(request: Request) -> Response:
        return JSONResponse(trial.give_back() if request.method == "DELETE" else trial.view())

    def ask(request: Request) -> Response:
        return JSONResponse(trial.unask() if request.method == "DELETE" else trial.ask())

    def code(request: Request) -> Response:
        return JSONResponse(trial.code(body_of(_body, request).get("code")))

    def refresh(_: Request) -> Response:
        trial.look()
        return JSONResponse(trial.view())

    def plan(_: Request) -> Response:
        url, manages = trial.plan()
        page: TrialPlanPage = {"url": url, "page": "manage" if manages else "take"}
        return JSONResponse(page)

    return [
        Route(ROUTES["trial"], view, methods=["GET", "DELETE"]),
        Route(ROUTES["trial_ask"], ask, methods=["POST", "DELETE"]),
        Route(ROUTES["trial_code"], code, methods=["POST"]),
        Route(ROUTES["trial_refresh"], refresh, methods=["POST"]),
        Route(ROUTES["trial_plan"], plan, methods=["POST"]),
    ]
