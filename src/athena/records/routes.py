"""The records routes: space_records (read, and the person's own put), record (its removal),
record_history, record_verdict, record_tick (an item ticked, or not), space_kinds."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission, regions
from athena.contracts import ROUTES, KindsBody, RecordItem, RecordList, TickBody, TrackVerdictBody
from athena.errors import ApiError
from athena.records.kinds import check_kind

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
    def _space(request: Request) -> str:
        space_id = str(request.path_params["id"])
        if not space_id or not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        return space_id

    async def space_records(request: Request) -> Response:
        space_id = _space(request)
        kind_q = request.query_params.get("kind") or None
        key = request.query_params.get("key") or None
        kind = check_kind(kind_q) if kind_q is not None else None
        rev = regions.rev_of(daemon.store, space_id)  # ADR 0050: read before the rows are
        listed: RecordList = {"records": daemon.records.latest(space_id, kind, key), "region_rev": rev}
        return JSONResponse(listed)

    async def record_put(request: Request) -> Response:
        space_id = _space(request)
        data = await _body(request)
        kind = check_kind(data.get("kind"))
        fields, key = data.get("body"), data.get("key")
        if not isinstance(fields, dict) or not (key is None or isinstance(key, str)):
            raise ApiError("bad_request", "send kind, body and, for a kind keyed by name, key")

        def run() -> RecordItem:
            admission.admit(daemon, space_id, "nothing is added to it")
            item = daemon.records.put(
                space_id, kind, {**fields, "key": key} if key is not None else fields, "person"
            )
            kept = daemon.records.kinds(space_id)
            if kind not in kept:  # the person's own record is their choice of its kind too
                daemon.records.set_kinds(space_id, {"kinds": [*kept, kind]})
            return item

        return JSONResponse(await run_in_threadpool(run))

    async def record_remove(request: Request) -> Response:
        record_id = str(request.path_params["id"])

        def run() -> RecordItem:
            admission.admit(daemon, daemon.records.get(record_id)["space_id"], "nothing is removed from it")
            return daemon.records.remove(record_id)

        return JSONResponse(await run_in_threadpool(run))

    async def record_history(request: Request) -> Response:
        listed: RecordList = {"records": daemon.records.history(str(request.path_params["id"]))}
        return JSONResponse(listed)

    async def record_verdict(request: Request) -> Response:
        record_id = str(request.path_params["id"])
        daemon.records.get(record_id)  # unknown_ref before the body is read
        data = await _body(request)
        # The shape is checked by Records.verdict.
        return JSONResponse(daemon.records.verdict(record_id, cast("TrackVerdictBody", data)))

    async def record_tick(request: Request) -> Response:
        record_id = str(request.path_params["id"])
        space_id = daemon.records.get(record_id)["space_id"]  # unknown_ref before the body is read
        data = await _body(request)

        def run() -> RecordItem:
            admission.admit(daemon, space_id, "nothing is ticked in it")
            # The shape is checked by Records.tick.
            return daemon.records.tick(record_id, cast("TickBody", data))

        return JSONResponse(await run_in_threadpool(run))

    async def space_kinds(request: Request) -> Response:
        space_id = _space(request)
        data = await _body(request)
        # The shape is checked by Records.set_kinds.
        return JSONResponse(daemon.records.set_kinds(space_id, cast("KindsBody", data)))

    return [
        Route(ROUTES["space_records"], space_records, methods=["GET"]),
        Route(ROUTES["space_records"], record_put, methods=["POST"]),
        Route(ROUTES["record"], record_remove, methods=["DELETE"]),
        Route(ROUTES["record_history"], record_history, methods=["GET"]),
        Route(ROUTES["record_verdict"], record_verdict, methods=["POST"]),
        Route(ROUTES["record_tick"], record_tick, methods=["POST"]),
        Route(ROUTES["space_kinds"], space_kinds, methods=["PUT"]),
    ]
