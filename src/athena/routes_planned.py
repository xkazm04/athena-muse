"""Routes the contract names before their track builds them (ADR 0080).

Each answers 501 `not_built` in the daemon's one error shape, naming the track that builds it, so a
window can draw its control as planned with that reason rather than guess. A track that builds a route
takes its line out of PLANNED and serves it from its own module; tests/test_routes_planned.py fails
while a route is both planned and served, or named in neither place.
"""

from __future__ import annotations

from typing import NamedTuple

from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES
from athena.errors import ApiError


class Planned(NamedTuple):
    methods: tuple[str, ...]
    track: str  # the port track that builds it (docs/concepts/next-gen-ui/PORT.md, "Waves")
    what: str  # what it will do, in plain words, after "builds"


PLANNED: dict[str, Planned] = {
    "needs": Planned(("GET", "POST"), "once", "the quiet list and a need's first words"),
    "need": Planned(("DELETE",), "once", "forgetting a need now"),
    "need_keep": Planned(("POST",), "once", "keeping a need as a project"),
    "space_schedules": Planned(("POST",), "static", "schedules that fetch"),
    "space_seen": Planned(("POST",), "static", "when you last looked"),
    "space_since": Planned(("GET",), "static", "what changed since you last looked"),
    "adopt": Planned(("POST",), "open", "starting a project from a folder"),
    "space_roadmap": Planned(("GET", "POST"), "open", "a project's roadmap"),
    "space_runs": Planned(("GET", "POST"), "runs", "agent runs"),
    "run_stop": Planned(("POST",), "runs", "stopping a run"),
}


def reason(key: str) -> str:
    """The plain words a 501 carries: what is missing, and who builds it."""
    planned = PLANNED[key]
    return f"Not built yet: the {planned.track} track builds {planned.what}."


def not_built(key: str) -> ApiError:
    """The refusal for a planned route, for a module that serves some methods of a path but not all."""
    return ApiError("not_built", reason(key))


def routes() -> list[BaseRoute]:
    """One stub per planned route. They go last in the app, so a built route always matches first."""

    def stub(key: str) -> Route:
        async def planned(_: Request) -> Response:
            raise not_built(key)

        return Route(ROUTES[key], planned, methods=list(PLANNED[key].methods))

    return [stub(key) for key in PLANNED]
