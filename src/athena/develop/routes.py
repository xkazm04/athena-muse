"""After delivery's routes (ADR 0081, ADR 0094): the outcome, the develop view and its one signature, and
the Reuse playbooks. Errors are raised as ApiError; server.py turns them into `{error, reason}`."""

from __future__ import annotations

from typing import Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.contracts import CORE, CORE_ITEM, ROUTES
from athena.develop import history, outcome, playbook, sign, view
from athena.errors import ApiError


async def _body(request: Request, *, optional: bool = False) -> dict[str, Any]:
    raw = await request.body()
    if optional and not raw.strip():
        return {}
    try:
        body = await request.json()
    except ValueError:
        raise ApiError("bad_request", "the body must be JSON") from None
    if not isinstance(body, dict):
        raise ApiError("bad_request", "the body must be a JSON object")
    return cast("dict[str, Any]", body)


def _space(request: Request) -> str:
    raw = request.path_params["id"]
    return CORE if raw == CORE_ITEM else str(raw)


def _delivered(h: history.History) -> history.History:
    if h.phase == "active":
        raise ApiError("bad_request", view.DELIVER_FIRST)
    return h


def routes(daemon: Daemon) -> list[BaseRoute]:
    events = daemon.events
    books = playbook.Playbooks(daemon)

    def told(space_id: str) -> None:
        """A signature moved the project, what it remembers and its receipts (ADR 0084)."""
        events.publish({"type": "space_changed", "space_id": space_id})
        events.publish({"type": "memory_changed", "space_id": space_id})

    async def space_outcome(request: Request) -> Response:
        """What came of a delivered (or closed) project: its facts, each with what backs it."""
        space_id = _space(request)
        h = await run_in_threadpool(history.gather, daemon, space_id)
        return JSONResponse(outcome.build(_delivered(h)))

    async def space_develop(request: Request) -> Response:
        """GET: the suggestion, the three previews and What I'll remember. POST: one signature."""
        space_id = _space(request)
        if request.method == "GET":
            h = await run_in_threadpool(history.gather, daemon, space_id)
            return JSONResponse(view.build(h))
        answer = await run_in_threadpool(sign.apply, daemon, space_id, await _body(request))
        told(space_id)
        if answer["kept"]["made_core"]:
            told(CORE)
        return JSONResponse(answer)

    async def reuse(_: Request) -> Response:
        return JSONResponse({"playbooks": await run_in_threadpool(books.list)})

    async def reuse_one(request: Request) -> Response:
        playbook_id = str(request.path_params["id"])
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(books.get, playbook_id))
        await run_in_threadpool(books.delete, playbook_id)
        return JSONResponse({"id": playbook_id, "deleted": True})

    async def reuse_start(request: Request) -> Response:
        """The next run from a playbook: a new project from its shape (ADR 0094)."""
        body = await _body(request, optional=True)
        started = await run_in_threadpool(playbook.start, daemon, str(request.path_params["id"]), body)
        events.publish({"type": "space_changed", "space_id": started["space"]["id"]})
        return JSONResponse(started)

    return [
        Route(ROUTES["space_outcome"], space_outcome, methods=["GET"]),
        Route(ROUTES["space_develop"], space_develop, methods=["GET", "POST"]),
        Route(ROUTES["reuse"], reuse, methods=["GET"]),
        Route(ROUTES["reuse_one"], reuse_one, methods=["GET", "DELETE"]),
        Route(ROUTES["reuse_start"], reuse_start, methods=["POST"]),
    ]
