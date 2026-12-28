"""How a design's map was left (docs/features/think-lab.md): kept beside the design,
never a step of it, and gone with it."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.clock import now
from athena.contracts import LAB_SPOT_MAX, ROUTES
from athena.export import bundle
from athena.lab import places, session, think
from athena.server import create_app
from conftest import TOKEN
from lab_kit import begun, out, point

BARE: dict[str, Any] = {"offs": [], "depth": 1, "own": [], "sides": []}


@pytest.fixture
def client(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(think, "_prepare", lambda _daemon, _space_id: None)
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


def off(key: str, x: float = 10, y: float = -20.5) -> dict[str, Any]:
    return {"id": key, "x": x, "y": y}


def put(client: TestClient, space: str, **more: Any) -> Any:
    at = ROUTES["lab_places"].format(id=space)
    r = client.put(at, json={**BARE, **more})
    assert r.status_code == 200, r.text
    assert client.get(at).json() == r.json()
    return r.json()


def test_the_map_is_there_as_it_was_left_and_the_design_has_not_moved(
    client: TestClient, daemon: Daemon
) -> None:
    space = begun(daemon)
    was = session.view(daemon, space)
    assert client.get(ROUTES["lab_places"].format(id=space)).json() == BARE
    left = {
        "offs": [off("a_oven"), off("p_bread", 5)],
        "depth": 2,
        "own": [{"id": "a_oven", "shows": 2}, {"id": "p_bread", "shows": 0}],
        "sides": [{"id": "a_oven", "side": "left"}],
    }
    assert put(client, space, **left) == left
    assert session.view(daemon, space) == was  # no round, no revision, nothing to take back
    session.hand(daemon, space, [point("p_salt", "Salt")])
    session.undo(daemon, space)
    assert places.read(daemon, space) == left
    assert put(client, space) == BARE  # it takes the place of all of it


def test_it_is_there_again_after_a_restart(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    space = begun(first)
    left = places.put(first, space, {**BARE, "offs": [off("p_bread")], "depth": 3})
    first.store.close()
    again = Daemon.open(tmp_path)
    assert places.read(again, space) == left
    again.store.close()


def test_what_the_design_never_had_is_left_out_and_what_is_out_of_it_keeps_its_place(
    client: TestClient, daemon: Daemon
) -> None:
    space = begun(daemon)
    session.hand(daemon, space, [out("p_bread")])
    nobody = {"own": [{"id": "p_nobody", "shows": 2}], "sides": [{"id": "a_nobody", "side": "right"}]}
    assert put(client, space, offs=[off("p_bread"), off("p_nobody")], **nobody) == {
        **BARE,
        "offs": [off("p_bread")],
    }


@pytest.mark.parametrize(
    "bad",
    [
        '"offs": [{"id": "a_oven", "x": NaN, "y": 0}]',
        '"offs": [{"id": "a_oven", "x": 0, "y": -Infinity}]',
        f'"offs": [{{"id": "a_oven", "x": {LAB_SPOT_MAX + 1}, "y": 0}}]',
        '"offs": [{"id": "a_oven", "x": "12", "y": 0}]',
        '"offs": [{"id": "a_oven", "x": true, "y": 0}]',
        '"offs": [{"id": "a_oven", "x": 1}]',
        '"offs": [{"id": 4, "x": 1, "y": 1}]',
        '"offs": ["a_oven"]',
        '"offs": {}',
        '"depth": 0',
        '"depth": true',
        '"own": [{"id": "a_oven", "shows": 3}]',
        '"own": [{"id": "a_oven"}]',
        '"sides": [{"id": "a_oven", "side": 1}]',
        '"sides": null',
    ],
)
def test_a_bad_one_is_refused_and_nothing_of_it_is_kept(client: TestClient, daemon: Daemon, bad: str) -> None:
    space = begun(daemon)
    at = ROUTES["lab_places"].format(id=space)
    good = '"offs": [{"id": "p_bread", "x": 1, "y": 1}], "depth": 2, "own": [], "sides": []'
    # of a name that is given twice the second counts
    r = client.put(at, content=f"{{{good}, {bad}}}")
    assert r.status_code == 400, r.text
    assert client.get(at).json() == BARE
    assert client.put(at, json={}).status_code == 400
    edge = [off("a_oven", LAB_SPOT_MAX, -LAB_SPOT_MAX)]
    assert put(client, space, offs=edge)["offs"] == edge


def test_a_design_that_is_not_there(client: TestClient) -> None:
    gone = ROUTES["lab_places"].format(id="spc_nobody")
    assert client.get(gone).status_code == client.put(gone, json=BARE).status_code == 404


def test_a_closed_project_still_reads_and_takes_none(client: TestClient, daemon: Daemon) -> None:
    space = begun(daemon)
    left = put(client, space, offs=[off("a_oven")])
    for phase in ("delivered", "closed"):
        assert client.post(ROUTES["space_phase"].format(id=space), json={"phase": phase}).status_code == 200
    at = ROUTES["lab_places"].format(id=space)
    assert client.put(at, json=BARE).status_code == 409
    assert client.get(at).json() == left


def test_the_export_carries_it_and_erasing_takes_it(client: TestClient, daemon: Daemon) -> None:
    space = begun(daemon)
    session.hand(daemon, space, [point("p_secret", "A secret")])  # an id that reads like a secret's name
    put(client, space, offs=[off("p_secret")])
    (row,) = bundle(daemon.store.db, now=now())["data"]["labs"]
    assert row["body"]["places"]["offs"] == {"p_secret": [10, -20.5]}
    daemon.spaces.erase(space)
    assert daemon.store.query("SELECT * FROM labs") == []
    assert "p_secret" not in json.dumps(bundle(daemon.store.db, now=now())["data"]["labs"])
