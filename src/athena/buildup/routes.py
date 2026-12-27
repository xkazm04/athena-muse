"""Routes over build-ups (ADR 0080, ADR 0091). The reading streams NDJSON with the turn stamp a chat turn
carries (ADR 0050); its model call runs off the event loop, as every line of the stream does. Every
other route answers the build-up as the wire carries it, computed from what is kept."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import BaseRoute, Route

from athena import regions
from athena.app import Daemon
from athena.buildup import idea, session
from athena.contracts import ROUTES, BuildUp
from athena.develop import workspace as develop_workspace
from athena.errors import ApiError
from athena.keys import KeyStore

NDJSON = "application/x-ndjson"


async def _body(request: Request, *, optional: bool = False) -> dict[str, Any]:
    raw = await request.body()
    if optional and not raw.strip():
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def _line(event: dict[str, Any]) -> bytes:
    return (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")


async def _stream(events: Iterator[dict[str, Any]]) -> Response:
    stamped = regions.stamp(events)
    first = await run_in_threadpool(next, stamped)  # holds the build-up's reading slot now

    def lines() -> Iterator[bytes]:
        yield _line(first)
        for event in stamped:
            yield _line(event)

    return StreamingResponse(lines(), media_type=NDJSON)


def _signed(d: Daemon, buildup_id: str) -> BuildUp:
    return session.view(d, session.store(d).get(buildup_id))


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)
    # ADR 0094: the develop view reads a project's workspace spec and the build-up behind it through these,
    # so its suggestion follows the person's answer about after delivery.
    develop_workspace.use(session.workspace, _signed)

    async def buildups(request: Request) -> Response:
        if request.method == "GET":
            project = request.query_params.get("project")
            of = "" if project == "none" else project
            listed = await run_in_threadpool(
                lambda: [session.view(daemon, k) for k in session.store(daemon).open(of)]
            )
            return JSONResponse({"buildups": listed})
        body = await _body(request)
        made = await run_in_threadpool(
            session.start, daemon, keys, body.get("sentence"), body.get("grows"), body.get("reuses")
        )
        return JSONResponse(made, status_code=201)

    async def buildup(request: Request) -> Response:
        buildup_id = request.path_params["id"]
        if request.method == "DELETE":
            return JSONResponse(await run_in_threadpool(session.abandon, daemon, buildup_id))
        return JSONResponse(session.view(daemon, session.store(daemon).get(buildup_id)))

    async def say(request: Request) -> Response:
        body = await _body(request, optional=True)
        events = await run_in_threadpool(session.say, daemon, keys, request.path_params["id"], body)
        return await _stream(events)

    async def folder(request: Request) -> Response:
        body = await _body(request)
        kept = await run_in_threadpool(idea.choose, daemon, request.path_params["id"], body)
        return JSONResponse(session.view(daemon, kept))

    async def answer(request: Request) -> Response:
        body = await _body(request)
        values, note = body.get("values"), body.get("note")
        if not isinstance(values, list) or not all(isinstance(v, str) for v in values):
            raise ApiError("bad_request", "send values as a list of option values")
        if note is not None and not isinstance(note, str):
            raise ApiError("bad_request", "send your own words as text")
        kept = await run_in_threadpool(
            lambda: session.answer(
                daemon,
                request.path_params["id"],
                request.path_params["question"],
                values,
                note=note,
                payload=body.get("payload"),
            )
        )
        return JSONResponse(session.view(daemon, kept))

    async def decide(request: Request) -> Response:
        p = request.path_params
        kept = await run_in_threadpool(
            lambda: session.answer(daemon, p["id"], p["question"], None, source="athena")
        )
        return JSONResponse(session.view(daemon, kept))

    async def assume(request: Request) -> Response:
        p = request.path_params
        kept = await run_in_threadpool(
            lambda: session.answer(daemon, p["id"], p["question"], None, source="assumed")
        )
        return JSONResponse(session.view(daemon, kept))

    async def decide_rest(request: Request) -> Response:
        kept = await run_in_threadpool(session.decide_rest, daemon, request.path_params["id"])
        return JSONResponse(session.view(daemon, kept))

    async def sign(request: Request) -> Response:
        body = await _body(request)
        signed = await run_in_threadpool(
            session.sign, daemon, keys, request.path_params["id"], body.get("rev")
        )
        return JSONResponse(signed)

    async def workspace(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(session.workspace, daemon, request.path_params["id"]))

    return [
        Route(ROUTES["buildups"], buildups, methods=["GET", "POST"]),
        Route(ROUTES["buildup"], buildup, methods=["GET", "DELETE"]),
        Route(ROUTES["buildup_say"], say, methods=["POST"]),
        Route(ROUTES["buildup_folder"], folder, methods=["POST"]),
        Route(ROUTES["buildup_answer"], answer, methods=["PUT"]),
        Route(ROUTES["buildup_decide"], decide, methods=["POST"]),
        Route(ROUTES["buildup_assume"], assume, methods=["POST"]),
        Route(ROUTES["buildup_decide_rest"], decide_rest, methods=["POST"]),
        Route(ROUTES["buildup_sign"], sign, methods=["POST"]),
        Route(ROUTES["space_workspace"], workspace, methods=["GET"]),
    ]
