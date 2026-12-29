"""The routes of a page of her own: each reads its body whole and refuses what does not belong there, and the
kept project answers behind them until its package lands."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES, TEXT_MAX, PageView
from athena.pages import bodies, kept, run
from athena.server import create_app
from conftest import TOKEN
from pages_kit import ACT, project

SHOW = {"look": "dark", "trial": "two weeks", "later": 3}
CHECKED = {
    "found": [{"check": "errors", "ok": "yes"}],
    "days": [{"day": "today", "words": "Pharmacology", "leaves": []}],
    "seconds": 4,
}
TAKE = {"name": "My exams", "kind": "text", "body": "Pharmacology, 25 January"}
#: route -> (method, a body that is taken)
TAKEN: dict[str, tuple[str, dict[str, Any] | None]] = {
    "space_page": ("GET", None),
    "space_page_write": ("POST", {}),
    "space_page_stop": ("POST", {}),
    "space_page_say": ("POST", {"words": "The law exam moved to the 14th", "about": ["exam:law"]}),
    "space_page_act": ("POST", ACT),
    "space_page_mode": ("POST", {"change_mode": "ask"}),
    "space_page_carry": ("POST", {"changes": [1]}),
    "space_page_says": ("POST", {}),
    "space_page_changes": ("GET", None),
    "space_page_find": ("GET", None),
    "space_page_undo": ("POST", {}),
    "space_page_versions": ("GET", None),
    "space_page_use": ("POST", {}),
    "space_page_checked": ("POST", CHECKED),
    "space_page_show": ("POST", SHOW),
    "space_page_take": ("POST", TAKE),
    "space_fill": ("POST", {}),
    "space_fill_stop": ("POST", {}),
}


@pytest.fixture(autouse=True)
def _kept_page(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every project here has the kept project's page."""
    kept.stand_in(monkeypatch.setattr)


def at(key: str, space: str, n: str = "1") -> str:
    return ROUTES[key].replace("{id}", space).replace("{n}", n)


#: A file needs a data folder, which a daemon in memory has none of (`test_pages_take`).
@pytest.mark.parametrize("key", [k for k in TAKEN if k != "space_page_take"])
def test_each_route_answers_and_a_project_that_is_not_there_is_404(
    client: TestClient, daemon: Daemon, key: str
) -> None:
    method, body = TAKEN[key]
    answered = client.request(method, at(key, project(daemon)), json=body)
    assert answered.status_code == 200, answered.text
    gone = client.request(method, at(key, "spc_none"), json=body)
    assert (gone.status_code, gone.json()["error"]) == (404, "unknown_ref")


@pytest.mark.parametrize("key", [k for k, (method, _) in TAKEN.items() if method == "POST"])
def test_a_body_holds_what_its_shape_names_and_nothing_else(
    client: TestClient, daemon: Daemon, key: str
) -> None:
    url = at(key, project(daemon))
    for raw in ('{"surprise": 1}', "[]", "not json"):
        r = client.post(url, content=raw)
        assert (r.status_code, r.json()["error"]) == (400, "bad_request"), raw


BAD_ACTS: list[dict[str, Any]] = [
    {"n": 1},
    {**ACT, "n": True},
    {**ACT, "sure": False},
    {"n": 1, "put": [{"kind": "exam", "key": "law"}]},
    {"n": 1, "put": [{"kind": "exam", "key": "law", "fields": {"done": None}}]},
    {"n": 1, "put": [{"kind": "exam", "key": "", "fields": {"done": 8}}]},
    {"n": 1, "put": ACT["put"], "remove": ["exam:law"]},
    {"n": 1, "remove": ["law"]},
    {"n": 1, "remove": [f"exam:{i}" for i in range(bodies.ROWS_MAX + 1)]},
]


@pytest.mark.parametrize("body", BAD_ACTS)
def test_a_press_that_says_too_little_or_twice_is_refused(
    client: TestClient, daemon: Daemon, body: dict[str, Any]
) -> None:
    r = client.post(at("space_page_act", project(daemon)), json=body)
    assert (r.status_code, r.json()["error"]) == (400, "bad_request")


def test_sizes_and_words_are_held(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon)
    for body in ({"words": "  "}, {"words": "x" * (TEXT_MAX + 1)}, {"words": "hm", "about": [""]}):
        assert client.post(at("space_page_say", space), json=body).status_code == 400
    assert client.post(at("space_page_carry", space), json={"changes": []}).status_code == 400
    assert client.post(at("space_page_show", space), json={"look": "blue"}).status_code == 400
    assert client.post(at("space_page_show", space), json={"look": "dark", "trial": "ten"}).status_code == 400
    raw = '{"n": 1, "put": [{"kind": "exam", "key": "law", "fields": {"done": NaN}}]}'
    assert client.post(at("space_page_act", space), content=raw).status_code == 400
    monkeypatch.setattr(bodies, "BODY_MAX", 100)
    long = client.post(at("space_page_take", space), json={**TAKE, "body": "x" * 200})
    assert long.status_code == 400


def test_a_whole_new_page_is_asked_for_in_words_of_its_own(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[bool] = []

    def write(_: Daemon, space_id: str, *, anew: bool = False) -> PageView:
        asked.append(anew)
        return kept.view(space_id)

    monkeypatch.setattr(run, "write", write)
    url = at("space_page_write", project(daemon))
    for body in ({}, {"anew": True}):
        assert client.post(url, json=body).status_code == 200
    assert asked == [False, True]
    for bad in ({"anew": False}, {"anew": 1}, {"anew": "yes"}, {"anew": None}, {"again": True}):
        r = client.post(url, json=bad)
        assert (r.status_code, r.json()["error"]) == (400, "bad_request"), bad
    assert asked == [False, True]


def test_a_line_or_a_version_that_is_no_number_is_not_there(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    for key in ("space_page_undo", "space_page_use", "space_page_checked"):
        for n in ("0", "-1", "one", "²", "9" * 12):
            r = client.post(at(key, space, n), json=CHECKED if key.endswith("checked") else {})
            assert r.status_code == 404, (key, n)


def test_a_closed_project_shows_its_page_and_takes_nothing_new(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space,))
    assert client.get(at("space_page", space)).status_code == 200
    for key in ("space_page_act", "space_page_say", "space_page_write", "space_fill", "space_page_undo"):
        r = client.post(at(key, space), json=TAKEN[key][1])
        assert (r.status_code, r.json()["error"]) == (409, "space_closed"), key


def test_a_ticket_opens_nothing_yet(client: TestClient) -> None:
    assert client.get("/pages/show/kept").status_code == 404


def test_a_file_the_person_brought_is_kept_once_whole(disk: Daemon) -> None:
    client = TestClient(create_app(disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    space = project(disk)
    url = at("space_files", space)
    r = client.post(url, params={"name": "offer.pdf"}, content=b"%PDF-1.7 one")
    item = r.json()
    assert (r.status_code, item["origin"], item["reading"], item["size"]) == (200, "you", "waiting", 12)
    assert [f["id"] for f in client.get(url).json()["files"]] == [item["id"]]
    assert client.get(f"{url}/{item['id']}").content == b"%PDF-1.7 one"
    assert client.post(url, params={"name": "empty.txt"}, content=b"").status_code == 400
    assert client.post(url, content=b"no name").status_code == 400
    assert client.post(at("space_files", "spc_none"), params={"name": "a"}, content=b"a").status_code == 404
    assert not list((Path(str(disk.data_dir)) / "spaces" / space / "files" / "incoming").iterdir())


def test_a_file_that_is_too_large_leaves_nothing(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("athena.pages.routes.FILE_MAX_BYTES", 10)
    client = TestClient(create_app(disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    space = project(disk)
    r = client.post(at("space_files", space), params={"name": "film.mp4"}, content=b"x" * 11)
    assert (r.status_code, r.json()["error"]) == (400, "bad_request")
    assert disk.files.list(space) == []
    assert not list((Path(str(disk.data_dir)) / "spaces" / space / "files" / "incoming").iterdir())
