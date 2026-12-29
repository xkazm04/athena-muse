"""Routes over the recipes and the Athenas being made (ADR 0192). Every change answers the whole making,
and at once: what a model reads and what is drawn goes on beside it."""

from __future__ import annotations

import json
import typing
from collections.abc import Callable
from typing import Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import recipes
from athena.app import Daemon
from athena.athenas import archive
from athena.athenas.refused import too_big
from athena.athenas.routes import body as file_of
from athena.contracts import MAKING_UPLOAD_MAX, ROUTES, MakingWhyNot
from athena.errors import ApiError
from athena.makings import alive, rounds, session, talk, view
from athena.offloop import body_of

_WHY = typing.get_args(MakingWhyNot)


def _json(request: Request) -> dict[str, Any]:
    raw = body_of(request.body)
    try:
        data = json.loads(raw) if raw else {}
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def _flag(body: dict[str, Any], key: str, default: bool | None = None) -> bool:
    value = body.get(key, default)
    if not isinstance(value, bool):
        raise ApiError("bad_request", f"{key} must be true or false")
    return value


def routes(daemon: Daemon) -> list[BaseRoute]:
    def changes(
        read: Callable[[Request], Callable[[str], None]],
    ) -> Callable[[Request], Response]:
        """A route that does one thing to a making and answers it whole. `read` takes the request apart
        before anything is touched."""

        def route(request: Request) -> Response:
            space_id, do = request.path_params["id"], read(request)
            do(space_id)
            return JSONResponse(view.making(daemon, space_id))

        return route

    def listed(_: Request) -> Response:
        shipped = [r.wire for r in recipes.shipped().values()]
        return JSONResponse({"recipes": shipped, "draws": view.first(daemon)})

    def start(request: Request) -> Response:
        body = _json(request)
        made = alive.made_like(daemon, body["like"]) if "like" in body else None
        return JSONResponse(
            view.making(daemon, session.start(daemon, body.get("recipe"), made)), status_code=201
        )

    def one(request: Request) -> Response:
        return JSONResponse(view.making(daemon, request.path_params["id"]))

    def say(request: Request) -> Callable[[str], None]:
        body = _json(request)
        return lambda id: talk.say(daemon, id, body.get("words"))

    def choose(request: Request) -> Callable[[str], None]:
        body = _json(request)
        return lambda id: session.choose(daemon, id, body.get("field"), body.get("value"))

    def draw(request: Request) -> Callable[[str], None]:
        body = _json(request)
        return lambda id: rounds.draw(daemon, id, body.get("like"), body.get("wish"))

    def picture(request: Request) -> Callable[[str], None]:
        what = request.query_params.get("as")
        if what not in (None, "lids"):
            raise ApiError("bad_request", "as is lids, or left out")
        data = body_of(file_of, request, MAKING_UPLOAD_MAX, rounds.too_big)
        return lambda id: rounds.bring(daemon, id, data, lids=what == "lids")

    def looked(request: Request) -> Callable[[str], None]:
        body = _json(request)
        fits, why = _flag(body, "fits"), body.get("why_not")
        if why is not None and (fits or why not in _WHY):
            raise ApiError("bad_request", f"why_not is one of {', '.join(_WHY)}, when she does not fit")
        return lambda id: rounds.looked(daemon, id, body.get("picture_id"), fits, why)

    def keep(request: Request) -> Callable[[str], None]:
        body = _json(request)
        return lambda id: rounds.keep(daemon, id, body.get("picture_id"))

    def living(request: Request) -> Callable[[str], None]:
        most = archive.BYTES_MAX
        raw = body_of(file_of, request, most, lambda: too_big(most))
        return lambda id: alive.alive(daemon, id, raw)

    def day(request: Request) -> Callable[[str], None]:
        want = _flag(_json(request), "want")
        return lambda id: alive.day(daemon, id, want)

    def finish(request: Request) -> Callable[[str], None]:
        body = _json(request)
        wear = _flag(body, "wear", False)
        return lambda id: alive.finish(daemon, id, body.get("name"), body.get("line"), wear=wear)

    def undo(_: Request) -> Callable[[str], None]:
        return lambda id: alive.undo(daemon, id)

    def stop(_: Request) -> Callable[[str], None]:
        return lambda id: session.stop(daemon, id)

    return [
        Route(ROUTES["recipes"], listed, methods=["GET"]),
        Route(ROUTES["makings"], start, methods=["POST"]),
        Route(ROUTES["making"], one, methods=["GET"]),
        Route(ROUTES["making_say"], changes(say), methods=["POST"]),
        Route(ROUTES["making_choose"], changes(choose), methods=["POST"]),
        Route(ROUTES["making_draw"], changes(draw), methods=["POST"]),
        Route(ROUTES["making_picture"], changes(picture), methods=["POST"]),
        Route(ROUTES["making_looked"], changes(looked), methods=["POST"]),
        Route(ROUTES["making_keep"], changes(keep), methods=["POST"]),
        Route(ROUTES["making_alive"], changes(living), methods=["POST"]),
        Route(ROUTES["making_day"], changes(day), methods=["POST"]),
        Route(ROUTES["making_finish"], changes(finish), methods=["POST"]),
        Route(ROUTES["making_undo"], changes(undo), methods=["POST"]),
        Route(ROUTES["making_stop"], changes(stop), methods=["POST"]),
    ]
