"""She tells you when she finds something: a schedule's first look is a quiet starting point; after it, new
finds and changed figures are counted on the project and told once."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.routines.host import Host
from athena.standing import schedules, since
from standing_kit import Lister, LoopbackShell, Pages, schedule, static_project
from test_standing_price import Priced

A = ("/flat/1", "Flat by the park", "9,400,000 CZK")
B = ("/flat/2", "Flat on Long Street", "8,000,000 CZK")
C = ("/flat/3", "Attic flat", "7,000,000 CZK")


@pytest.fixture
def pages() -> Iterator[Pages]:
    with Pages() as served:
        yield served


@pytest.fixture
def events(daemon: Daemon) -> list[dict[str, Any]]:
    heard: list[dict[str, Any]] = []
    daemon.events.listen(lambda e: heard.append(dict(e)))
    return heard


def made(daemon: Daemon, pages: Pages) -> tuple[str, str]:
    space = static_project(daemon, pages.origin)
    daemon.store.run("UPDATE spaces SET created = '2026-01-01T00:00:00Z' WHERE id = ?", (space,))
    plan = schedules.plan(daemon, space, schedule(pages.origin))
    return space, schedules.create(daemon, space, plan)["id"]


def told(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [e["finds"] for e in events if "finds" in e]


def codes(daemon: Daemon, space: str) -> list[tuple[str, str]]:
    found = since.since(daemon, space)["changes"]
    return [(c["title"], c.get("code", {}).get("code", "")) for c in found]


def counted(client: TestClient, space: str) -> tuple[int | None, int | None]:
    one = client.get(f"/spaces/{space}").json().get("finds")
    [listed] = [s for s in client.get("/spaces").json()["spaces"] if s["id"] == space]
    return one, listed.get("finds")


def test_the_first_look_is_a_quiet_starting_point(
    client: TestClient, daemon: Daemon, pages: Pages, events: list[dict[str, Any]]
) -> None:
    space, routine = made(daemon, pages)
    pages.listings = [A, B]
    host = Host(daemon, Priced)
    with LoopbackShell(daemon.relay):
        first = host.run_now(routine)
        assert first["kept"] == 2 and "start" not in first and "new" not in first
        assert counted(client, space) == (None, None) and told(events) == []
        assert codes(daemon, space) == [("New listings", "standing.since.start")]
        pages.listings = [(A[0], A[1], "9,000,000 CZK"), B, C]
        host.run_now(routine)
    assert counted(client, space) == (2, 2)  # one new, one changed
    [notice] = told(events)
    assert (notice["space_id"], notice["name"], notice["n"]) == (space, "New listings", 2)
    assert notice["words_code"] == {
        "code": "standing.finds.notice",
        "values": {"name": "New listings", "n": 2},
    }
    assert not any(title in notice["words"] for title in (A[1], C[1]))
    assert ("Attic flat", "") in codes(daemon, space)

    daemon.store.run("UPDATE routine_runs SET ended = '2026-02-01T00:00:00Z'")
    events.clear()
    until = clock.now_iso()
    assert client.post(f"/spaces/{space}/seen", json={"until": until}).status_code == 200
    assert counted(client, space) == (None, None)
    assert {"type": "space_changed", "space_id": space} in [
        {k: e[k] for k in ("type", "space_id") if k in e} for e in events
    ]


def test_an_empty_first_run_is_a_first_run(
    daemon: Daemon, pages: Pages, events: list[dict[str, Any]]
) -> None:
    _, routine = made(daemon, pages)
    host = Host(daemon, Lister)
    with LoopbackShell(daemon.relay):
        host.run_now(routine)
        pages.listings = [A]
        host.run_now(routine)
    assert [n["n"] for n in told(events)] == [1]


def test_what_the_limit_left_for_later_was_there_already(
    client: TestClient, daemon: Daemon, pages: Pages, events: list[dict[str, Any]]
) -> None:
    daemon.usage.params.set("fetch_max_items", 2)
    space, routine = made(daemon, pages)
    host = Host(daemon, Lister)
    pages.listings = [A, B, C]
    with LoopbackShell(daemon.relay):
        host.run_now(routine)
        assert host.run_now(routine)["kept"] == 1
    assert counted(client, space) == (None, None) and told(events) == []


def test_a_schedule_that_ran_before_is_past_its_start(
    daemon: Daemon, pages: Pages, events: list[dict[str, Any]]
) -> None:
    _, routine = made(daemon, pages)
    daemon.store.run(
        "INSERT INTO routine_runs(id, space_id, routine_id, started, ended, outcome, body)"
        " SELECT 'run_old', space_id, id, ?, ?, 'ran', ? FROM routines WHERE id = ?",
        (
            "2026-01-02T00:00:00Z",
            "2026-01-02T00:00:00Z",
            '{"id": "run_old", "routine_id": "' + routine + '", "started": "2026-01-02T00:00:00Z",'
            ' "outcome": "ran", "found": 0, "kept": 0, "cards": 0}',
            routine,
        ),
    )
    pages.listings = [A]
    with LoopbackShell(daemon.relay):
        Host(daemon, Lister).run_now(routine)
    assert [n["n"] for n in told(events)] == [1]


def test_with_the_setting_off_it_is_counted_and_not_told(
    client: TestClient, daemon: Daemon, pages: Pages, events: list[dict[str, Any]]
) -> None:
    daemon.usage.params.set("notify_finds", False)
    space, routine = made(daemon, pages)
    host = Host(daemon, Lister)
    with LoopbackShell(daemon.relay):
        host.run_now(routine)
        pages.listings = [A]
        host.run_now(routine)
    assert told(events) == [] and counted(client, space) == (1, 1)


def test_what_is_listed_after_a_move_to_another_host_is_a_starting_point(
    daemon: Daemon, pages: Pages, events: list[dict[str, Any]]
) -> None:
    space, routine = made(daemon, pages)
    with Pages() as new, LoopbackShell(daemon.relay) as shell:
        host = Host(daemon, Priced)
        pages.listings = [A, B]
        host.run_now(routine)
        new.listings = [A, B]
        shell.pages[f"{pages.origin}/listings"] = {"final": f"{new.origin}/listings"}
        daemon.sites.add(space, new.origin, "", f"{new.origin}/listings", "x", for_schedule=True)
        assert host.run_now(routine)["outcome"] == "ran"  # the site was trusted already: it follows
        assert daemon.routines.get(routine)["url"] == f"{new.origin}/listings"
        assert told(events) == [] and since.new_finds(daemon) == {}
        new.listings = [A, B, C]
        host.run_now(routine)
    assert [n["n"] for n in told(events)] == [1]
