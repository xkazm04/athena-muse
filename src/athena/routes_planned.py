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


_BUILDUP = "buildup-engine"

PLANNED: dict[str, Planned] = {
    "buildups": Planned(("GET", "POST"), _BUILDUP, "a project from one sentence"),
    "buildup": Planned(("GET", "DELETE"), _BUILDUP, "a project from one sentence"),
    "buildup_say": Planned(("POST",), _BUILDUP, "Athena reading the sentence and your own words"),
    "buildup_answer": Planned(("PUT",), _BUILDUP, "answering and changing an answer"),
    "buildup_decide": Planned(("POST",), _BUILDUP, "Decide for me"),
    "buildup_assume": Planned(("POST",), _BUILDUP, "Not sure yet"),
    "buildup_decide_rest": Planned(("POST",), _BUILDUP, "Decide the rest"),
    "buildup_sign": Planned(("POST",), _BUILDUP, "the signature that builds the workspace"),
    "space_workspace": Planned(("GET",), _BUILDUP, "the workspace a signed build-up made"),
    "space_outcome": Planned(("GET",), "develop", "the outcome of a delivered project, with its receipts"),
    "space_develop": Planned(("GET", "POST"), "develop", "grow, reuse or close under one signature"),
    "reuse": Planned(("GET",), "develop", "Reuse playbooks"),
    "reuse_one": Planned(("GET", "DELETE"), "develop", "Reuse playbooks"),
    "reuse_start": Planned(("POST",), "develop", "starting a project from a Reuse playbook"),
    "settings_tone": Planned(("POST",), "setup", "storing how Athena writes, talks and hears"),
    "voice": Planned(("GET",), "voice", "voice on this computer"),
    "voice_voices": Planned(("GET",), "voice", "the voices Athena can speak in"),
    "voice_install": Planned(
        ("POST",), "voice", "installing a voice or a hearing model, its size stated first"
    ),
    "voice_speak": Planned(("POST",), "voice", "speaking on this computer"),
    "voice_hear": Planned(("POST",), "voice", "hearing you on this computer"),
    "engine_candidate_probe": Planned(("POST",), "engines", "trying an engine before you choose it"),
    "engine_models": Planned(("GET",), "engines", "the models each engine offers"),
    "spend": Planned(("GET", "POST"), "setup", "one monthly cap over every project"),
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
