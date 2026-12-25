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
    # Think lab (ADR NEXT-a, docs/features/think-lab.md)
    "labs": Planned(("GET", "POST"), "think lab", "the list of labs, and a new one from one sentence"),
    "lab": Planned(("GET",), "think lab", "a design as it stands"),
    "lab_answer": Planned(("POST",), "think lab", "answering a question, which changes the design at once"),
    "lab_say": Planned(("POST",), "think lab", "changing the design in the person's own words"),
    "lab_keep": Planned(("POST",), "think lab", "keeping drafts, or leaving them out"),
    "lab_idea": Planned(("POST",), "think lab", "taking an idea into the design, or refusing it"),
    "lab_undo": Planned(("POST",), "think lab", "taking the last answer back"),
    "lab_think": Planned(("POST",), "think lab", "preparing questions and drafts, again after a failure"),
    "lab_stop": Planned(("POST",), "think lab", "stopping what Athena is on"),
    "lab_rounds": Planned(("GET",), "think lab", "every round of a design"),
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
