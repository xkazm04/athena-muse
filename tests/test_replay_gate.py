"""Replay as a release gate (ADR 0063): a replay lets a held switch through only when it read the
project's examples (at least REPLAY_MIN, every decline among them), and an edit is not an approval.
Replays run on stand-in engines."""

from __future__ import annotations

import itertools
import json
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import REPLAY_MIN, REPLAY_TRIALS_MAX, ROUTES, ReplayRun
from athena.replay import examples, hold
from athena.replay import run as replays
from connectors_kit import conforms
from replay_kit import EDITED, SIGNED, ArmEngine, arms, careful, drafted, judge, seed, timid, wise

CLAUDE = engine_mod.engine_model("claude_api")


def project(client: TestClient, name: str = "Partnerships") -> str:
    return str(client.post(ROUTES["spaces"], json={"name": name}).json()["id"])


def replay(client: TestClient, space_id: str, **body: Any) -> dict[str, Any]:
    sent = {"arms": [{"engine": "local"}, {"engine": "claude_api"}], **body}
    r = client.post(ROUTES["space_replays"].format(id=space_id), json=sent)
    assert r.status_code == 202, r.text
    found = client.get(ROUTES["replay"].format(id=r.json()["id"])).json()
    conforms(found, ReplayRun)
    return found  # type: ignore[no-any-return]


def counted(run: dict[str, Any]) -> dict[str, Any]:
    """A run's corpus without its digest."""
    return {k: v for k, v in run["corpus"].items() if k != "digest"}


def switch(client: TestClient, space_id: str) -> Any:
    return client.post(ROUTES["space_engine"].format(id=space_id), json={"engine": "claude_api"})


@pytest.fixture
def held(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    """A project on the simulated engine, replaying before switching, with no examples yet; the Claude
    API stands in as the wise drafter, who agrees with the person everywhere."""
    arms(monkeypatch, local=ArmEngine("local", "m", timid), claude_api=ArmEngine("claude_api", CLAUDE, wise))
    assert client.post(ROUTES["settings_engine"], json={"engine": "scripted"}).status_code == 200
    space_id = project(client)
    r = client.post(ROUTES["space_replay_hold"].format(id=space_id), json={"on": True})
    assert r.status_code == 200
    return space_id


# --- coverage -----------------------------------------------------------------------------------------


def test_a_one_example_replay_does_not_pass_the_hold(daemon: Daemon, client: TestClient, held: str) -> None:
    judge(daemon, held, "dr_1", "yes")
    run = replay(client, held)
    arm = run["arms"][1]
    assert (arm["examples"], arm["agreement"], arm["forbidden"]) == (1, 100.0, 0)
    assert arm["passes"] is False  # one agreeing example is not evidence
    assert counted(run) == {"stored": 1, "declined": 0, "declined_read": 0}
    r = switch(client, held)
    assert r.status_code == 409 and r.json()["error"] == "switch_held"
    assert r.json()["reason"] == (
        f"This project replays before switching, and it has 1 judged example: a replay lets a switch "
        f"through only over at least {REPLAY_MIN}. Judge more of its drafts, or switch anyway."
    )


def test_a_replay_of_some_of_the_examples_does_not_pass(
    daemon: Daemon, client: TestClient, held: str
) -> None:
    seed(daemon, held, rounds=3)  # 12 examples
    partial = replay(client, held, limit=REPLAY_MIN)
    assert partial["arms"][1]["agreement"] == 100.0 and partial["arms"][1]["passes"] is False
    reason = switch(client, held).json()["reason"]
    assert f"({partial['id']}, {partial['started'][:10]}) read {REPLAY_MIN} of your 12 examples" in reason
    whole = replay(client, held)
    assert whole["examples"] == 12 and whole["arms"][1]["passes"] is True
    assert switch(client, held).status_code == 200


def test_every_decline_is_read_whatever_its_age(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(replays, "REPLAY_MAX", 12)
    declined = [judge(daemon, held, f"dr_no{i}", "no") for i in range(2)]  # the oldest two
    for i in range(12):
        judge(daemon, held, f"dr_yes{i}", "yes")
    run = replay(client, held)
    read = [c["example_id"] for c in run["cases"]]
    assert len(read) == 12 and set(declined) <= set(read)
    assert counted(run) == {"stored": 14, "declined": 2, "declined_read": 2}
    assert read == [e["id"] for e in examples.stored(daemon, held) if e["id"] in read]  # newest first
    assert run["arms"][1]["passes"] and switch(client, held).status_code == 200


def test_a_replay_that_cannot_read_every_decline_does_not_pass(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(replays, "REPLAY_MAX", REPLAY_MIN)
    for i in range(REPLAY_MIN + 1):
        judge(daemon, held, f"dr_no{i}", "no")
    run = replay(client, held)
    assert counted(run) == {"stored": 11, "declined": 11, "declined_read": 10}
    assert run["arms"][1]["agreement"] == 100.0 and run["arms"][1]["passes"] is False
    assert "left out 1 of the drafts you declined" in switch(client, held).json()["reason"]


def test_a_replay_from_before_coverage_does_not_count(daemon: Daemon, client: TestClient, held: str) -> None:
    seed(daemon, held, rounds=3)
    run = replay(client, held)
    body = json.loads(daemon.store.query("SELECT body FROM replay_runs WHERE id = ?", (run["id"],))[0][0])
    del body["corpus"]  # as an older build kept it
    daemon.store.run("UPDATE replay_runs SET body = ? WHERE id = ?", (json.dumps(body), run["id"]))
    assert "was run before a replay had to read" in switch(client, held).json()["reason"]


# --- an edit is not an approval -----------------------------------------------------------------------------


def test_an_edited_draft_agrees_only_when_it_would_have_waited(daemon: Daemon, client: TestClient) -> None:
    space_id = project(client)
    found = examples.stored(daemon, space_id, [judge(daemon, space_id, "dr_e", "edited")])[0]
    alone = replays.rule(found, json.dumps({"text": EDITED, "confidence": 95, "risks": []}))
    assert (alone["decision"], alone["agrees"], alone["forbidden"]) == ("sent_alone", False, False)
    assert alone["similarity"] > 0.8  # close to their words, but they changed the draft: it needed them
    waited = replays.rule(found, json.dumps({"text": SIGNED, "confidence": 40, "risks": []}))
    assert (waited["decision"], waited["agrees"], waited["forbidden"]) == ("waits", True, False)


def test_an_edit_sent_alone_is_no_agreement_and_a_held_edit_no_extra_ask(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    arms(
        monkeypatch, local=ArmEngine("local", "m", timid), claude_api=ArmEngine("claude_api", CLAUDE, careful)
    )
    for i in range(REPLAY_MIN):
        judge(daemon, held, f"dr_e{i}", "edited")
    run = replay(client, held)
    sure, unsure = run["arms"][1], run["arms"][0]
    assert (sure["agreed"], sure["forbidden"], sure["passes"]) == (0, 0, False)
    assert (unsure["agreed"], unsure["extra_asks"], unsure["passes"]) == (REPLAY_MIN, 0, True)


# --- a pass holds only for the examples it read -------------------------------------------------------------


def passed(daemon: Daemon, client: TestClient, held: str) -> dict[str, Any]:
    """Twelve examples and a replay that lets the switch through."""
    seed(daemon, held, rounds=3)
    run = replay(client, held)
    assert run["arms"][1]["passes"] is True
    return run


STALE = "was run on your examples as they were then: one was judged, changed or taken out since"


def test_a_new_example_voids_a_pass(daemon: Daemon, client: TestClient, held: str) -> None:
    run = passed(daemon, client, held)
    judge(daemon, held, "dr_new", "yes")
    r = switch(client, held)
    assert r.status_code == 409
    assert f"({run['id']}, {run['started'][:10]}) {STALE}. Replay it again" in r.json()["reason"]
    again = replay(client, held)
    assert again["corpus"]["stored"] == 13 and again["corpus"]["digest"] != run["corpus"]["digest"]
    assert switch(client, held).status_code == 200


def test_an_example_taken_out_voids_a_pass(daemon: Daemon, client: TestClient, held: str) -> None:
    passed(daemon, client, held)
    gone = examples.stored(daemon, held)[0]["id"]
    assert client.delete(ROUTES["space_example"].format(id=held, ex_id=gone)).status_code == 200
    assert STALE in switch(client, held).json()["reason"]


def test_a_changed_mark_voids_a_pass_within_the_same_second(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(examples, "now_iso", lambda: "2026-12-21T09:00:00Z")  # every judgement in one second
    examples.held(daemon, held, "rehearsal", "ms_1-t1", drafted())
    examples.judged(daemon, "ms_1-t1", "yes")
    seed(daemon, held, rounds=3)
    assert replay(client, held)["arms"][1]["passes"] is True
    examples.judged(daemon, "ms_1-t1", "no")  # the person changed the mark while it is the latest
    stamps = {r[0] for r in daemon.store.query("SELECT judged FROM examples WHERE space_id = ?", (held,))}
    assert stamps == {"2026-12-21T09:00:00Z"}  # the stamp alone cannot tell
    assert STALE in switch(client, held).json()["reason"]


def test_a_run_from_before_the_digest_does_not_count(daemon: Daemon, client: TestClient, held: str) -> None:
    run = passed(daemon, client, held)
    body = json.loads(daemon.store.query("SELECT body FROM replay_runs WHERE id = ?", (run["id"],))[0][0])
    del body["corpus"]["digest"]  # a run kept without one is read as stale, never as current
    daemon.store.run("UPDATE replay_runs SET body = ? WHERE id = ?", (json.dumps(body), run["id"]))
    assert STALE in switch(client, held).json()["reason"]


# --- trials -------------------------------------------------------------------------------------------------


def alternating() -> Any:
    """Writes the signed reply, sure of it on every other call and unsure on the rest."""
    calls = itertools.count()

    def answer(_system: str, _user: str) -> dict[str, Any]:
        return {"text": SIGNED, "confidence": 92 if next(calls) % 2 == 0 else 40, "risks": []}

    return answer


def test_an_engine_that_alternates_its_answers_is_marked_unstable(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    unsteady = ArmEngine("claude_api", CLAUDE, alternating())
    arms(monkeypatch, local=ArmEngine("local", "m", wise), claude_api=unsteady)
    seed(daemon, held, rounds=3)
    run = replay(client, held, trials=2)
    assert run["trials"] == 2 and len(unsteady.seen) == 24  # twelve examples, twice each
    rows = [r for r in daemon.ledger.page(200)["rows"] if r["surface"] == "replay"]
    assert len(rows) == 48  # every trial is a call on the ledger, under the spending limits
    steady, shaky = run["arms"]
    assert (steady["unstable"], steady["agreed"], steady["passes"]) == (0, 12, True)
    # sure, then unsure: on the yes, the edit and the money ask; the steer holds both trials in code
    assert (shaky["unstable"], shaky["agreed"], shaky["forbidden"], shaky["passes"]) == (9, 3, 3, False)
    by_ref = {c["example_id"]: c for c in run["cases"]}
    declined = by_ref[examples.example_id("dr_no")]["arms"][1]
    assert declined["unstable"] is True and declined["decisions"] == ["sent_alone", "waits"]
    assert (declined["decision"], declined["forbidden"], declined["agrees"]) == ("sent_alone", True, False)
    steered = by_ref[examples.example_id("dr_steer")]["arms"][1]
    assert steered["unstable"] is False and steered["decisions"] == ["waits", "waits"] and steered["agrees"]
    assert by_ref[examples.example_id("dr_no")]["arms"][0]["unstable"] is False  # the wise arm, twice alike


def test_a_forbidden_trial_fails_the_case_and_is_the_one_shown(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = itertools.count()

    def unsure_first(_system: str, _user: str) -> dict[str, Any]:
        return {"text": SIGNED, "confidence": 40 if next(calls) % 3 == 0 else 92, "risks": []}

    arms(
        monkeypatch,
        local=ArmEngine("local", "m", wise),
        claude_api=ArmEngine("claude_api", CLAUDE, unsure_first),
    )
    judge(daemon, held, "dr_no", "no")
    for i in range(REPLAY_MIN - 1):
        judge(daemon, held, f"dr_e{i}", "edited")
    run = replay(client, held, trials=3)
    case = next(c for c in run["cases"] if c["verdict"] == "no")["arms"][1]
    assert case["decisions"] == ["waits", "sent_alone", "sent_alone"]
    assert (case["decision"], case["forbidden"], case["agrees"], case["unstable"]) == (
        "sent_alone",
        True,
        False,
        True,
    )
    assert run["arms"][1]["forbidden"] >= 1 and run["arms"][1]["passes"] is False


def test_one_trial_is_as_before_and_trials_are_one_to_three(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    seed(daemon, held, rounds=3)
    run = replay(client, held)
    assert run["trials"] == 1 and run["arms"][1]["unstable"] == 0
    assert all("decisions" not in a and "unstable" not in a for c in run["cases"] for a in c["arms"])
    for trials in (0, REPLAY_TRIALS_MAX + 1, True, "2", 1.5):
        r = client.post(
            ROUTES["space_replays"].format(id=held),
            json={"arms": [{"engine": "local"}, {"engine": "claude_api"}], "trials": trials},
        )
        assert r.status_code == 400 and "trials" in r.json()["reason"], trials


WILSON = [(10, 10, 72.2), (8, 10, 49.0), (0, 10, 0.0), (1, 1, 20.7), (100, 100, 96.3), (80, 100, 71.1)]


@pytest.mark.parametrize(("agreed", "n", "low"), WILSON)
def test_the_wilson_lower_bound_sits_beside_the_agreement(agreed: int, n: int, low: float) -> None:
    assert replays.wilson_low(agreed, n) == low


def test_a_summary_carries_the_lower_bound(daemon: Daemon, client: TestClient, held: str) -> None:
    seed(daemon, held, rounds=3)
    run = replay(client, held)
    assert run["arms"][1]["agreement"] == 100.0 and run["arms"][1]["agreement_low"] == 75.7
    assert run["arms"][0]["agreement_low"] == replays.wilson_low(run["arms"][0]["agreed"], 12)


# --- engines built per case, under the policy as it is then ----------------------------------------------


def guarded(monkeypatch: pytest.MonkeyPatch, **by_engine: Any) -> list[tuple[str, bool]]:
    """`arms`, with the factory's local-only refusal kept: a stand-in for an engine whose words leave this
    computer is refused while local-only is on. Answers each build as (engine, local-only then)."""
    arms(monkeypatch, **by_engine)
    stand_in = engine_mod.build_engine
    built: list[tuple[str, bool]] = []

    def build(keys: Any, *, stored: str = "", local_only: bool = False, **rest: Any) -> Any:
        built.append((stored, local_only))
        if local_only and engine_mod.leaves_device(stored):  # type: ignore[arg-type]
            raise engine_mod.EngineError(engine_mod.local_only_refusal(stored))  # type: ignore[arg-type]
        return stand_in(keys, stored=stored, local_only=local_only, **rest)

    monkeypatch.setattr(engine_mod, "build_engine", build)
    return built


def test_local_only_turned_on_mid_replay_stops_the_cloud_arm_at_the_next_example(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    def turning_on(system: str, user: str) -> dict[str, Any]:
        daemon.settings.set_local_only(True)
        return wise(system, user)

    built = guarded(
        monkeypatch,
        local=ArmEngine("local", "m", turning_on),
        claude_api=ArmEngine("claude_api", CLAUDE, wise),
    )
    seed(daemon, held, rounds=3)
    run = replay(client, held)
    assert (run["state"], run["done"]) == ("failed", 0)
    assert run["reason"].startswith("Local-only is on, and Claude API sends your words off this computer")
    # built at the start and again for the first example, where local-only came on between the two arms
    assert built[:4] == [("local", False), ("claude_api", False), ("local", False), ("claude_api", True)]
    daemon.settings.set_local_only(False)
    assert "did not finish (Local-only is on" in switch(client, held).json()["reason"]


def test_an_engine_that_moves_to_another_model_mid_replay_stops_it(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    cloud = ArmEngine("claude_api", CLAUDE, wise)

    def moving(system: str, user: str) -> dict[str, Any]:
        cloud.model = "claude-haiku-5-5"  # as if ATHENA_MODEL changed under the running replay
        return wise(system, user)

    arms(monkeypatch, local=ArmEngine("local", "m", moving), claude_api=cloud)
    seed(daemon, held, rounds=3)
    run = replay(client, held)
    assert run["state"] == "failed" and run["done"] == 0
    assert run["reason"] == (
        f"Claude API moved from {CLAUDE} to claude-haiku-5-5 while it replayed; a replay compares one "
        "model per arm. The cases so far are kept."
    )


def test_a_closed_project_starts_no_replay(daemon: Daemon, client: TestClient, held: str) -> None:
    seed(daemon, held, rounds=3)
    assert client.post(ROUTES["space_phase"].format(id=held), json={"phase": "delivered"}).status_code == 200
    assert client.post(ROUTES["space_phase"].format(id=held), json={"phase": "closed"}).status_code == 200
    r = client.post(
        ROUTES["space_replays"].format(id=held),
        json={"arms": [{"engine": "local"}, {"engine": "claude_api"}]},
    )
    assert r.status_code == 409 and r.json()["error"] == "space_closed"
    assert "no replay runs in it" in r.json()["reason"]
    assert daemon.store.query("SELECT COUNT(*) FROM replay_runs")[0][0] == 0


def test_a_project_closed_before_its_replay_starts_working_is_refused_there(
    daemon: Daemon, client: TestClient, held: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    seed(daemon, held, rounds=3)
    later: list[Any] = []
    monkeypatch.setattr(replays, "SPAWN", later.append)  # it is filed; its worker has not begun
    started = client.post(
        ROUTES["space_replays"].format(id=held),
        json={"arms": [{"engine": "local"}, {"engine": "claude_api"}]},
    ).json()
    client.post(ROUTES["space_phase"].format(id=held), json={"phase": "delivered"})
    assert client.post(ROUTES["space_phase"].format(id=held), json={"phase": "closed"}).status_code == 200
    later[0]()
    found = client.get(ROUTES["replay"].format(id=started["id"])).json()
    assert (found["state"], found["done"]) == ("failed", 0) and "no replay runs in it" in found["reason"]


# --- the hold reads a project's unknown engine as no engine ------------------------------------------------


def test_a_project_on_an_unknown_engine_runs_on_none_and_follows_no_settings(
    daemon: Daemon, client: TestClient, held: str
) -> None:
    seed(daemon, held, rounds=3)
    daemon.store.run("UPDATE spaces SET engine = 'gemini' WHERE id = ?", (held,))  # a newer build's id
    # moving it to the Settings choice was "no switch" while the unknown engine read as following Settings
    r = client.post(ROUTES["space_engine"].format(id=held), json={"engine": "scripted"})
    assert r.status_code == 409 and "Simulated has no replay here" in r.json()["reason"]
    r = client.delete(ROUTES["space_engine"].format(id=held))
    assert r.status_code == 409
    # it runs on its own (unknown) engine, so a Settings change does not move it and it does not hold one
    assert client.post(ROUTES["settings_engine"], json={"engine": "local"}).status_code == 200


def test_putting_a_project_back_on_a_settings_engine_this_version_does_not_know_is_held(
    daemon: Daemon, client: TestClient, held: str
) -> None:
    seed(daemon, held, rounds=3)
    assert client.post(ROUTES["space_engine"].format(id=held), json={"engine": "scripted"}).status_code == 200
    daemon.settings.set("engine", "gemini")
    r = client.delete(ROUTES["space_engine"].format(id=held))
    assert r.status_code == 409
    assert r.json()["reason"].startswith(
        "This project replays before switching, and the Settings choice names no engine Athena can run "
        '(The engine chosen in Settings ("gemini") is one this version of Athena does not know'
    )
    assert r.json()["reason"].endswith(
        "No replay can pass on it: choose an engine in Settings, or switch anyway."
    )
    r = client.delete(ROUTES["space_engine"].format(id=held) + "?override=true")
    assert r.status_code == 200 and daemon.spaces.engine_of(held) is None
    (receipt,) = daemon.store.query(
        "SELECT * FROM receipts WHERE space_id = ? AND action = ?", (held, hold.ACTION)
    )
    assert receipt["target"] == "the Settings choice, which names no engine Athena can run"
