"""LIFECYCLE.md, 2 and 5: a schedule may name a site its project does not trust. The routine is there and
reads nothing until the person signs the `site_trust` card that trusts the site for that project."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from starlette.testclient import TestClient

from athena import clock, wake
from athena.app import Daemon
from athena.operations import checkers
from athena.routines.host import Host
from athena.standing import schedules
from browser_kit import ORIGIN
from standing_kit import Lister, LoopbackShell, Pages, kept_project, schedule
from taint_kit import signing, waiting

__all__ = ["signing"]


def add(client: TestClient, space: str, origin: str = ORIGIN, **extra: Any) -> Any:
    return client.post(f"/spaces/{space}/schedules", json=schedule(origin, **extra)).json()["routine"]


def test_it_is_there_reads_nothing_and_waits_on_one_card(client: TestClient, daemon: Daemon) -> None:
    space = kept_project(daemon)
    routine = add(client, space)
    [card] = waiting(daemon)
    assert (routine["trust"], routine["trust_card"], routine["state"]) == ("waiting", card["id"], "on")
    assert "next_at" not in routine
    host = ORIGIN.partition("//")[2]
    assert (card["action"], card["space_id"]) == ("site_trust", space)
    assert card["args"] == {"origin": ORIGIN, "url": f"{ORIGIN}/listings", "schedule": "New listings"}
    assert card["label"] == (
        f'Let Athena open and read {host} in this project, so the schedule "New listings" can run? '
        "Clicking, filling in and sending there still wait for your signature."
    )
    assert not daemon.sites.trusted(space, ORIGIN)
    assert client.get("/standing").json()["active"] == 0  # nothing to keep her on for yet
    with LoopbackShell(daemon.relay) as shell:
        assert Host(daemon, Lister).tick() == []  # not admitted: no run is written
        asked = Host(daemon, Lister).run_now(routine["id"])
    assert shell.calls == []
    assert (asked["outcome"], asked["note"]) == (
        "skipped",
        "This project does not trust that site, so nothing was read.",
    )
    # a second schedule on the same site waits on the same card
    assert add(client, space, name="Second")["trust_card"] == card["id"]
    assert len(waiting(daemon)) == 1


def test_signing_trusts_the_site_and_the_schedule_runs(signing: Daemon, client: TestClient) -> None:
    with Pages() as pages:
        pages.listings = [("/flat/1", "Two rooms", "by the park")]
        space = kept_project(signing)
        routine = add(client, space, pages.origin)
        [card] = waiting(signing)
        check: Any = checkers(signing)["site_trust"]
        assert check(card, None) is None
        heard: list[Any] = []
        signing.events.listen(heard.append)
        signed = signing.gate.resolve(card["id"], "approve")
        host = pages.origin.partition("//")[2]
        assert signed["outcome"] == f"{host} is trusted in this project; its schedules run from now."
        assert check(card, None).outcome == "ok"
        [site] = signing.sites.list(space)
        assert (site["origin"], site["blocks"]) == (pages.origin, ["New listings"])
        told = [e["routine"] for e in heard if e["type"] == "routine"]
        assert told and "trust" not in told[-1] and told[-1]["next_at"]
        assert client.get("/standing").json()["active"] == 1
        with LoopbackShell(signing.relay):
            [run] = [r for r in Host(signing, Lister).tick() if r["routine_id"] == routine["id"]]
        assert (run["outcome"], run["kept"]) == ("ran", 1)


def test_declined_it_stays_reads_nothing_and_adding_again_asks_again(
    client: TestClient, daemon: Daemon
) -> None:
    space = kept_project(daemon)
    routine = add(client, space)
    heard: list[Any] = []
    daemon.events.listen(heard.append)
    daemon.gate.resolve(waiting(daemon)[0]["id"], "decline")
    after = daemon.routines.get(routine["id"])
    assert after["trust"] == "missing" and "trust_card" not in after and "next_at" not in after
    assert [e["routine"]["trust"] for e in heard if e["type"] == "routine"] == ["missing"]
    assert not daemon.sites.trusted(space, ORIGIN) and not daemon.routines.due(routine["id"])
    again = add(client, space, name="Again")
    assert again["trust"] == "waiting" and len(waiting(daemon)) == 1


def test_the_card_goes_with_the_last_schedule_that_wanted_the_site(
    client: TestClient, daemon: Daemon
) -> None:
    space = kept_project(daemon)
    first, second = add(client, space), add(client, space, name="Second")
    [card] = waiting(daemon)
    client.delete(f"/routines/{first['id']}")
    assert [c["id"] for c in waiting(daemon)] == [card["id"]]
    client.delete(f"/routines/{second['id']}")
    assert waiting(daemon) == []
    gone = daemon.gate.get(card["id"])
    assert (gone["state"], gone["outcome"]) == (
        "superseded",
        "No schedule reads this site any more, so nothing was changed.",
    )
    assert not daemon.sites.trusted(space, ORIGIN)


def test_a_card_signed_after_its_schedule_went_another_way_trusts_nothing(
    signing: Daemon, client: TestClient
) -> None:
    space = kept_project(signing)
    routine = add(client, space)
    signing.routines.remove(routine["id"])
    signed = signing.gate.resolve(waiting(signing)[0]["id"], "approve")
    assert signed["state"] == "superseded" and signing.sites.list(space) == []


def test_trust_a_schedule_was_given_goes_with_the_last_one_that_needed_it(
    signing: Daemon, client: TestClient
) -> None:
    space = kept_project(signing)
    first = add(client, space)
    signing.gate.resolve(waiting(signing)[0]["id"], "approve")
    second = add(client, space, name="Second")  # trusted by now: no second card
    assert signing.sites.trusted(space, ORIGIN) and waiting(signing) == []
    client.delete(f"/routines/{first['id']}")
    assert signing.sites.trusted(space, ORIGIN)  # another schedule still reads it
    client.delete(f"/routines/{second['id']}")
    assert not signing.sites.trusted(space, ORIGIN) and signing.sites.list(space) == []
    # asked for again, it waits on a signature again
    assert add(client, space, name="Third")["trust"] == "waiting"


def test_a_site_onboarding_trusted_stays_when_its_schedules_are_removed(
    signing: Daemon, client: TestClient
) -> None:
    space = kept_project(signing)
    signing.sites.add(space, ORIGIN, "Fixture", f"{ORIGIN}/account", "A page she uses")
    client.delete(f"/routines/{add(client, space)['id']}")
    assert signing.sites.trusted(space, ORIGIN)
    # trusted for a schedule first, then added by onboarding too: it is onboarding's now
    other = kept_project(signing, "Another")
    routine = add(client, other)
    signing.gate.resolve(waiting(signing)[0]["id"], "approve")
    signing.sites.add(other, ORIGIN, "Fixture", f"{ORIGIN}/account", "A page she uses")
    client.delete(f"/routines/{routine['id']}")
    assert signing.sites.trusted(other, ORIGIN)


def test_a_project_that_trusts_all_it_may_is_refused_in_words(client: TestClient, daemon: Daemon) -> None:
    space = kept_project(daemon)
    for n in range(24):
        daemon.sites.add(space, f"https://site{n}.example", "", f"https://site{n}.example/", "")
    refused = client.post(f"/spaces/{space}/schedules", json=schedule(ORIGIN))
    assert refused.status_code == 400 and "already trusts 24 sites" in refused.json()["reason"]
    assert schedules.of_space(daemon, space) == [] and waiting(daemon) == []


def test_one_waiting_missed_nothing_while_she_slept(client: TestClient, daemon: Daemon) -> None:
    space = kept_project(daemon)
    add(client, space)
    later = clock.now() + timedelta(days=2)
    assert wake.record(daemon, later, later + timedelta(days=1), "slept")["missed"] == 0
