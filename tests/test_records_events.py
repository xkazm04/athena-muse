"""Records tell the windows when they change (`records_changed`): once per put that appends a revision,
nothing for a put that appends nothing, and once per project at the end of a batch such as a routine's
run, with the kinds written and how many revisions."""

from __future__ import annotations

from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import AppEvent
from athena.routines.context import RunContext
from connectors_kit import conforms
from records_kit import creator, project, stat, track
from routines_kit import host, kind, watch_of


@pytest.fixture
def told(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    published: list[dict[str, Any]] = []
    monkeypatch.setattr(daemon.events, "publish", published.append)
    return published


def changed(told: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [e for e in told if e["type"] == "records_changed"]


def test_a_put_tells_once_and_an_unchanged_put_tells_nothing(
    daemon: Daemon, told: list[dict[str, Any]]
) -> None:
    space = project(daemon)
    daemon.records.put(space, "creator", creator(), "athena")
    daemon.records.put(space, "creator", creator(), "athena")  # the same body: nothing appended
    (event,) = changed(told)
    conforms(event, AppEvent)
    # ADR 0050: it carries the project's revision after the change (the project's first).
    assert event == {
        "type": "records_changed",
        "space_id": space,
        "kinds": ["creator"],
        "revisions": 1,
        "region": "records",
        "region_rev": 1,
    }


def test_a_verdict_is_a_revision_and_tells(daemon: Daemon, told: list[dict[str, Any]]) -> None:
    space = project(daemon)
    kept = daemon.records.put(space, "track", track(), "routine")
    daemon.records.verdict(kept["id"], {"verdict": "keep"})
    assert [e["kinds"] for e in changed(told)] == [["track"], ["track"]]


def test_a_batch_tells_once_per_project_with_every_kind_it_wrote(
    daemon: Daemon, told: list[dict[str, Any]]
) -> None:
    a, b = project(daemon), project(daemon)
    with daemon.records.batch():
        daemon.records.put(a, "creator", creator(), "routine")
        daemon.records.put(a, "track", track(), "routine")
        daemon.records.put(a, "stat", stat(10), "routine")
        with daemon.records.batch():  # a batch inside joins the outer one
            daemon.records.put(b, "creator", creator(), "routine")
        daemon.records.put(a, "creator", creator(), "routine")  # unchanged: not counted
        assert changed(told) == []
    region: dict[str, Any] = {"region": "records", "region_rev": 1}  # each project's first revision
    assert changed(told) == [
        {"type": "records_changed", "space_id": a, "kinds": ["creator", "stat", "track"], "revisions": 3}
        | region,
        {"type": "records_changed", "space_id": b, "kinds": ["creator"], "revisions": 1} | region,
    ]


def test_a_batch_that_raises_still_tells_what_it_appended(daemon: Daemon, told: list[dict[str, Any]]) -> None:
    space = project(daemon)
    with pytest.raises(RuntimeError), daemon.records.batch():
        daemon.records.put(space, "creator", creator(), "routine")
        raise RuntimeError("the page moved")
    assert [e["revisions"] for e in changed(told)] == [1]
    with daemon.records.batch():
        pass
    assert len(changed(told)) == 1  # an empty batch tells nothing


def test_a_routines_run_tells_once_however_many_it_kept(
    daemon: Daemon, told: list[dict[str, Any]], monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon)

    def keeps_three(ctx: RunContext) -> None:
        for n in range(3):
            ctx.put("stat", stat(100 + n, metric=f"views_{n}"))

    kind(monkeypatch, keeps_three)
    run = host(daemon).run_now(watch_of(daemon, space))
    assert run["outcome"] == "ran" and run["kept"] == 3
    assert changed(told) == [
        {
            "type": "records_changed",
            "space_id": space,
            "kinds": ["stat"],
            "revisions": 3,
            "region": "records",
            "region_rev": 1,  # one telling, one revision of the project (ADR 0050)
        }
    ]
