"""What she tidied, read and taken back (contracts/tidy.py)."""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.codes import DAY
from athena.contracts import ROUTES, TidiedUndone
from athena.errors import ApiError
from athena.tidy import write


def routes(daemon: Daemon) -> list[BaseRoute]:
    def known(request: Request) -> str:
        raw = str(request.path_params["id"])
        space_id = "" if raw == "core" else raw
        if not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        return space_id

    def tidied(_: Request) -> Response:
        return JSONResponse(write.tidying(daemon))

    def tidied_day(request: Request) -> Response:
        day = str(request.path_params["day"])
        if not DAY.fullmatch(day):
            raise ApiError("bad_request", "a day is YYYY-MM-DD")
        return JSONResponse(write.day_of(daemon, day))

    def answered(space_id: str, what: str, done: TidiedUndone) -> Response:
        if done["undone"]:
            for changed in sorted(write.reach(daemon, space_id, what)):
                daemon.events.publish({"type": "space_changed", "space_id": changed})
                daemon.events.publish({"type": "memory_changed", "space_id": changed})
        return JSONResponse(done)

    def line_undo(request: Request) -> Response:
        space_id, line_id = known(request), request.path_params["line_id"]
        return answered(space_id, line_id, write.undo(daemon, space_id, line_id))

    def day_undo(request: Request) -> Response:
        space_id, day = known(request), request.path_params["day"]
        return answered(space_id, day, write.undo_day(daemon, space_id, day))

    def present(_: Request) -> Response:
        """Somebody is at a window. That a request came that is no reading has told it (`by_a_person`)."""
        return JSONResponse({"ok": True})

    return [
        Route(ROUTES["present"], present, methods=["POST"]),
        Route(ROUTES["tidied"], tidied, methods=["GET"]),
        Route(ROUTES["tidied_day"], tidied_day, methods=["GET"]),
        Route(ROUTES["tidied_undo"], line_undo, methods=["POST"]),
        Route(ROUTES["tidied_day_undo"], day_undo, methods=["POST"]),
    ]
