"""Routes the contract names before their track builds them (ADR 0080): each answers 501 `not_built` in
the one error shape, naming its track, behind the bearer like every route; no route is both planned and
built, and every route the contract names is one or the other."""

from __future__ import annotations

import re

from starlette.routing import Mount, Route
from starlette.testclient import TestClient

from athena import routes_planned
from athena.app import Daemon
from athena.contracts import ROUTES
from athena.server import create_app
from conftest import TOKEN


def _concrete(template: str) -> str:
    return re.sub(r"\{(\w+)\}", lambda m: f"x_{m.group(1)}", template)


def _built(daemon: Daemon) -> list[tuple[str, set[str]]]:
    """Every (path, methods) the app serves but the planned stubs; a mount serves every method."""
    served: list[tuple[str, set[str]]] = []
    for route in create_app(daemon, token=TOKEN).routes:
        if isinstance(route, Route):
            if route.endpoint.__module__ == routes_planned.__name__:
                continue
            # a parameter that may hold a slash, or must be a number, is the same address
            served.append((re.sub(r":(?:path|int)}", "}", route.path), set(route.methods or ())))
        elif isinstance(route, Mount):
            served.append((route.path, {"GET", "POST", "PUT", "DELETE"}))
    return served


def test_every_planned_route_answers_501_with_its_track(client: TestClient) -> None:
    for key, planned in routes_planned.PLANNED.items():
        for method in planned.methods if not planned.kept else ():
            r = client.request(method, _concrete(ROUTES[key]))
            assert r.status_code == 501, (key, method, r.status_code)
            body = r.json()
            assert body == {"error": "not_built", "reason": routes_planned.reason(key)}
            assert f"the {planned.track} track" in body["reason"]


def test_planned_routes_are_behind_the_bearer(daemon: Daemon) -> None:
    bare = TestClient(create_app(daemon, token=TOKEN))
    for key, planned in routes_planned.PLANNED.items():
        for method in planned.methods:
            assert bare.request(method, _concrete(ROUTES[key])).status_code == 401, key


def test_a_route_is_planned_or_built_never_both(daemon: Daemon) -> None:
    served = _built(daemon)
    for key, planned in routes_planned.PLANNED.items():
        clash = [(p, m) for p, m in served if p == ROUTES[key] and m & set(planned.methods)]
        if planned.kept:  # its own module reads the body already
            assert clash, f"{key} answers from a kept project, but nothing serves it"
        else:
            assert not clash, f"{key} is built now: take it out of PLANNED ({clash})"
    paths = {p for p, _ in served}
    unserved = {k for k, p in ROUTES.items() if p not in paths and k not in routes_planned.PLANNED}
    assert unserved <= PEERS_ONLY, unserved - PEERS_ONLY


#: Served only with the multi-device surface on (peer/wiring.py), which the test daemon leaves off.
PEERS_ONLY = {"peer_offers", "memory_conflicts"}


def test_planned_names_only_contract_routes() -> None:
    assert set(routes_planned.PLANNED) <= set(ROUTES)
    for planned in routes_planned.PLANNED.values():
        assert planned.methods and planned.track and planned.what
