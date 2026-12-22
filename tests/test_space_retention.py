"""A close that states what is kept (ADR 0049): closing a project stops what it had running (its agents
and every lease on it, its routines, its live twin) and answers what it keeps, how long each kind
stays, what was stopped, what is on paired devices and what erasing does. The statement is counted
from the store; erasing still removes everything."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from starlette.testclient import TestClient

from agents_kit import connect
from agents_kit import project as app_project
from apps_fake import HttpApp
from athena.app import Daemon
from athena.contracts import ROUTES, RUNS_KEPT
from athena.retention import ELSEWHERE, ERASE, NOTHING_NEW, TWIN_CLOSED, Held, Stopped, build, done_lines
from records_kit import project as records_project
from twins_web_kit import web_twin

URL = ROUTES["space_retention"]


def phase(client: TestClient, space: str, to: str) -> dict[str, object]:
    r = client.post(f"/spaces/{space}/phase", json={"phase": to})
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


# --- the pure statement -------------------------------------------------------------------------------


def test_nothing_held_is_listed_as_nothing() -> None:
    said = build("spc_1", Held(), [])
    english = {k: v for k, v in said.items() if not k.endswith("_code")}
    assert english == {"space_id": "spc_1", "kept": [], "stopped": [], "elsewhere": ELSEWHERE, "erase": ERASE}
    assert said["erase_code"] == {"code": "retention.erase", "values": {}} and said["stopped_code"] == []


def test_each_kind_held_says_how_long_it_stays() -> None:
    held = Held(facts=3, episodes=12, trash=1, turns=20, runs=7, files=2, twin=1, episode_days=90)
    kept = {line["what"]: (line["count"], line["kept"]) for line in build("spc_1", held, [])["kept"]}
    assert kept == {
        "facts": (3, "until you delete them or erase the project"),
        "exchanges in her memory": (12, "90 days after each was said, then swept"),
        "deleted memories": (1, "restorable for a day after each was deleted, then gone"),
        "conversation messages": (20, "until you erase the project"),
        "files": (2, "on this computer, until you erase the project"),
        "routine runs": (7, f"the last {RUNS_KEPT} of each routine, until you erase the project"),
        "twin, with its voice, missions and messages": (1, "until you erase the project"),
    }
    forever = build("spc_1", Held(episodes=1), [])["kept"][0]
    assert forever["kept"] == "until you delete them or erase the project"


DONE: list[tuple[Stopped, list[str]]] = [
    (Stopped(), [NOTHING_NEW]),
    (Stopped(routines=1), [NOTHING_NEW, "Stopped its routine: past runs stay."]),
    (
        Stopped(routines=3, agents=1),
        [NOTHING_NEW, "Stopped its 3 routines: past runs stay.", "Revoked the access of 1 outside agent."],
    ),
    (
        Stopped(agents=2, twin=True),
        [NOTHING_NEW, "Revoked the access of 2 outside agents.", "Paused its twin: it sends nothing."],
    ),
]


@pytest.mark.parametrize(("stopped", "lines"), DONE)
def test_what_a_close_did_in_plain_words(stopped: Stopped, lines: list[str]) -> None:
    assert done_lines(stopped) == lines


# --- through the daemon -------------------------------------------------------------------------------


@pytest.fixture
def app() -> Iterator[HttpApp]:
    with HttpApp() as served:
        yield served


def test_closing_stops_what_ran_and_answers_what_is_kept(
    client: TestClient, daemon: Daemon, app: HttpApp
) -> None:
    space = app_project(daemon, app.url)
    daemon.records.set_kinds(space, {"kinds": ["creator", "track"]})
    routines = daemon.routines.ensure_defaults(space)
    assert routines and all(r["state"] == "on" for r in routines)
    _, twin_id = web_twin(daemon, ("gmail",), state="live", space_id=space)
    lease = connect(client, space, label="Claude")["lease"]
    daemon.memory.add(space, "Mastering at -14 LUFS")
    daemon.memory.append_episode(space, "Person: hi\nAthena: hello")
    daemon.conversation.append(space, "person", "hi")
    client.post("/settings/memory", json={"episode_days": 30})

    assert "retention" not in phase(client, space, "delivered")  # only closing states it
    closed = phase(client, space, "closed")
    assert closed["phase"] == "closed" and closed["id"] == space  # still the project's summary
    said = closed["retention"]
    assert isinstance(said, dict)
    assert said["stopped"] == done_lines(Stopped(agents=1, routines=len(routines), twin=True))
    kept = {line["what"]: line for line in said["kept"]}
    assert kept["facts"]["count"] == 1 and kept["conversation messages"]["count"] == 1
    assert kept["exchanges in her memory"]["kept"] == "30 days after each was said, then swept"
    assert kept["twin, with its voice, missions and messages"]["count"] == 1
    assert (said["elsewhere"], said["erase"]) == (ELSEWHERE, ERASE)

    # what it says it stopped is stopped
    assert all(r["state"] == "paused" and "next_at" not in r for r in daemon.routines.of_space(space))
    row = daemon.twins.row(twin_id)
    assert (row["state"], row["paused_because"]) == ("paused", TWIN_CLOSED)
    listed = client.get(f"/spaces/{space}/agents").json()["agents"]
    assert [a["state"] for a in listed if a["id"] == lease["id"]] == ["ended"]

    # read again later: the same kept lines, and what stands stopped
    again = client.get(URL.format(id=space)).json()
    assert again["kept"] == said["kept"]
    assert again["stopped"][:2] == [NOTHING_NEW, "No outside agent has access to it."]
    n = len(routines)
    assert ("Its routine is stopped." if n == 1 else f"Its {n} routines are stopped.") in again["stopped"]
    assert "Its twin sends nothing." in again["stopped"]

    # closing again changes nothing and states nothing new; erasing still removes everything
    assert "retention" not in phase(client, space, "closed")
    assert client.delete(f"/spaces/{space}").status_code == 200
    assert client.get(URL.format(id=space)).status_code == 404


def test_an_open_project_states_what_it_keeps_and_nothing_stopped(client: TestClient, daemon: Daemon) -> None:
    space = records_project(daemon, ["creator"])
    daemon.memory.add(space, "A fact")
    said = client.get(URL.format(id=space)).json()
    assert said["stopped"] == [] and [line["what"] for line in said["kept"]] == ["facts"]
    assert client.get(URL.format(id="core")).status_code == 404  # core is never closed


def test_a_closed_project_with_nothing_running_stops_nothing_more(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Quiet"})["id"]
    phase(client, space, "delivered")
    said = phase(client, space, "closed")["retention"]
    assert isinstance(said, dict) and said["stopped"] == [NOTHING_NEW] and said["kept"] == []
