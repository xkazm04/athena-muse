"""Routes of a need answered once; empty until its package serves them (`routes_planned`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from starlette.routing import BaseRoute

if TYPE_CHECKING:
    from athena.app import Daemon


def routes(daemon: Daemon) -> list[BaseRoute]:
    return []
