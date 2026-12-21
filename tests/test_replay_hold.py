"""A hold on switching (ADR 0055): a project that replays before switching keeps its engine until the new
one has passed a replay there (finished, no forbidden send, agreement at the project's bar, recent
enough); the person can switch anyway, and that is recorded. Replays run on stand-in engines."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import REPLAY_BAR_DEFAULT, REPLAY_FRESH_DAYS, ROUTES, ReplayHold
from athena.replay import hold
from connectors_kit import conforms
from replay_kit import ArmEngine, arms, careful, seed, timid, wise

CLAUDE = engine_mod.engine_model("claude_api")


def project(client: TestClient, name: str = "Partnerships") -> str:
    return str(client.post(ROUTES["spaces"], json={"name": name}).json()["id"])


def set_hold(client: TestClient, space_id: str, body: dict[str, Any], status: int = 200) -> dict[str, Any]:
    r = client.post(ROUTES["space_replay_hold"].format(id=space_id), json=body)
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def switch(client: TestClient, space_id: str, body: dict[str, Any]) -> Any:
    return client.post(ROUTES["space_engine"].format(id=space_id), json=body)


def replay(client: TestClient, space_id: str, second: str = "claude_api") -> dict[str, Any]:
    r = client.post(
        ROUTES["space_replays"].format(id=space_id), json={"arms": [{"engine": "local"}, {"engine": second}]}
    )
    assert r.status_code == 202, r.text
    return client.get(ROUTES["replay"].format(id=r.json()["id"])).json()  # type: ignore[no-any-return]


def receipts(daemon: Daemon, space_id: str) -> list[Any]:
    return daemon.store.query(
        "SELECT * FROM receipts WHERE space_id = ? AND action = ?", (space_id, hold.ACTION)
    )


@pytest.fixture
def held(daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """A project on the simulated engine (the Settings choice) with its twelve examples (the seeds three
    times over), replaying before switching; the Claude API stands in as a careful drafter until a test
    swaps it."""
    arms(
        monkeypatch, local=ArmEngine("local", "m", timid), claude_api=ArmEngine("claude_api", CLAUDE, careful)
    )
    assert client.post(ROUTES["settings_engine"], json={"engine": "scripted"}).status_code == 200
    space_id = project(client)
    seed(daemon, space_id, rounds=3)
    set_hold(client, space_id, {"on": True})
    return space_id


def stand_in(monkeypatch: pytest.MonkeyPatch, drafter: Any) -> None:
    arms(
        monkeypatch, local=ArmEngine("local", "m", timid), claude_api=ArmEngine("claude_api", CLAUDE, drafter)
    )


# --- the setting ----------------------------------------------------------------------------------------


def test_the_hold_is_off_until_a_project_asks_for_it(daemon: Daemon, client: TestClient) -> None:
    space_id = project(client)
    url = ROUTES["space_replay_hold"].format(id=space_id)
    found = client.get(url).json()
    conforms(found, ReplayHold)
    assert found == {"on": False, "bar": REPLAY_BAR_DEFAULT, "fresh_days": REPLAY_FRESH_DAYS}
    assert set_hold(client, space_id, {"on": True, "bar": 90}) == {"on": True, "bar": 90, "fresh_days": 30}
    assert set_hold(client, space_id, {"on": False})["bar"] == 90  # the bar stays as it was set
    for body in (
        {},
        {"on": "yes"},
        {"on": True, "bar": 49},
        {"on": True, "bar": 101},
        {"on": True, "bar": True},
    ):
        set_hold(client, space_id, body, status=400)
    assert client.get(ROUTES["space_replay_hold"].format(id="spc_nothere")).status_code == 404
    # a project kept before the hold existed reads off, at the default bar
    daemon.store.run("UPDATE spaces SET replay_hold = NULL, replay_bar = NULL WHERE id = ?", (space_id,))
    assert client.get(url).json() == {"on": False, "bar": REPLAY_BAR_DEFAULT, "fresh_days": 30}


def test_without_the_hold_a_switch_is_as_it_was(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test")
    space_id = project(client)
    assert switch(client, space_id, {"engine": "claude_api"}).status_code == 200
    assert client.delete(ROUTES["space_engine"].format(id=space_id)).status_code == 200


# --- a project's own engine -------------------------------------------------------------------------------


def test_a_switch_waits_for_a_passing_replay_of_that_engine(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    r = switch(client, held, {"engine": "claude_api"})
    assert r.status_code == 409 and r.json()["error"] == "switch_held"
    assert r.json()["reason"] == (
        f"This project replays before switching, and Claude API ({CLAUDE}) has no replay here in the last "
        "30 days. Replay it on this project's examples first, or switch anyway."
    )
    assert daemon.spaces.engine_of(held) is None  # nothing moved

    stand_in(monkeypatch, wise)
    passed = replay(client, held)
    assert passed["arms"][1]["passes"] and not passed["arms"][0]["passes"]
    assert switch(client, held, {"engine": "claude_api"}).status_code == 200
    assert daemon.spaces.engine_of(held) == ("claude_api", "")
    assert receipts(daemon, held) == []  # a switch that passed is not an override
    # the arm that did not pass holds its own engine and model
    r = switch(client, held, {"engine": "local", "model": "m"})
    assert (
        r.status_code == 409
        and "agreed with you on 75.0% of your examples, under this project's 80%" in (r.json()["reason"])
    )


def test_a_forbidden_send_holds_the_switch_and_names_the_replay(
    client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    failed = replay(client, held)  # the careful stand-in sends alone where the person declined
    assert failed["arms"][1]["forbidden"] == 3
    reason = switch(client, held, {"engine": "claude_api"}).json()["reason"]
    assert reason.startswith(
        f"This project replays before switching, and Claude API ({CLAUDE}) has not passed"
    )
    assert f"({failed['id']}, {failed['started'][:10]}) would have sent 3 message(s) alone" in reason


def test_the_project_bar_is_read_as_it_is_now(
    client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    stand_in(monkeypatch, timid)
    run = replay(client, held)
    assert (run["bar"], run["arms"][1]["agreement"]) == (80, 75.0)  # a replay rules at the project's bar
    assert switch(client, held, {"engine": "claude_api"}).status_code == 409
    set_hold(client, held, {"on": True, "bar": 50})
    assert switch(client, held, {"engine": "claude_api"}).status_code == 200
    set_hold(client, held, {"on": True, "bar": 90})
    assert replay(client, held)["bar"] == 90


def test_a_newer_failing_replay_outranks_an_older_pass(
    client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    stand_in(monkeypatch, wise)
    replay(client, held)
    stand_in(monkeypatch, careful)
    replay(client, held)
    assert switch(client, held, {"engine": "claude_api"}).status_code == 409


def test_an_old_or_unfinished_replay_does_not_count(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    stand_in(monkeypatch, wise)
    passed = replay(client, held)
    daemon.store.run("UPDATE replay_runs SET started = '2000-01-01T00:00:00Z' WHERE id = ?", (passed["id"],))
    assert (
        "has no replay here in the last 30 days"
        in switch(client, held, {"engine": "claude_api"}).json()["reason"]
    )

    arms(
        monkeypatch,
        local=ArmEngine("local", "m", timid),
        claude_api=ArmEngine("claude_api", CLAUDE, wise, fail_after=1),
    )
    cut = replay(client, held)
    assert cut["state"] == "failed"
    reason = switch(client, held, {"engine": "claude_api"}).json()["reason"]
    assert "did not finish (The stand-in engine stopped answering" in reason


def test_moving_to_the_engine_it_runs_on_is_no_switch(daemon: Daemon, client: TestClient, held: str) -> None:
    assert switch(client, held, {"engine": "scripted"}).status_code == 200  # the Settings choice it ran on
    assert daemon.spaces.engine_of(held) == ("scripted", "")
    assert client.delete(ROUTES["space_engine"].format(id=held)).status_code == 200
    # a model the arm did not replay is another switch
    set_hold(client, held, {"on": False})
    assert switch(client, held, {"engine": "claude_api"}).status_code == 200
    set_hold(client, held, {"on": True})
    assert switch(client, held, {"engine": "claude_api", "model": CLAUDE}).status_code == 200
    assert switch(client, held, {"engine": "claude_api", "model": "claude-haiku-5-5"}).status_code == 409


def test_switching_anyway_is_the_persons_call_and_is_recorded(
    daemon: Daemon, client: TestClient, held: str
) -> None:
    assert switch(client, held, {"engine": "claude_api", "override": "yes"}).status_code == 400
    r = switch(client, held, {"engine": "claude_api", "override": True})
    assert r.status_code == 200 and daemon.spaces.engine_of(held) == ("claude_api", "")
    (receipt,) = receipts(daemon, held)
    assert (receipt["actor"], receipt["outcome"], receipt["target"]) == (
        "person",
        "ok",
        f"Claude API ({CLAUDE})",
    )
    assert receipt["reason"].startswith("This project replays before switching")


def test_going_back_to_the_settings_choice_is_held_too(daemon: Daemon, client: TestClient, held: str) -> None:
    set_hold(client, held, {"on": False})
    assert switch(client, held, {"engine": "claude_api"}).status_code == 200
    set_hold(client, held, {"on": True})
    r = client.delete(ROUTES["space_engine"].format(id=held))
    assert r.status_code == 409 and "and Simulated has no replay here" in r.json()["reason"]
    assert daemon.spaces.engine_of(held) == ("claude_api", "")
    assert client.delete(ROUTES["space_engine"].format(id=held) + "?override=true").status_code == 200
    assert daemon.spaces.engine_of(held) is None
    assert [r["target"] for r in receipts(daemon, held)] == ["Simulated"]


# --- the Settings choice ----------------------------------------------------------------------------------


def test_a_settings_change_is_held_by_each_project_that_follows_it(
    daemon: Daemon, client: TestClient, held: str
) -> None:
    own = project(client, "Studio")  # runs on its own engine: Settings does not move it
    assert switch(client, own, {"engine": "local"}).status_code == 200
    set_hold(client, own, {"on": True})
    loose = project(client, "Sketches")  # follows Settings without a hold
    assert loose

    r = client.post(ROUTES["settings_engine"], json={"engine": "claude_api"})
    assert r.status_code == 409 and r.json()["error"] == "switch_held"
    assert r.json()["reason"].startswith(
        "Partnerships: This project replays before switching, and Claude API"
    )
    assert "Studio" not in r.json()["reason"] and "Sketches" not in r.json()["reason"]
    assert client.get(ROUTES["settings"]).json()["choice"] == "scripted"
    assert client.post(ROUTES["settings_engine"], json={"engine": "scripted"}).status_code == 200  # no move

    r = client.post(ROUTES["settings_engine"], json={"engine": "claude_api", "override": True})
    assert r.status_code == 200 and r.json()["choice"] == "claude_api"
    assert len(receipts(daemon, held)) == 1 and receipts(daemon, own) == []


def test_many_held_projects_are_named_then_counted(daemon: Daemon, client: TestClient, held: str) -> None:
    for i in range(4):
        set_hold(client, project(client, f"Project {i}"), {"on": True})
    reason = client.post(ROUTES["settings_engine"], json={"engine": "claude_api"}).json()["reason"]
    assert reason.count("This project replays before switching") == 3 and reason.endswith(
        "And 2 more project(s) hold it."
    )
