"""The sample world of `pnpm app:sample` (docs/features/sample-world.md): the script fills a folder and
serves it, and every page of the window finds something there. It runs inside its own walls, keeps what the
person did in it, and touches no folder it did not make."""

from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from sample_kit import POISON, SCRIPTS, World, made, opened, shell

NOW = datetime.now(UTC).replace(microsecond=0)


@pytest.fixture(scope="module")
def world(tmp_path_factory: pytest.TempPathFactory) -> Iterator[World]:
    with opened(tmp_path_factory.mktemp("sample") / "data", NOW) as it:
        yield it


#: What is counted before the sample is closed and after it is opened again.
STAYS = [
    ("/spaces", "spaces"),
    ("/routines", "routines"),
    ("/twins", "twins"),
    ("/links", "links"),
    ("/people/offers", "items"),
    ("/people/invites", "items"),
    ("/usage", "plans"),
    ("/many", "projects"),
]


def _rows(found: Any, way: str) -> int:
    """How much stands at `way` ("a.b") of an answer."""
    for key in filter(None, way.split(".")):
        found = found[key]
    return len(found) if isinstance(found, list | dict) else int(bool(found))


#: What was done "today" is little just after midnight.
A_DAY_AGO = f"{datetime.now(UTC) - timedelta(days=1):%Y-%m-%dT%H:%M:%SZ}"
#: Every page of the header's list, Home, and the pages inside a project and in Settings: what its window
#: asks for, where the rows are in the answer, and how many there have to be.
PAGES = {
    "home": [
        ("/home", "waits", 5),
        (f"/home?since={A_DAY_AGO}", "done", 5),
        ("/home", "next", 3),
    ],
    "projects": [("/spaces", "spaces", 8), ("/needs", "needs", 1)],
    "athena": [("/spaces/core/memory", "rows", 20), ("/journal", "days", 5), ("/alone", "items", 20)],
    "think lab": [
        ("/labs", "labs", 1),
        ("/labs/{Lighthouse}", "asks", 1),
        ("/labs/{Lighthouse}", "areas", 4),
    ],
    "twins": [("/twins", "twins", 3)],
    "devices": [("/devices", "peers", 2), ("/devices", "pending", 1)],
    "monitoring": [("/usage", "plans", 2), ("/usage", "keys", 1), ("/usage/accounts", "accounts", 1)],
    "theming": [("/athenas", "athenas", 1)],
    "setup": [("/buildups", "buildups", 1), ("/reuse", "playbooks", 1), ("/many", "projects", 6)],
    "settings": [
        ("/settings", "person.name", 1),
        ("/settings", "manner", 3),
        ("/connectors", "connections", 1),
    ],
    "people": [
        ("/people/friends", "items", 3),
        ("/people/projects", "items", 1),
        ("/people/invites", "items", 1),
        ("/people/offers", "items", 1),
        ("/people/reports", "items", 4),
    ],
    "links": [("/links", "links", 2)],
    "a project": [
        ("/spaces/{Music}/report", "values", 5),
        ("/spaces/{Music}/files", "files", 1),
        ("/spaces/{Music}/receipts", "receipts", 3),
        ("/conversation?space_id={Music}", "turns", 5),
        ("/spaces/{Papertrail}/outcome", "receipts", 1),
        ("/spaces/{Papertrail}/develop", "reuse", 1),
        ("/spaces/{Eva's}/page", "lists", 3),
    ],
    "records": [("/spaces/{Music}/records", "records", 20)],
    "routines": [("/routines", "routines", 5), ("/spaces/{Music}/routines", "routines", 3)],
    "apps": [("/apps", "apps", 1), ("/spaces/{Music}/apps", "apps", 2)],
    "memory": [("/spaces/{Music}/memory", "rows", 10), ("/spaces/{Dinners}/memory", "rows", 1)],
    "agents": [
        ("/spaces/{Music}/agents", "agents", 1),
        ("/spaces/{The studio}/agents", "agents", 1),
        ("/spaces/{The studio}/agent-notes", "notes", 3),
    ],
    "swarms": [("/spaces/{The studio}/swarms", "swarms", 2)],
    "work": [
        ("/spaces/{The studio}/roadmap", "goals", 4),
        ("/spaces/{The studio}/runs", "runs", 5),
        ("/spaces/{The studio}/versions", "versions", 3),
    ],
}


@pytest.mark.parametrize("page", PAGES)
def test_every_page_finds_something_there(world: World, page: str) -> None:
    for path, way, least in PAGES[page]:
        at = path
        if "{" in path:
            begins = path[path.index("{") + 1 : path.index("}")]
            at = path.replace("{" + begins + "}", world.space(begins))
        assert _rows(world.get(at), way) >= least, (path, way)


def test_the_channel_says_what_it_missed_while_the_computer_slept(world: World) -> None:
    routines = world.get(f"/spaces/{world.space('Music')}/routines")["routines"]
    slept = [r for r in routines if "asleep" in r]
    assert slept and all(r["asleep"]["why"] == "slept" for r in slept)
    assert any(r["last_run"]["started"] >= r["asleep"]["until"] for r in slept)  # and was checked again


def test_the_others_were_asked_in_think_lab_and_in_a_build_up(world: World) -> None:
    lab = world.space("Lighthouse")
    asked = [f"{lab}:{ask['id']}" for ask in world.get(f"/labs/{lab}")["asks"]]
    buildup = world.get(f"/buildups/{world.made['buildup']}")
    assert buildup["state"] == "asking"
    first = world.get(f"/consults?surface=lab&ref={asked[0]}")
    second = world.get(f"/consults?surface=interview&ref={buildup['id']}:{buildup['current']}")
    assert first["consults"] and second["consults"]


def test_a_twin_works_one_is_paused_and_one_is_being_set_up_each_in_a_project_of_the_life(
    world: World,
) -> None:
    twins = world.get("/twins")["twins"]
    assert sorted(t["state"] for t in twins) == ["live", "paused", "setting_up"]
    assert {t["space_id"] for t in twins} < set(world.spaces.values())
    live = world.get(f"/twins/{world.made['twins']['live']}")
    assert live["waiting"] and live["week"]["sent"] > 0
    gmail = next(c for c in live["channels"] if c["kind"] == "gmail")
    assert gmail["grant"]["left"] > 0  # Auto is a signed limit, and it holds
    resting = world.get(f"/twins/{world.made['twins']['paused']}")
    assert resting["paused_because"]


def test_the_swarms_on_the_page_are_what_the_contract_says(world: World) -> None:
    from athena.contracts import Swarm
    from shape_kit import conforms

    for swarm in world.get(f"/spaces/{world.space('The studio')}/swarms")["swarms"]:
        conforms(swarm, Swarm)


def test_all_of_it_says_simulated_and_nothing_runs_by_itself(world: World) -> None:
    assert world.get("/engine")["simulated"] is True
    assert all("(simulated)" in space["name"] for space in world.get("/spaces")["spaces"] if space["id"])
    assert all("(simulated)" in name for name in world.spaces)
    standing = world.get("/standing")
    assert (standing["active"], standing["night"]) == (0, 0)  # closing the window ends it


def test_a_made_up_key_is_tried_at_a_stand_in_and_says_so(world: World) -> None:
    """ADR 0223: all of it can be walked, and no provider is asked."""
    code, tried = world.ask("POST", "/keys/admin/anthropic", {"key": "sk-ant-admin01-sample-0000000001"})
    assert (code, tried["check"], tried["kept"], tried["simulated"]) == (200, "works", True, True)
    admin = next(
        k for k in world.get("/keys")["keys"] if (k["kind"], k["provider"]) == ("admin", "anthropic")
    )
    assert admin["source"] != "memory" and admin["real"]["usd"] > 0
    _, no = world.ask("POST", "/keys/model/openai", {"key": "sk-sample-refused-0000000001"})
    assert (no["check"], no["kept"]) == ("refused", False)
    assert world.ask("DELETE", "/keys/admin/anthropic")[0] == 200


def test_no_key_of_the_shell_reaches_it(world: World) -> None:
    assert world.get("/engine")["key"] == "absent"
    code = (
        "import sys, os, json; sys.path.insert(0, sys.argv[1]); import sample_walls;"
        "sample_walls.close(None); print(json.dumps(dict(os.environ)))"
    )
    run = subprocess.run(
        [sys.executable, "-c", code, str(SCRIPTS)],
        capture_output=True,
        encoding="utf-8",
        env=shell(),
        check=True,
    )
    left = json.loads(run.stdout)
    assert not set(left.values()) & set(POISON.values())
    assert not set(left) & set(POISON)


def test_nothing_past_this_computer_was_asked_for_and_the_wall_would_have_refused_it(
    world: World, tmp_path: Path
) -> None:
    for path in ("/devices", "/usage", "/consult/makers", "/updates", "/voice", "/catalogue", "/connectors"):
        world.get(path)
    import_walls = "import sys; sys.path.insert(0, sys.argv[1]); import sample_walls, pathlib;"
    tries = (
        "sample_walls.close(pathlib.Path(sys.argv[2]));"
        "import socket, subprocess\n"
        "for go in (lambda: socket.create_connection(('example.com', 443), 2),"
        " lambda: socket.create_connection(('192.0.2.1', 443), 2),"
        " lambda: socket.socket(socket.AF_INET, socket.SOCK_DGRAM).sendto(b'x', ('192.0.2.1', 9)),"
        " lambda: subprocess.run(['claude', '--version'])):\n"
        "  try: go()\n"
        "  except OSError: pass\n"
        "  else: sys.exit('it went through')\n"
    )
    subprocess.run([sys.executable, "-c", import_walls + tries, str(SCRIPTS), str(tmp_path)], check=True)
    control = [json.loads(line) for line in (tmp_path / "walls.jsonl").read_text("utf-8").splitlines()]
    assert [t["what"] == "program" for t in control] == [False, False, False, True]
    log = world.folder / "walls.jsonl"
    assert not log.exists() or log.read_text("utf-8") == ""


def _content(folder: Path) -> dict[str, list[tuple[Any, ...]]]:
    """What a person would read in the folder, without the ids."""
    asks = {
        "projects": "SELECT name, brief, created FROM spaces",
        "talk": "SELECT role, text, created FROM turns",
        "memory": "SELECT kind, text, created FROM memory",
        "cards": "SELECT action, label, state, created FROM cards",
        "costs": "SELECT count(*) FROM ledger",
    }
    db = sqlite3.connect(folder / "athena.db")
    try:
        return {name: sorted(db.execute(sql).fetchall(), key=repr) for name, sql in asks.items()}
    finally:
        db.close()


def test_two_folders_filled_at_one_moment_hold_the_same_life(tmp_path: Path) -> None:
    with ThreadPoolExecutor() as both:
        runs = both.map(lambda name: made(tmp_path / name, "--now", NOW.isoformat()), ("one", "two"))
    for run in runs:
        assert run.returncode == 0, run.stderr
    assert _content(tmp_path / "one") == _content(tmp_path / "two")


def test_opened_again_it_is_as_the_person_left_it(tmp_path: Path) -> None:
    folder = tmp_path / "data"
    with opened(folder) as first:
        waits = [c["id"] for c in first.get("/cards")["cards"] if c["state"] == "waiting"]
        first.post(f"/decisions/{waits[0]}", {"verdict": "decline"})
        mine = first.post("/spaces", {"name": "A shelf for the hall"})["id"]
        counted = {path: _rows(first.get(path), way) for path, way in STAYS}
    with opened(folder) as again:
        cards = {c["id"]: c["state"] for c in again.get("/cards")["cards"]}
        assert cards[waits[0]] != "waiting"
        assert mine in {space["id"] for space in again.get("/spaces")["spaces"]}
        assert {path: _rows(again.get(path), way) for path, way in STAYS} == counted
        assert len(again.get("/devices")["peers"]) >= 2
        live = again.made["twins"]["live"]
        assert again.get(f"/twins/{live}/threads")["threads"]  # its mailbox answers again
        draft = next(
            c for c in again.get("/cards")["cards"] if c["action"] == "twin_send" and c["state"] == "waiting"
        )
        sent = again.get(f"/twins/{live}")["week"]["sent"]
        again.post(f"/decisions/{draft['id']}", {"verdict": "approve"})
        assert again.get(f"/twins/{live}")["week"]["sent"] == sent + 1


def test_a_folder_it_did_not_make_is_left_alone(tmp_path: Path) -> None:
    kept = tmp_path / "letters.txt"
    kept.write_text("mine", encoding="utf-8")
    run = made(tmp_path)
    assert run.returncode == 2 and "folder" in run.stderr
    assert [p.name for p in tmp_path.iterdir()] == ["letters.txt"] and kept.read_text("utf-8") == "mine"
