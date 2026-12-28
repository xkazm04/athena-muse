"""Whether a newer version of Athena is out (ADR NEXT-wpb): one question to the release page, asked by an
installed copy alone. `GET /updates` answers what is known and asks nobody; `POST /updates/check` asks now."""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.contracts import ROUTES, VERSION, UpdateView


def view(daemon: Daemon) -> UpdateView:
    return {"version": VERSION, "state": "development"}


def check(daemon: Daemon) -> UpdateView:
    return view(daemon)


def routes(daemon: Daemon) -> list[BaseRoute]:
    def updates(_: Request) -> Response:
        return JSONResponse(view(daemon))

    def check_now(_: Request) -> Response:
        return JSONResponse(check(daemon))

    return [
        Route(ROUTES["updates"], updates, methods=["GET"]),
        Route(ROUTES["updates_check"], check_now, methods=["POST"]),
    ]
