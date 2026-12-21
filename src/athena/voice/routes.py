"""Voice: hearing the person and reading Athena's words out, never writing any (spark llm-tooling-wiring)."""

from __future__ import annotations

from starlette.routing import BaseRoute

from athena.app import Daemon


def routes(daemon: Daemon) -> list[BaseRoute]:
    """Filled by its package; the shapes and the protocol are in contracts.py."""
    return []
