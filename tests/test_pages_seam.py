"""The seam between what is there and what is being built: no turn asks a part of a page, whatever answers
behind it, and the kept project goes the whole way from the view to a press and back."""

from __future__ import annotations

import inspect
import json
import re
from collections.abc import Callable
from types import ModuleType
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import intake, turn
from athena.app import Daemon
from athena.buildup import trade
from athena.contracts import EngineId
from athena.fill import run as fill
from athena.fill import witness
from athena.links.asked import Asked
from athena.needs import lifecycle
from athena.own import figures, kinds, workdays
from athena.pages import (
    can,
    carry,
    change,
    compose,
    edits,
    kept,
    live,
    plain,
    promise,
    read,
    run,
    says,
    show,
    stand,
    store,
    take,
    versions,
    write,
)
from athena.twins import setup
from pages_kit import ACT, Fake, project

PARTS: list[ModuleType] = [
    *(can, carry, change, compose, edits, figures, fill, intake, kept, kinds, live, plain, promise),
    *(read, run, says, show, stand, store, take, trade, versions, witness, workdays, write),
]


class Told(Fake):
    """Keeps the instructions and the tools of each turn, and answers in one word."""

    def __init__(self, id: EngineId) -> None:
        super().__init__(id, "m")
        self.turns: list[Any] = []

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Any:
        self.turns.append([messages, tools])
        return super().complete(messages, tools)


def five_turns(engine: EngineId) -> str:
    """What a turn is told outside any project, in a project with records, asked by an app, in a need and
    while an Athena is designed; ids and days made plain."""
    daemon, told = Daemon.open(None), Told(engine)
    list(turn.run_turn(daemon, told, "What next?", ""))
    space = project(daemon, "Garden")
    daemon.records.set_kinds(space, {"kinds": ["request", "note", "item"]})
    daemon.records.put(space, "note", {"title": "Water", "text": "Water on Friday"}, "person")
    list(turn.run_turn(daemon, told, "What next?", space))
    app = Asked(daemon.links, daemon.receipts, "lnk_test", "Notes", space)
    with app.acting():
        list(turn.run_turn(daemon, told, "What waits?", space, by_app=app))
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    list(turn.run_turn(daemon, told, "Plan our wedding", need))
    letters = daemon.spaces.create({"name": "Letters"})["id"]
    list(setup.say(daemon, told, setup.create(daemon, letters), "answers my landlord", None))
    daemon.store.close()
    assert len(told.turns) >= 5
    text = "\n".join(json.dumps(sent, sort_keys=True) for sent in told.turns)
    text = re.sub(r"\b([a-z]{2,6})_[0-9a-zA-Z]{8,}\b", r"\1_id", text)
    text = re.sub(r"\d{4}-\d\d-\d\d(T[\d:]+Z?)?", "day", text)
    # A need plans its page beside its first answer, on a thread of its own: either may be sent first.
    return "\n".join(sorted(text.splitlines()))


@pytest.mark.parametrize("engine", ["scripted", "muse"])
def test_a_turn_is_told_the_same_whether_a_page_answers_or_breaks(
    monkeypatch: pytest.MonkeyPatch, engine: EngineId
) -> None:
    before = five_turns(engine)

    def broken(name: str) -> Callable[..., Any]:
        def ask(*_: Any, **__: Any) -> Any:
            raise AssertionError(f"a turn asked {name}")

        return ask

    for part in PARTS:
        for name, given in inspect.getmembers(part, inspect.isfunction):
            if given.__module__ == part.__name__:
                monkeypatch.setattr(part, name, broken(f"{part.__name__}.{name}"))
    with pytest.raises(AssertionError):
        kinds.of(Daemon.open(None), "spc_1")
    assert five_turns(engine) == before


def test_the_kept_project_goes_from_the_view_to_a_press_and_back(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    kept.stand_in(monkeypatch.setattr)
    space = project(daemon)
    page = f"/spaces/{space}/page"
    view = client.get(page).json()
    assert (view["space_id"], view["state"], view["simulated"]) == (space, "in_use", True)
    keys = {k["key"] for k in view["own"]["kinds"]}
    assert set(view["version"]["promise"]["reads"]) - {"value"} <= keys
    known = {f"{r['kind']}:{r['key']}" for r in kept.case()["records"]}
    assert {about for word in view["says"]["words"] for about in word["about"]} <= known

    done = client.post(f"{page}/act", json=ACT).json()
    [row] = done["rows"]
    assert (row["kind"], row["key"], row["fields"]["done"]) == ("exam", "law", 8)
    assert row["was"][0]["fields"]["name"] == "Law for pharmacists"
    assert row["fields"]["name"] == "Law for pharmacists"  # the rest of it stays
    back = client.post(f"{page}/changes/{done['change']}/undo", json={}).json()
    assert (back["change"], back["figures"]) == (done["change"], view["figures"])
    assert client.get(page).json() == view


def test_nothing_of_a_page_is_kept_by_a_part_that_is_not_built(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    for path, body in (("write", {}), ("says", {}), ("say", {"words": "It moved"})):
        assert client.post(f"/spaces/{space}/page/{path}", json=body).status_code == 200
    for table in (
        "own_kinds",
        "own_values",
        "own_figures",
        "own_lists",
        "own_sets",
        "pages",
        "page_changes",
        "page_visits",
        "page_runs",
        "page_boxes",
    ):
        assert daemon.store.query(f"SELECT 1 FROM {table}") == [], table
