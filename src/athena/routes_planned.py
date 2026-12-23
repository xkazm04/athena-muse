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
    # How a page comes together (COMPOSITION.md), one group per package: each takes its own lines out.
    #
    # panel: the decision panel
    "space_ask_say": Planned(("POST",), "panel", "a question's own thread in the decision panel"),
    #
    # detail: a checklist line's layer and its pictures
    "space_item_detail": Planned(("GET", "POST"), "detail", "the layer under a checklist line"),
    "space_item_choose": Planned(("POST",), "detail", "choosing an option in a line's layer"),
    "space_picture": Planned(("GET",), "detail", "the pictures a decision shows"),
    #
    # overview: the blueprint graphic
    "space_overview": Planned(("GET",), "overview", "the overview of a need's page"),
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
