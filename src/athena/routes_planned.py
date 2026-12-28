"""Routes the contract names before their track builds them (ADR 0080).

Each answers 501 `not_built` in the daemon's one error shape, naming the track that builds it, so a
window can draw its control as planned with that reason rather than guess. A track that builds a route
takes its line out of PLANNED and serves it from its own module; tests/test_routes_planned.py fails
while a route is both planned and served, or named in neither place.

A line with `kept` is served already: its module reads the body and refuses what does not belong there, and
answers from a kept project of an invented person until its track lands. The line stays until then, so that
what is not real yet can be listed.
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
    kept: bool = False  # served from its own module, which answers from a kept project until then


def _kept(track: str, what: str, *methods: str) -> Planned:
    return Planned(methods or ("POST",), track, what, kept=True)


PLANNED: dict[str, Planned] = {
    # swarms (docs/concepts/swarms)
    "space_swarms": Planned(("GET", "POST"), "swarm", "a plan for several agents"),
    "swarm": Planned(("POST",), "swarm", "changing a swarm's plan"),
    "swarm_sign": Planned(("POST",), "swarm", "signing a swarm's plan"),
    "swarm_stop": Planned(("POST",), "swarm", "stopping a swarm"),
    "swarm_answer": Planned(("POST",), "swarm", "answering a swarm's question"),
    "space_helping": Planned(("GET", "POST"), "swarm devices", "working for a paired computer"),
    # a page of her own (wave 1)
    "space_page": _kept("W1.3", "the page as it stands", "GET"),
    "space_page_write": _kept("W1.3", "writing the page"),
    "space_page_stop": _kept("W1.3", "stopping the writing"),
    "space_page_act": _kept("W1.3", "a press on the page"),
    "space_page_says": _kept("W1.3", "what she says on it today"),
    "space_page_changes": _kept("W1.3", "the list of what was done", "GET"),
    "space_page_undo": _kept("W1.3", "taking a line of it back"),
    "space_page_versions": _kept("W1.3", "the versions of the page", "GET"),
    "space_page_use": _kept("W1.3", "going back to a version"),
    "space_page_checked": _kept("W1.3", "going on with what the window found"),
    "space_page_say": _kept("W1.9", "a sentence typed under the page"),
    "space_page_carry": _kept("W1.9", "carrying an entry on to what else it changes"),
    "space_page_take": _kept("W1.9", "taking something away as a file"),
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

    return [stub(key) for key, planned in PLANNED.items() if not planned.kept]
