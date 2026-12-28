"""Routes over the questions put to others (ADR NEXT-co). A press answers at once; what each says comes with
`consult_changed`. Reading asks nobody, and says word for word what a press would send."""

from __future__ import annotations

import json
from typing import Any

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.codes import phrase
from athena.consult import packet, run, seats
from athena.contracts import ROUTES, Consults
from athena.errors import ApiError
from athena.keys import KeyStore


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = json.loads(await request.body())
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def listed(daemon: Daemon, keys: KeyStore, surface: Any, ref: Any) -> Consults:
    """Who may be asked about the question, why nobody is, what a press would send, and what was said."""
    asked = packet.read(daemon, surface, ref)
    if asked is None:
        return {"seats": [], "off_code": phrase("consult.gone"), "consults": run.of(daemon, surface, ref)}
    if not isinstance(asked, packet.Asked):
        return {"seats": [], "off_code": asked.code, "consults": run.of(daemon, surface, ref)}
    there = seats.table(daemon, keys, asked.space_id)
    out: Consults = {"seats": there.seats, "consults": run.of(daemon, surface, ref)}
    if there.off is not None:
        out["off_code"] = there.off.code
    else:
        out["would_send"] = packet.sent(asked, "", daemon.settings.locale()["locale"])
    return out


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)

    async def consults(request: Request) -> Response:
        if request.method == "GET":
            q = request.query_params
            return JSONResponse(await run_in_threadpool(listed, daemon, keys, q.get("surface"), q.get("ref")))
        body = await _body(request)
        if not set(body) <= {"surface", "ref", "question"}:  # the window sends no other text
            raise ApiError("bad_request", "send surface, ref and the person's own question")
        made = await run_in_threadpool(
            run.ask, daemon, body.get("surface"), body.get("ref"), body.get("question")
        )
        return JSONResponse(made, status_code=201)

    async def consult(request: Request) -> Response:
        consult_id = request.path_params["id"]
        if request.method == "DELETE":
            await run_in_threadpool(run.delete, daemon, consult_id)
            return JSONResponse({"id": consult_id, "deleted": True})
        return JSONResponse(await run_in_threadpool(run.one, daemon, consult_id))

    async def stop(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(run.stop, daemon, request.path_params["id"]))

    async def take(request: Request) -> Response:
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(
                run.take, daemon, request.path_params["id"], body.get("seat"), body.get("took")
            )
        )

    async def makers(request: Request) -> Response:
        q = request.query_params
        again = q.get("again") == "true"
        whole = again or q.get("whole") == "true"
        return JSONResponse(
            await run_in_threadpool(lambda: seats.makers(daemon, keys, whole=whole, again=again))
        )

    async def maker(request: Request) -> Response:
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(seats.set_maker, daemon, keys, request.path_params["maker"], body)
        )

    return [
        Route(ROUTES["consults"], consults, methods=["GET", "POST"]),
        Route(ROUTES["consult"], consult, methods=["GET", "DELETE"]),
        Route(ROUTES["consult_stop"], stop, methods=["POST"]),
        Route(ROUTES["consult_take"], take, methods=["POST"]),
        Route(ROUTES["consult_makers"], makers, methods=["GET"]),
        Route(ROUTES["consult_maker"], maker, methods=["POST"]),
    ]
