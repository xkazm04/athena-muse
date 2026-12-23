"""No routine runs that the person did not sign for: the channel's numbers are read only in a project
that is a channel (`routines/store.py`, ADR NEXT-ac), a default made for any other is retired unless the
person gave it a page or it ran to an end, and a signed build-up brings no default routine at all."""

from __future__ import annotations

from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import golden
from athena.contracts import RecordKind
from athena.routines.store import new_run
from routines_kit import project
from test_buildup_routes import started

#: What a build-up that reads numbers keeps.
BUILT: list[RecordKind] = ["request", "commitment", "stat"]


def _defaults(daemon: Daemon, space: str) -> list[str]:
    return sorted(r["kind"] for r in daemon.routines.ensure_defaults(space))


def test_only_a_channel_reads_the_channels_numbers(daemon: Daemon) -> None:
    assert _defaults(daemon, project(daemon, BUILT)) == []
    assert _defaults(daemon, project(daemon, ["stat", "creator"])) == ["stats"]
    assert _defaults(daemon, project(daemon, ["stat", "track"])) == ["stats"]


def test_no_signed_build_up_gets_a_routine_its_signature_did_not_name(
    client: TestClient, daemon: Daemon
) -> None:
    brought: dict[str, list[str]] = {}
    numbers = 0
    for path in golden.paths():
        b = started(client, path["request"])
        rev = client.post(f"/buildups/{b['id']}/decide-rest").json()["rev"]
        out = client.post(f"/buildups/{b['id']}/sign", json={"rev": rev})
        assert out.status_code == 200, out.text
        space = out.json()["space"]["id"]
        numbers += "stat" in daemon.records.kinds(space)
        if made := _defaults(daemon, space):
            brought[path["id"]] = made
    assert numbers >= 18  # the paths this was found on still keep readings
    assert brought == {}


def _made_before(daemon: Daemon, space: str) -> str:
    """The stats routine as the daemon used to make it for any project that keeps readings."""
    daemon.records.set_kinds(space, {"kinds": ["creator", *BUILT]})
    (routine,) = daemon.routines.ensure_defaults(space)
    daemon.records.set_kinds(space, {"kinds": BUILT})
    return routine["id"]


def test_one_made_without_a_page_that_never_ran_to_an_end_is_retired(daemon: Daemon) -> None:
    bare, skipped = project(daemon, BUILT), project(daemon, BUILT)
    _made_before(daemon, bare)
    run = new_run(_made_before(daemon, skipped))
    run.update(outcome="skipped", reason="nothing_to_do")
    daemon.routines.write_run(run)
    assert daemon.routines.ensure_defaults(bare) == []
    (kept,) = daemon.routines.ensure_defaults(skipped)  # its runs stay, so it does, paused
    assert kept["state"] == "paused" and kept["last_run"]["id"] == run["id"]


def test_one_with_a_page_or_a_finished_run_stays_as_it_is(daemon: Daemon) -> None:
    paged, ran = project(daemon, BUILT), project(daemon, BUILT)
    daemon.routines.change(_made_before(daemon, paged), {"url": "https://studio.example/analytics"})
    run = new_run(_made_before(daemon, ran))
    run["outcome"] = "failed"
    daemon.routines.write_run(run)
    for space in (paged, ran):
        (routine,) = daemon.routines.ensure_defaults(space)
        assert routine["kind"] == "stats" and routine["state"] == "on"
