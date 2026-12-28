"""Routes of Athena's MCP server (ADR 0015): `POST /mcp` behind a lease, `POST /mcp/lease` behind the
daemon's token, and a project's live plain leases, listed and revoked behind it too (a revoked lease's
next call is refused). A plain lease reaches the project's tools, or with `scope: report` the report
tools alone (ADR 0060). The protocol is in contracts/reach.py and mcp.py."""

from __future__ import annotations

import hmac
import json
from typing import cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import admission, mcp, mcp_views
from athena.app import Daemon
from athena.contracts import ROUTES, LeaseScope, McpLease, PlainLease, PlainLeaseList
from athena.errors import ApiError
from athena.offloop import body_of

#: The route that checks its own bearer (a lease), not the daemon's token.
LEASE_PATH = "/mcp"


def routes(daemon: Daemon) -> list[BaseRoute]:
    async def serve(request: Request) -> Response:
        header = request.headers.get("authorization", "")
        given = header[7:].strip() if header.lower().startswith("bearer ") else ""
        lease = daemon.mcp.get(given) if given else None
        if lease is None or not hmac.compare_digest(lease.token, given):
            return ApiError("unauthorized", "missing, wrong or expired lease").response()
        if request.method != "POST":
            return Response(status_code=405, headers={"Allow": "POST"})
        try:
            message = json.loads(await request.body())
        except ValueError:
            return JSONResponse(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "not JSON"}}
            )
        if daemon.mcp.get(given) is not lease:  # revoked or dropped while the body was read (ADR 0060)
            return ApiError("unauthorized", "missing, wrong or expired lease").response()
        answer = await run_in_threadpool(mcp.handle, daemon, lease, message)
        if answer is None:
            return Response(status_code=202)
        return JSONResponse(answer)

    def lease(request: Request) -> Response:
        try:
            data = body_of(request.json)
        except ValueError:
            data = None
        space_id = data.get("space_id") if isinstance(data, dict) else None
        if not isinstance(space_id, str) or not daemon.spaces.exists(space_id):
            raise ApiError("unknown_ref", "name a project the lease is for")
        admission.admit(daemon, space_id, "no outside client can be given access to it")
        asked = data.get("scope", "project") if isinstance(data, dict) else "project"
        if asked not in ("project", "report"):
            raise ApiError("bad_request", "scope must be project or report")
        scope = cast("LeaseScope", asked)
        if scope == "report" and not mcp_views.keeps_report(daemon, space_id):
            raise ApiError("bad_request", "this project keeps no report to show")
        if daemon.mcp_url is None:
            raise ApiError("bad_request", "the MCP server is not serving")
        # ADR 0060: a report-only lease is offered the report tools and nothing else.
        tools = mcp_views.NAMES if scope == "report" else None
        held = daemon.mcp.mint(space_id, plain=True, tools=tools, scope=scope)
        assert held.plain_id is not None
        answer: McpLease = {
            "url": daemon.mcp_url,
            "token": held.token,
            "space_id": space_id,
            "expires": held.expires,
            "id": held.plain_id,
            "scope": held.scope,
        }
        return JSONResponse(answer)

    def plain_leases(request: Request) -> Response:
        space_id = request.path_params["id"]
        daemon.spaces.get(space_id)  # unknown_ref for a project that is not there
        listed: PlainLeaseList = {"leases": [_plain(held) for held in daemon.mcp.plain(space_id)]}
        return JSONResponse(listed)

    def revoke(request: Request) -> Response:
        space_id = request.path_params["id"]
        daemon.spaces.get(space_id)
        held = daemon.mcp.revoke_plain(space_id, request.path_params["lease_id"])
        if held is None:
            raise ApiError("unknown_ref", "there is no live lease with that id on this project")
        return JSONResponse(_plain(held))

    return [
        Route(LEASE_PATH, serve, methods=["POST", "GET", "DELETE"]),
        Route("/mcp/lease", lease, methods=["POST"]),
        Route(ROUTES["space_leases"], plain_leases, methods=["GET"]),
        Route(ROUTES["space_lease"], revoke, methods=["DELETE"]),
    ]


def _plain(held: mcp.Lease) -> PlainLease:
    """A plain lease as the person sees it: never its token."""
    assert held.plain_id is not None
    out: PlainLease = {
        "id": held.plain_id,
        "space_id": held.space_id,
        "created": held.created,
        "expires": held.expires,
        "scope": held.scope,
    }
    if held.client:
        out["client"] = held.client
    return out
