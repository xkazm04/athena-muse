"""Where the person put things on a design's canvas (docs/features/think-lab.md): kept beside the design,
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


@pytest.fixture
def client(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(think, "_prepare", lambda _daemon, _space_id: None)
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


def spot(key: str, x: float = 10, y: float = -20.5) -> dict[str, Any]:
    return {"id": key, "x": x, "y": y}


def put(client: TestClient, space: str, *spots: dict[str, Any], clear: tuple[str, ...] = ()) -> Any:
    at = ROUTES["lab_places"].format(id=space)
    r = client.put(at, json={"set": list(spots), "clear": list(clear)})
    assert r.status_code == 200, r.text
    assert client.get(at).json() == r.json()  # it answers all of them
    return r.json()["spots"]


def test_what_was_moved_stands_there_and_the_design_has_not_moved(client: TestClient, daemon: Daemon) -> None:
    space = begun(daemon)
    was = session.view(daemon, space)
    assert client.get(ROUTES["lab_places"].format(id=space)).json() == {"spots": []}
    assert put(client, space, spot("a_oven"), spot("heart", 0, 0)) == [spot("a_oven"), spot("heart", 0, 0)]
    assert put(client, space, spot("p_bread", 5), spot("a_oven", 7)) == [
        spot("a_oven", 7),
        spot("heart", 0, 0),
        spot("p_bread", 5),
    ]
    assert session.view(daemon, space) == was  # no round, no revision, nothing to take back
    session.hand(daemon, space, [point("p_salt", "Salt")])
    session.undo(daemon, space)
    assert len(client.get(ROUTES["lab_places"].format(id=space)).json()["spots"]) == 3


def test_places_are_there_again_after_a_restart(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    space = begun(first)
    places.put(first, space, [spot("p_bread")], [])
    first.store.close()
    again = Daemon.open(tmp_path)
    assert places.read(again, space) == {"spots": [spot("p_bread")]}
    again.store.close()


def test_clearing_forgets_and_clearing_all_tidies_up(client: TestClient, daemon: Daemon) -> None:
    space = begun(daemon)
    put(client, space, spot("a_oven"), spot("p_bread"), spot("p_rolls"))
    assert put(client, space, clear=("p_bread", "p_nobody")) == [spot("a_oven"), spot("p_rolls")]
    assert put(client, space, spot("a_oven", 1), clear=("a_oven",)) == [spot("p_rolls"), spot("a_oven", 1)]
    session.hand(daemon, space, [out("p_rolls")])
    assert put(client, space, clear=("a_oven",)) == []
    session.undo(daemon, space)  # out while all was tidied up: it has no old place either
    assert put(client, space) == []


def test_what_no_longer_stands_is_left_out_and_comes_back_to_its_place(
    client: TestClient, daemon: Daemon
) -> None:
    space = begun(daemon)
    put(client, space, spot("a_oven"), spot("p_bread"), spot("p_nobody"))
    session.hand(daemon, space, [out("p_bread")])
    assert put(client, space) == [spot("a_oven")]
    session.undo(daemon, space)
    assert put(client, space) == [spot("a_oven"), spot("p_bread")]


def test_an_idea_has_a_place_while_it_waits(client: TestClient, daemon: Daemon) -> None:
    space = begun(daemon)
    session.add(daemon, space, "draft", [], [{"name": "A bell", "text": "x", "changes": [point("p_x", "X")]}])
    assert put(client, space, spot("i_1")) == [spot("i_1")]
    session.idea(daemon, space, "i_1", take=False)
    assert put(client, space) == []


@pytest.mark.parametrize(
    "bad",
    [
        '{"id": "a_oven", "x": NaN, "y": 0}',
        '{"id": "a_oven", "x": 0, "y": -Infinity}',
        f'{{"id": "a_oven", "x": {LAB_SPOT_MAX + 1}, "y": 0}}',
        f'{{"id": "a_oven", "x": 0, "y": -{LAB_SPOT_MAX}.5}}',
        '{"id": "a_oven", "x": "12", "y": 0}',
        '{"id": "a_oven", "x": true, "y": 0}',
        '{"id": "a_oven", "x": 1}',
        '{"id": 4, "x": 1, "y": 1}',
        '"a_oven"',
    ],
)
def test_a_bad_number_is_refused_and_nothing_of_it_is_kept(
    client: TestClient, daemon: Daemon, bad: str
) -> None:
    space = begun(daemon)
    at = ROUTES["lab_places"].format(id=space)
    r = client.put(at, content=f'{{"set": [{{"id": "p_bread", "x": 1, "y": 1}}, {bad}], "clear": []}}')
    assert r.status_code == 400, r.text
    assert client.get(at).json() == {"spots": []}
    edge = spot("a_oven", LAB_SPOT_MAX, -LAB_SPOT_MAX)
    assert put(client, space, edge) == [edge]


def test_a_body_without_both_lists_and_a_design_that_is_not_there(client: TestClient, daemon: Daemon) -> None:
    at = ROUTES["lab_places"].format(id=begun(daemon))
    for body in ({}, {"set": []}, {"clear": []}, {"set": {}, "clear": []}, {"set": [], "clear": [1]}):
        assert client.put(at, json=body).status_code == 400
    gone = ROUTES["lab_places"].format(id="spc_nobody")
    assert client.get(gone).status_code == client.put(gone, json={"set": [], "clear": []}).status_code == 404


def test_a_closed_project_still_reads_and_takes_none(client: TestClient, daemon: Daemon) -> None:
    space = begun(daemon)
    put(client, space, spot("a_oven"))
    for phase in ("delivered", "closed"):
        assert client.post(ROUTES["space_phase"].format(id=space), json={"phase": phase}).status_code == 200
    at = ROUTES["lab_places"].format(id=space)
    assert client.put(at, json={"set": [], "clear": ["a_oven"]}).status_code == 409
    assert client.get(at).json() == {"spots": [spot("a_oven")]}


def test_the_export_carries_them_and_erasing_takes_them(client: TestClient, daemon: Daemon) -> None:
    space = begun(daemon)
    session.hand(daemon, space, [point("p_secret", "A secret")])  # an id that reads like a secret's name
    put(client, space, spot("p_secret"))
    (row,) = bundle(daemon.store.db, now=now())["data"]["labs"]
    assert row["body"]["places"] == {"p_secret": [10, -20.5]}
    daemon.spaces.erase(space)
    assert daemon.store.query("SELECT * FROM labs") == []
    assert "p_secret" not in json.dumps(bundle(daemon.store.db, now=now())["data"]["labs"])


def rest(key: str, x: float = 1, **name: float) -> dict[str, Any]:
    return {"id": key, "x": x, "y": 2, "w": 240, "h": 90.5, **name}


def test_the_rest_keeps_its_place_too_and_nobody_hears_of_it(daemon: Daemon, tmp_path: Path) -> None:
    space = begun(daemon)
    was = session.view(daemon, space)
    at = [rest("heart"), rest("a_oven", name_x=4, name_y=-6), rest("p_bread", 7)]
    now_ = places.put(daemon, space, [spot("p_rolls")], [], [*at, rest("p_nobody")], "branches")
    assert now_ == {"spots": [spot("p_rolls")], "settled": at, "look": "branches"}
    assert places.read(daemon, space) == now_
    assert session.view(daemon, space) == was  # no round, no revision
    # what is put somewhere later leaves it alone, and a new one takes the place of all of it
    assert places.put(daemon, space, [], ["p_rolls"])["settled"] == at
    assert places.put(daemon, space, [], [], [rest("heart")], "pages")["settled"] == [rest("heart")]


def test_what_is_out_has_no_place_to_tell_of(daemon: Daemon) -> None:
    space = begun(daemon)
    places.put(daemon, space, [], [], [rest("p_bread"), rest("p_rolls")], "branches")
    session.hand(daemon, space, [out("p_bread")])
    assert [s["id"] for s in places.read(daemon, space)["settled"]] == ["p_rolls"]
    session.undo(daemon, space)
    assert [s["id"] for s in places.read(daemon, space)["settled"]] == ["p_bread", "p_rolls"]


@pytest.mark.parametrize(
    ("settled", "look"),
    [
        ({}, "branches"),
        ([rest("p_bread")], None),
        ([rest("p_bread")], ""),
        ([rest("p_bread")], "x" * 41),
        ([{**rest("p_bread"), "w": -1}], "branches"),
        ([{**rest("p_bread"), "h": "9"}], "branches"),
        ([spot("p_bread")], "branches"),
        ([rest("a_oven", name_x=1)], "branches"),
        ([rest("p_bread", LAB_SPOT_MAX + 1)], "branches"),
    ],
)
def test_a_bad_rest_is_refused_and_what_was_moved_with_it_too(
    client: TestClient, daemon: Daemon, settled: Any, look: Any
) -> None:
    space = begun(daemon)
    at = ROUTES["lab_places"].format(id=space)
    r = client.put(at, json={"set": [spot("p_bread")], "clear": [], "settled": settled, "look": look})
    assert r.status_code == 400
    assert client.get(at).json() == {"spots": []}
