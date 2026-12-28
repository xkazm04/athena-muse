"""Routes of open-ended projects (LIFECYCLE.md, 6): a project from a folder, and a project's roadmap.
Reading the folder and asking about it is the build-up the first route answers (`buildup/adopt.py`)."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.buildup import adopt
from athena.contracts import ROUTES, Roadmap
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.openwork import draft, store, versions

if TYPE_CHECKING:
    from athena.app import Daemon


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = json.loads(await request.body())
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)

    def read(space_id: str) -> Roadmap:
        daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
        return _with_draft(space_id, store.roadmap(daemon, space_id))

    def _with_draft(space_id: str, plan: Roadmap) -> Roadmap:
        return cast("Roadmap", {**plan, **draft.state(space_id)})

    def drafting(space_id: str) -> Roadmap:
        draft.start(daemon, space_id)
        return read(space_id)

    async def adopt_folder(request: Request) -> Response:
        body = await _body(request)
        made = await run_in_threadpool(adopt.begin, daemon, keys, body.get("path"))
        return JSONResponse(made, status_code=201)

    async def roadmap(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(read, space_id))
        body = await _body(request)
        changed = await run_in_threadpool(store.change, daemon, space_id, body)
        return JSONResponse(_with_draft(space_id, changed))

    async def draft_roadmap(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(drafting, request.path_params["id"]))

    async def of_versions(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(versions.view, daemon, space_id))
        body = await _body(request)
        return JSONResponse(await run_in_threadpool(versions.act, daemon, space_id, body))

    async def look(request: Request) -> Response:
        at = request.path_params
        return JSONResponse(await run_in_threadpool(versions.look, daemon, at["id"], at["version"]))

    async def changes(request: Request) -> Response:
        at = request.path_params
        return JSONResponse(await run_in_threadpool(versions.changes, daemon, at["id"], at["version"]))

    async def file(request: Request) -> Response:
        at, path = request.path_params, request.query_params.get("path", "")
        return JSONResponse(await run_in_threadpool(versions.file, daemon, at["id"], at["version"], path))

    return [
        Route(ROUTES["space_versions"], of_versions, methods=["GET", "POST"]),
        Route(ROUTES["space_version"], look, methods=["GET"]),
        Route(ROUTES["space_version_changes"], changes, methods=["GET"]),
        Route(ROUTES["space_version_file"], file, methods=["GET"]),
        Route(ROUTES["adopt"], adopt_folder, methods=["POST"]),
        Route(ROUTES["space_roadmap"], roadmap, methods=["GET", "POST"]),
        Route(ROUTES["space_roadmap_draft"], draft_roadmap, methods=["POST"]),
    ]
