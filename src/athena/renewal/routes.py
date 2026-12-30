"""GET and POST /renewal: where an update of Athena herself stands, and what the person says of it. The one
way to the yes: no turn, tool, link, paired computer or setting reaches it."""

from __future__ import annotations

from typing import TYPE_CHECKING, cast

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, RenewalBody
from athena.offloop import body_of
from athena.openwork.routes import _body

if TYPE_CHECKING:
    from athena.app import Daemon


def routes(daemon: Daemon) -> list[BaseRoute]:
    def renewal(request: Request) -> Response:
        if request.method == "GET":
            return JSONResponse(daemon.renewal.view())
        return JSONResponse(daemon.renewal.answer(cast("RenewalBody", body_of(_body, request))))

    return [Route(ROUTES["renewal"], renewal, methods=["GET", "POST"])]
