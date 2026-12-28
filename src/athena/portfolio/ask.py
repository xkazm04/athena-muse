"""The one model call a reading of a project and a page of her journal are made with (ADR NEXT-sp): no tools,
on the ledger under its own surface, and held to the person's spending limits like any other."""

from __future__ import annotations

from typing import TYPE_CHECKING

from athena import engine as engine_mod
from athena.calls import call_model
from athena.contracts import Surface
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.keys import KeyStore

if TYPE_CHECKING:
    from athena.app import Daemon


def engine_for(daemon: Daemon, space_id: str) -> Engine:
    """The project's engine, as its turns have it; the Settings choice outside any (a test puts its own
    here). EngineError when it may not or cannot run: no other takes its place."""
    return engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)


def once(daemon: Daemon, engine: Engine, space_id: str, system: str, user: str, surface: Surface) -> str:
    """Her answer to one question. ApiError with the engine's own reason, or the limit's, when none came."""
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    try:
        return call_model(daemon, engine, space_id, messages, surface)
    except EngineError as e:
        raise ApiError("engine_unavailable", e.reason) from e


def chosen(daemon: Daemon, space_id: str) -> Engine:
    """`engine_for`, refused as a route refuses."""
    try:
        return engine_for(daemon, space_id)
    except EngineError as e:
        raise ApiError("engine_unavailable", e.reason) from e
