"""The report routes: the report, its composition, pins and refusals (ADR 0044); its versions, rollback,
the person's edit, empty patterns and forgetting a source (ADR 0045); a reply's part pinned onto the
report and the layouts export; the records behind a figure (ADR 0093); what an outside host may see of
it; and the shape trigger's wiring onto `daemon.records.on_change`.
Everything that reads records or waits on a model runs off the event loop."""

from __future__ import annotations

from typing import Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission, mcp_views, routes_turn
from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import (
    ROUTES,
    ForgetSourceBody,
    HostShareBody,
    PinPartBody,
    PinsBody,
    RecordKind,
    ReportEditBody,
)
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.report import compose, evidence, layouts, patterns, validate
from athena.report import forget as forget_mod


async def _optional(request: Request) -> dict[str, Any]:
    """A JSON object when one was sent; an empty one when the body is empty."""
    if not await request.body():
        return {}
    return await _body(request)


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def routes(daemon: Daemon) -> list[BaseRoute]:
    keys = KeyStore(daemon.data_dir)

    def engine(space_id: str) -> Engine:
        try:
            # The project's own engine when it has one (ADR 0032 as amended); the turn routes'
            # transport, read per call so tests can inject a mock one (as drafts do).
            return engine_mod.for_daemon(daemon, keys, space_id=space_id, transport=routes_turn.TRANSPORT)
        except EngineError as e:
            raise ApiError("engine_unavailable", e.reason) from e

    def changed(space_id: str, kind: RecordKind, before: int, after: int) -> None:
        if not admission.admitted(daemon, space_id):  # ADR 0060: a closed project is not recomposed
            return
        compose.on_records_changed(daemon, lambda: engine(space_id), space_id, kind, before, after)

    daemon.records.on_change = changed

    async def report(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(compose.view, daemon, request.path_params["id"]))

    async def elsewhere(request: Request) -> Response:
        # ADR 0024: what `show_report` answers another assistant, for the app's own page about it.
        return JSONResponse(await run_in_threadpool(mcp_views.host_report, daemon, request.path_params["id"]))

    async def compose_now(request: Request) -> Response:
        space_id = request.path_params["id"]
        # Refusals come before the engine: a project not there or closed (ADR 0060), then one that
        # keeps no records.
        await run_in_threadpool(admission.admit, daemon, space_id, "no report is composed in it")
        await run_in_threadpool(compose.kinds_of, daemon, space_id)
        body = await _optional(request)
        question = validate.asked(body["question"]) if body.get("question") is not None else None
        reuse_from = body.get("reuse_from")
        if reuse_from is not None and not isinstance(reuse_from, str):
            raise ApiError("bad_request", "name the project to reuse a layout from by its id")
        if question is not None or reuse_from:
            # ADR 0045: a saved layout that answers the person's question, before any model is asked.
            reused = await run_in_threadpool(patterns.reuse, daemon, space_id, question, reuse_from)
            if reused is not None:
                return JSONResponse(reused)
        built = engine(space_id)
        return JSONResponse(await run_in_threadpool(compose.compose, daemon, built, space_id, question))

    async def listed(request: Request) -> Response:
        return JSONResponse(await run_in_threadpool(compose.version_list, daemon, request.path_params["id"]))

    async def back(request: Request) -> Response:
        try:
            version = int(request.path_params["version"])
        except ValueError:
            raise ApiError("bad_request", "a version is a whole number") from None
        return JSONResponse(
            await run_in_threadpool(compose.rollback, daemon, request.path_params["id"], version)
        )

    async def edited(request: Request) -> Response:
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(
                compose.edit, daemon, request.path_params["id"], cast("ReportEditBody", body)
            )
        )

    async def empty_patterns(request: Request) -> Response:
        # ADR 0045: the project's layouts with no values, given only when asked for.
        return JSONResponse(await run_in_threadpool(patterns.patterns, daemon, request.path_params["id"]))

    async def forget(request: Request) -> Response:
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(
                forget_mod.forget_source, daemon, request.path_params["id"], cast("ForgetSourceBody", body)
            )
        )

    async def behind(request: Request) -> Response:
        # ADR 0093: the records a figure reads, for the workspace's provenance.
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(evidence.evidence, daemon, request.path_params["id"], body)
        )

    async def refused(request: Request) -> Response:
        # ADR 0044: the compositions the door refused whole, and why.
        return JSONResponse(await run_in_threadpool(compose.rejections, daemon, request.path_params["id"]))

    async def pins(request: Request) -> Response:
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(
                compose.set_pins, daemon, request.path_params["id"], cast("PinsBody", body)
            )
        )

    async def pin_part(request: Request) -> Response:
        body = await _body(request)
        return JSONResponse(
            await run_in_threadpool(
                layouts.pin_part, daemon, request.path_params["id"], cast("PinPartBody", body)
            )
        )

    async def share(request: Request) -> Response:
        space_id = request.path_params["id"]
        if request.method == "GET":
            return JSONResponse(await run_in_threadpool(mcp_views.share_of, daemon, space_id))
        if request.method == "DELETE":
            return JSONResponse(await run_in_threadpool(mcp_views.clear_share, daemon, space_id))
        body = cast("HostShareBody", await _body(request))
        return JSONResponse(await run_in_threadpool(mcp_views.set_share, daemon, space_id, body))

    async def take_layouts(_: Request) -> Response:
        return JSONResponse(await run_in_threadpool(layouts.export_layouts, daemon))

    return [
        Route(ROUTES["space_report"], report, methods=["GET"]),
        Route(ROUTES["space_report_pin_part"], pin_part, methods=["POST"]),
        Route(ROUTES["space_report_share"], share, methods=["GET", "PUT", "DELETE"]),
        Route(ROUTES["export_layouts"], take_layouts, methods=["GET"]),
        Route(ROUTES["space_report_compose"], compose_now, methods=["POST"]),
        Route(ROUTES["space_report_elsewhere"], elsewhere, methods=["GET"]),
        Route(ROUTES["space_report_pins"], pins, methods=["PUT"]),
        Route(ROUTES["space_report_rejections"], refused, methods=["GET"]),
        Route(ROUTES["space_report_versions"], listed, methods=["GET"]),
        Route(ROUTES["space_report_rollback"], back, methods=["POST"]),
        Route(ROUTES["space_report_spec"], edited, methods=["PUT"]),
        Route(ROUTES["space_report_patterns"], empty_patterns, methods=["GET"]),
        Route(ROUTES["space_report_evidence"], behind, methods=["POST"]),
        Route(ROUTES["space_records_forget"], forget, methods=["POST"]),
    ]
