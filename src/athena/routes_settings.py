"""Routes over Settings (ADR 0012, ADR 0032, ADR 0034): GET /settings, POST /settings/look,
POST /settings/locale and POST /settings/tone (ADR 0082, ADR 0090), POST /settings/person (ADR 0110),
POST /settings/engine, POST /settings/local-only, POST /settings/memory (ADR 0039),
POST /settings/manner (ADR 0040), and GET /export (leaving with your data, export.md).

A change of engine, the Settings choice or a project's own, is held (409 `switch_held`) for a project
that replays before switching until the new engine has passed a replay there; `override` switches
anyway and leaves a receipt in each project it moved (ADR 0055).

The active project keeps its own route (`/settings/active-space`, in routes_state.py). The engine is
built per request, so a stored choice reaches the next turn without restarting anything.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, cast

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import export
from athena import tone as tone_mod
from athena.app import Daemon
from athena.contracts import ROUTES, EngineId, EngineStatus, SettingsView
from athena.engine import EngineError, sign_in
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.offloop import body_of
from athena.replay import hold
from athena.settings import ENGINE_IDS
from athena.spaces import model_word
from athena.usage.params import Params

HELD_LISTED = 3  # projects named in a held Settings change; the rest are counted


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return cast("dict[str, Any]", data)


def _override(raw: object) -> bool:
    if raw is None:
        return False
    if not isinstance(raw, bool):
        raise ApiError("bad_request", "send override as true or false")
    return raw


def held_by(held: list[tuple[str, str]]) -> str:
    """One plain reason for a Settings change that projects following it hold."""
    named = " ".join(why for _, why in held[:HELD_LISTED])
    more = len(held) - HELD_LISTED
    return named + (f" And {more} more project(s) hold it." if more > 0 else "")


def choosable(daemon: Daemon, keys: KeyStore, wanted: object) -> EngineId:
    """The engine `wanted` names, or why it cannot be chosen here. Nothing is called."""
    if wanted not in ENGINE_IDS:
        here = [e for e in ENGINE_IDS if engine_mod.exists(cast("EngineId", e))]
        raise ApiError("bad_request", f"engine must be one of {', '.join(here)}")
    if not engine_mod.exists(cast("EngineId", wanted)):
        raise ApiError("engine_unavailable", engine_mod.absent(cast("EngineId", wanted)))
    offered = engine_mod.options(keys, local_only=daemon.settings.local_only(), ask=sign_in.known)
    option = next(o for o in offered if o["id"] == wanted)
    if option["readiness"] in ("no_key", "no_pass", "not_installed", "refused", "planned"):
        raise ApiError("engine_unavailable", option.get("reason", "that engine cannot run here"))
    return cast("EngineId", wanted)


def view(daemon: Daemon, keys: KeyStore, changed: Callable[[], object] | None = None) -> SettingsView:
    """Settings as they stand. Whether an engine's program is signed in is what is kept of it; `changed` has
    an older answer asked for again and is called when that is another (`sign_in.known`)."""
    stored = daemon.settings.engine_choice()
    local_only = daemon.settings.local_only()
    engine_id: EngineId
    try:
        engine_id, source = engine_mod.decide(keys, stored)
        blocked = engine_mod.blocked(keys, stored, local_only=local_only)
    except engine_mod.UnknownEngine as e:  # shown, so the person can choose again here (ADR 0059)
        engine_id, source, blocked = "scripted", "setting", e.reason
    except EngineError as e:  # a bad ATHENA_ENGINE: say how to fix it
        raise ApiError("engine_unavailable", e.reason) from e
    out: SettingsView = {
        "look": daemon.settings.look(),
        "person": daemon.settings.person(),
        "locale": daemon.settings.locale(),
        "tone": tone_mod.tone(daemon.settings),
        "manner": daemon.settings.manner(),
        "memory": daemon.settings.memory(),
        "engine": engine_id,
        "source": source,
        "model": engine_mod.daemon_status(daemon, keys)["model"],
        "local_only": local_only,
        "keys": keys.sources(),
        "engines": engine_mod.options(
            keys, local_only=local_only, ask=lambda engine, program: sign_in.known(engine, program, changed)
        ),
        "projects_max": int(Params(daemon.settings).number("projects_max")),
    }
    chosen = engine_mod.known(stored)
    if chosen is not None:  # an unknown stored id is no engine of the contract's; `blocked` names it
        out["choice"] = chosen
        if daemon.settings.engine_model():
            out["choice_model"] = daemon.settings.engine_model()
    if blocked is not None:  # shown, not raised: Settings is where the person fixes it (ADR 0032)
        out["blocked"] = blocked
    if daemon.data_dir is not None:
        out["data_dir"] = str(daemon.data_dir)
    return out


def routes(daemon: Daemon, keys: KeyStore, announce: Callable[[], EngineStatus]) -> list[BaseRoute]:
    """`announce` publishes the engine status the windows' lamps show (routes_turn owns it)."""

    def settings(_: Request) -> Response:
        # the first time a plan engine's program is waited for (ADR 0095), so this is off the event loop
        return JSONResponse(view(daemon, keys, announce))

    def look(request: Request) -> Response:
        chosen = daemon.settings.set_look(body_of(_body, request))
        daemon.events.publish({"type": "settings", "look": chosen})
        return JSONResponse(view(daemon, keys))

    def person(request: Request) -> Response:
        """ADR 0110: what Athena calls the person. Both windows hear it, and her next turn reads it."""
        chosen = daemon.settings.set_person(body_of(_body, request))
        daemon.events.publish({"type": "settings", "person": chosen})
        return JSONResponse(view(daemon, keys))

    def locale(request: Request) -> Response:
        """ADR 0082: the language of the app's words, and its direction, for both windows at once."""
        chosen = daemon.settings.set_locale(body_of(_body, request))
        daemon.events.publish({"type": "settings", "locale": chosen})
        return JSONResponse(view(daemon, keys))

    def tone(request: Request) -> Response:
        """ADR 0082, ADR 0090, ADR 0096: how Athena writes, talks and hears. Dials write the manner beside
        them, so her next turn reads them. Talking and hearing are the voice's own choice (ADR 0069):
        local-only refuses ChatGPT here as there, and a change ends what a side had live and is told as
        `voice`."""
        body = body_of(_body, request)
        before = daemon.settings.voice()
        tone_mod.set_tone(daemon.settings, body, daemon.voice.refuse)
        if daemon.settings.voice() != before:
            daemon.voice.settled(before)
        return JSONResponse(view(daemon, keys))

    def engine(request: Request) -> Response:
        body = body_of(_body, request)
        wanted = choosable(daemon, keys, body.get("engine"))
        model = model_word(body.get("model", ""))
        if wanted == "scripted" and model:
            raise ApiError("bad_request", "the simulated engine takes no model")
        override = _override(body.get("override"))
        to = (wanted, model)
        holding = hold.followers(daemon, keys, to)
        if holding and not override:  # ADR 0055: projects that follow Settings and replay before switching
            raise ApiError("switch_held", held_by(holding))
        daemon.settings.set_engine(wanted, model)
        for space_id, why in holding:
            hold.overridden(daemon, space_id, to, why)
        announce()
        return JSONResponse(view(daemon, keys))

    def space_engine(request: Request) -> Response:
        # A project's own engine and model, over the Settings choice (ADR 0032 as amended).
        space_id = request.path_params["id"]
        if request.method == "DELETE":
            daemon.spaces.get(space_id)
            override = request.query_params.get("override", "") == "true"
            to = hold.settings_engine(daemon, keys)
            why = hold.reason(daemon, keys, space_id, to)
            if why is not None and not override:
                raise ApiError("switch_held", why)
            summary = daemon.spaces.clear_engine(space_id)
        else:
            body = body_of(_body, request)
            daemon.spaces.get(space_id)  # an unknown project is a 404 before the engine
            wanted = choosable(daemon, keys, body.get("engine"))
            model = body.get("model", "")
            if wanted == "scripted" and model:
                raise ApiError("bad_request", "the simulated engine takes no model")
            override = _override(body.get("override"))
            to = (wanted, model if isinstance(model, str) else "")
            why = hold.reason(daemon, keys, space_id, to)
            if why is not None and not override:
                raise ApiError("switch_held", why)
            summary = daemon.spaces.set_engine(space_id, wanted, model)
        if why is not None:  # switched over the hold: the person's own call, kept
            hold.overridden(daemon, space_id, to, why)
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
        return JSONResponse(summary)

    def local_only(request: Request) -> Response:
        # Turning it on never moves the choice: a chosen cloud engine stops with the reason (ADR 0034).
        on = body_of(_body, request).get("local_only")
        if not isinstance(on, bool):
            raise ApiError("bad_request", "send local_only as true or false")
        # In a worker thread: turning it on ends a live ChatGPT voice before this answers.
        daemon.settings.set_local_only(on)
        announce()
        return JSONResponse(view(daemon, keys))

    def memory(request: Request) -> Response:
        """ADR 0039: how long an exchange is kept. The sweep runs at once, so a shorter rule shows."""
        daemon.settings.set_memory(body_of(_body, request))
        daemon.memory.sweep()
        return JSONResponse(view(daemon, keys))

    def manner(request: Request) -> Response:
        """ADR 0040: how Athena speaks to the person; her next turn reads it."""
        daemon.settings.set_manner(body_of(_body, request))
        return JSONResponse(view(daemon, keys))

    def export_all(_: Request) -> Response:
        """The person's data as one JSON bundle, offered as a file to save; never a secret."""
        with daemon.store.snapshot() as db:  # every table as it stood at one moment, and nobody waits
            made = export.bundle(db)
        day = made["manifest"]["exported"][:10]
        headers = {"Content-Disposition": f'attachment; filename="athena-export-{day}.json"'}
        return JSONResponse(made, headers=headers)

    return [
        Route(ROUTES["settings"], settings, methods=["GET"]),
        Route(ROUTES["settings_look"], look, methods=["POST"]),
        Route(ROUTES["settings_person"], person, methods=["POST"]),
        Route(ROUTES["settings_locale"], locale, methods=["POST"]),
        Route(ROUTES["settings_tone"], tone, methods=["POST"]),
        Route(ROUTES["settings_engine"], engine, methods=["POST"]),
        Route(ROUTES["settings_local_only"], local_only, methods=["POST"]),
        Route(ROUTES["space_engine"], space_engine, methods=["POST", "DELETE"]),
        Route(ROUTES["settings_memory"], memory, methods=["POST"]),
        Route(ROUTES["settings_manner"], manner, methods=["POST"]),
        Route(ROUTES["export"], export_all, methods=["GET"]),
    ]
