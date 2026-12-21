"""The MCP door of a connected app (`POST /links/mcp`): one JSON-RPC message, for the link whose token came
with it. The token opens this door and nothing else, and nothing else opens it; no lease and no daemon
token is read here. The row is read again when a call starts, so a link revoked a moment ago does nothing.

A refusal is a tool answer marked as an error, in plain words, so the app's model can say what happened.
"""

from __future__ import annotations

import logging
from typing import Any

from athena.contracts import LinkTool
from athena.errors import ApiError
from athena.links import offer, tools
from athena.links.store import CLIENT_MAX, Held, plain
from athena.links.tools import Desk

log = logging.getLogger(__name__)

NOT_SIGNED = "The person has not signed this connection yet. It waits in Athena's window"
NO_TOOL = "This app was not given a tool by that name"


def refused(reason: str) -> dict[str, Any]:
    return offer.said(f"Refused: {reason.rstrip('.')}.", error=True)


def _ok(msg_id: Any, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}


def _error(msg_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": message}}


def handle(desk: Desk, token: str, link: Held, message: Any) -> dict[str, Any] | None:
    """One message; None for a notification (answered 202 with no body)."""
    if (
        not isinstance(message, dict)
        or message.get("jsonrpc") != "2.0"
        or not isinstance(message.get("method"), str)
    ):
        return _error(None, -32600, "send one JSON-RPC 2.0 message")
    method = message["method"]
    if "id" not in message:
        return None
    msg_id = message["id"]
    params = message.get("params") or {}
    if not isinstance(params, dict):
        return _error(msg_id, -32602, "params must be an object")
    if method == "initialize":
        info = params.get("clientInfo")
        named = info.get("name") if isinstance(info, dict) else None
        client = plain(named)[:CLIENT_MAX] if isinstance(named, str) else ""
        if link.signed:
            desk.daemon.links.used(desk.daemon, link, client or None)
        return _ok(msg_id, offer.hello(params))
    if method == "ping":
        return _ok(msg_id, {})
    if method == "tools/list":
        return _ok(msg_id, {"tools": offer.listed(link.tools)})
    if method == "tools/call":
        name, args = params.get("name"), params.get("arguments") or {}
        if not isinstance(name, str) or not isinstance(args, dict):
            return _error(msg_id, -32602, "name the tool and send its arguments as an object")
        return _ok(msg_id, call(desk, token, name, args))
    return _error(msg_id, -32601, f"no method {method[:60]}")


def call(desk: Desk, token: str, name: str, args: dict[str, Any]) -> dict[str, Any]:
    """One tool call, on the link as it stands now."""
    link = desk.daemon.links.check(token)
    if link is None:
        return refused(tools.REVOKED)
    if not link.signed:
        return refused(NOT_SIGNED)
    ticked: dict[str, LinkTool] = {t: t for t in link.tools}
    if name not in ticked:
        return refused(NO_TOOL)
    desk.daemon.links.used(desk.daemon, link)
    try:
        return tools.call(desk, link, ticked[name], args)
    except ApiError as e:
        return refused(e.reason)
    except Exception as e:  # never its words: they could name a path or hold what a project keeps
        log.warning("a connected app's %s failed (%s)", ticked[name], type(e).__name__)
        return refused("Something went wrong in Athena, so this was not finished")
