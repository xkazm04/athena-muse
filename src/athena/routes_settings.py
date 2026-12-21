"""Routes over Settings (ADR 0012, ADR 0032, ADR 0034): GET /settings, POST /settings/look,
POST /settings/engine, POST /settings/local-only, POST /settings/memory (ADR 0039),
POST /settings/manner (ADR 0040), and GET /export (leaving with your data, export.md).

The active project keeps its own route (`/settings/active-space`, in routes_state.py). The engine is
built per request, so a stored choice reaches the next turn without restarting anything.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import export
from athena.app import Daemon
from athena.contracts import ROUTES, EngineId, EngineStatus, ExportBundle, SettingsView
from athena.engine import EngineError
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.settings import ENGINE_IDS, ENGINE_KEY


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return cast("dict[str, Any]", data)


def view(daemon: Daemon, keys: KeyStore) -> SettingsView:
    stored = daemon.settings.engine_choice()
    local_only = daemon.settings.local_only()
    try:
        engine_id, source = engine_mod.decide(keys, stored)
        blocked = engine_mod.blocked(keys, stored, local_only=local_only)
    except EngineError as e:  # a bad ATHENA_ENGINE: say how to fix it
        raise ApiError("engine_unavailable", e.reason) from e
    out: SettingsView = {
        "look": daemon.settings.look(),
        "manner": daemon.settings.manner(),
        "memory": daemon.settings.memory(),
        "engine": engine_id,
        "source": source,
        "local_only": local_only,
        "keys": keys.sources(),
        "engines": engine_mod.options(keys, local_only=local_only),
    }
    if stored:
        out["choice"] = cast("EngineId", stored)
    if blocked is not None:  # shown, not raised: Settings is where the person fixes it (ADR 0032)
        out["blocked"] = blocked
    if daemon.data_dir is not None:
        out["data_dir"] = str(daemon.data_dir)
    return out


def routes(daemon: Daemon, keys: KeyStore, announce: Callable[[], EngineStatus]) -> list[BaseRoute]:
    """`announce` publishes the engine status the windows' lamps show (routes_turn owns it)."""

    async def settings(_: Request) -> Response:
        return JSONResponse(view(daemon, keys))

    async def look(request: Request) -> Response:
        chosen = daemon.settings.set_look(await _body(request))
        daemon.events.publish({"type": "settings", "look": chosen})
        return JSONResponse(view(daemon, keys))

    async def engine(request: Request) -> Response:
        wanted = runnable_or_refuse((await _body(request)).get("engine"))
        daemon.settings.set(ENGINE_KEY, wanted)
        announce()
        return JSONResponse(view(daemon, keys))

    def runnable_or_refuse(wanted: object) -> EngineId:
        if wanted not in ENGINE_IDS:
            raise ApiError("bad_request", f"engine must be one of {', '.join(ENGINE_IDS)}")
        offered = engine_mod.options(keys, local_only=daemon.settings.local_only())
        option = next(o for o in offered if o["id"] == wanted)
        if option["readiness"] in ("no_key", "not_installed", "refused"):
            raise ApiError("engine_unavailable", option.get("reason", "that engine cannot run here"))
        return cast("EngineId", wanted)

    async def space_engine(request: Request) -> Response:
        # A project's own engine and model, over the Settings choice (ADR 0032 as amended).
        space_id = request.path_params["id"]
        if request.method == "DELETE":
            summary = daemon.spaces.clear_engine(space_id)
        else:
            body = await _body(request)
            daemon.spaces.get(space_id)  # an unknown project is a 404 before the engine
            wanted = runnable_or_refuse(body.get("engine"))
            model = body.get("model", "")
            if wanted == "scripted" and model:
                raise ApiError("bad_request", "the simulated engine takes no model")
            summary = daemon.spaces.set_engine(space_id, wanted, model)
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
        return JSONResponse(summary)

    async def local_only(request: Request) -> Response:
        # Turning it on never moves the choice: a chosen cloud engine stops with the reason (ADR 0034).
        on = (await _body(request)).get("local_only")
        if not isinstance(on, bool):
            raise ApiError("bad_request", "send local_only as true or false")
        daemon.settings.set_local_only(on)
        announce()
        return JSONResponse(view(daemon, keys))

    async def memory(request: Request) -> Response:
        """ADR 0039: how long an exchange is kept. The sweep runs at once, so a shorter rule shows."""
        daemon.settings.set_memory(await _body(request))
        await run_in_threadpool(daemon.memory.sweep)
        return JSONResponse(view(daemon, keys))

    async def manner(request: Request) -> Response:
        """ADR 0040: how Athena speaks to the person; her next turn reads it."""
        daemon.settings.set_manner(await _body(request))
        return JSONResponse(view(daemon, keys))

    def bundled() -> ExportBundle:
        with daemon.store.tx() as db:  # one snapshot of every table
            return export.bundle(db)

    async def export_all(_: Request) -> Response:
        """The person's data as one JSON bundle, offered as a file to save; never a secret."""
        made = await run_in_threadpool(bundled)
        day = made["manifest"]["exported"][:10]
        headers = {"Content-Disposition": f'attachment; filename="athena-export-{day}.json"'}
        return JSONResponse(made, headers=headers)

    return [
        Route(ROUTES["settings"], settings, methods=["GET"]),
        Route(ROUTES["settings_look"], look, methods=["POST"]),
        Route(ROUTES["settings_engine"], engine, methods=["POST"]),
        Route(ROUTES["settings_local_only"], local_only, methods=["POST"]),
        Route(ROUTES["space_engine"], space_engine, methods=["POST", "DELETE"]),
        Route(ROUTES["settings_memory"], memory, methods=["POST"]),
        Route(ROUTES["settings_manner"], manner, methods=["POST"]),
        Route(ROUTES["export"], export_all, methods=["GET"]),
    ]
