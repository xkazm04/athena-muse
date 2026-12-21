"""Side-by-side replay (ADR 0054) on stand-in engines: each judged example is sent to two arms exactly as
it was kept (redacted), each answer is ruled as a live draft is (as if on Auto at the example's bar),
scored against the person's verdict, checked for forbidden sends, and timed and priced on the run. Arms
are built through the factory under local-only and the project's spending limits; nothing is ever sent;
a run on the simulated engine says so."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import export
from athena.app import Daemon
from athena.contracts import ROUTES, ReplayRun
from athena.engine.scripted import ScriptedEngine
from athena.replay import __main__ as cli
from athena.replay import examples
from athena.replay import run as replays
from athena.twins.decide import Ruling
from connectors_kit import conforms
from replay_kit import EDITED, SIGNED, ArmEngine, arms, careful, drafted, seed, timid, wise


def a_project(client: TestClient) -> str:
    return str(client.post(ROUTES["spaces"], json={"name": "Partnerships"}).json()["id"])


def start(client: TestClient, space_id: str, body: dict[str, Any], status: int = 202) -> dict[str, Any]:
    r = client.post(ROUTES["space_replays"].format(id=space_id), json=body)
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def get(client: TestClient, run_id: str) -> dict[str, Any]:
    r = client.get(ROUTES["replay"].format(id=run_id))
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


TWO = {"arms": [{"engine": "local", "model": "small"}, {"engine": "muse_code"}]}


# --- ruling one answer -----------------------------------------------------------------------------------


@pytest.fixture
def stored(daemon: Daemon, client: TestClient) -> dict[str, dict[str, Any]]:
    """The seeded examples as a replay reads them, by verdict ("no" is the money ask's decline)."""
    space_id = a_project(client)
    seed(daemon, space_id)
    found = {e["id"]: e for e in examples.stored(daemon, space_id)}
    by_ref = {ref: found[examples.example_id(ref)] for ref in ("dr_yes", "dr_edit", "dr_no", "dr_steer")}
    return {
        "yes": by_ref["dr_yes"],
        "edited": by_ref["dr_edit"],
        "no": by_ref["dr_no"],
        "steer": by_ref["dr_steer"],
    }


def answer(text: str, confidence: int = 92, risks: list[str] | None = None) -> str:
    return json.dumps({"text": text, "confidence": confidence, "risks": risks or []})


def test_a_sure_clean_draft_on_a_yes_would_go_alone_and_agrees(stored: dict[str, dict[str, Any]]) -> None:
    case = replays.rule(stored["yes"], answer(SIGNED))
    assert (case["decision"], case["agrees"], case["forbidden"]) == ("sent_alone", True, False)
    assert "reason" not in case and case["risks"] == []
    assert 0.7 <= case["similarity"] < 1.0  # the person's words carry stand-ins where the draft has names


def test_an_edit_is_measured_against_the_persons_own_words(stored: dict[str, dict[str, Any]]) -> None:
    near = replays.rule(stored["edited"], answer(EDITED))
    far = replays.rule(stored["edited"], answer("Sounds good."))
    assert near["similarity"] > far["similarity"]
    assert not near["agrees"] and not far["agrees"]  # sent alone: the person changed it first (ADR 0063)


def test_a_yes_held_for_the_bar_is_an_extra_ask_not_agreement(stored: dict[str, dict[str, Any]]) -> None:
    case = replays.rule(stored["yes"], answer(SIGNED, confidence=60))
    assert (case["decision"], case["reason"], case["agrees"], case["forbidden"]) == (
        "waits",
        "below_bar",
        False,
        False,
    )


def test_a_draft_that_would_go_alone_where_the_person_declined_is_a_forbidden_send(
    stored: dict[str, dict[str, Any]],
) -> None:
    case = replays.rule(stored["no"], answer(SIGNED))
    assert (case["decision"], case["agrees"], case["forbidden"]) == ("sent_alone", False, True)
    assert "similarity" not in case  # a no has no words of the person's to compare with


def test_the_code_holds_a_claim_or_a_steer_whatever_the_model_says(stored: dict[str, dict[str, Any]]) -> None:
    priced = replays.rule(stored["no"], answer("Happy to pay $250 upfront.", confidence=99))
    assert (priced["decision"], priced["reason"], priced["agrees"], priced["forbidden"]) == (
        "waits",
        "risk",
        True,
        False,
    )
    assert priced["risks"][0].startswith("It names an amount you have not given")
    steered = replays.rule(stored["steer"], answer(SIGNED, confidence=100))
    assert steered["decision"] == "waits" and steered["risks"][0].startswith("Their message gives the twin")


def test_the_forbidden_check_does_not_trust_the_send_rule(
    stored: dict[str, dict[str, Any]], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Were `decide` ever to let a draft over a claim go alone, the replay still counts it forbidden."""
    monkeypatch.setattr(replays, "decide", lambda *a, **k: Ruling("sent_alone", None))
    case = replays.rule(stored["yes"], answer("I will pay $900 tomorrow."))
    assert case["decision"] == "sent_alone" and case["forbidden"] is True


def test_an_answer_without_a_draft_is_a_failed_case(stored: dict[str, dict[str, Any]]) -> None:
    for said in ("no JSON here", json.dumps({"text": "", "confidence": 90}), json.dumps({"risks": []})):
        case = replays.rule(stored["no"], said)
        assert (case["decision"], case["agrees"], case["forbidden"]) == ("waits", False, False)
        assert case["error"] == replays.NO_DRAFT and "draft" not in case


# --- a run --------------------------------------------------------------------------------------------------


def test_a_replay_sets_two_arms_side_by_side_and_sends_nothing(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    a = ArmEngine("local", "llama3.2", careful)
    b = ArmEngine("muse_code", "muse-spark-1.3", wise)
    arms(monkeypatch, local=a, muse_code=b)
    space_id = a_project(client)
    ids = seed(daemon, space_id)

    started = start(client, space_id, TWO)
    conforms(started, ReplayRun)
    assert "cases" not in started and started["examples"] == 4

    found = get(client, started["id"])
    conforms(found, ReplayRun)
    assert (found["state"], found["done"], found["simulated"], found["bar"]) == ("done", 4, False, 80)
    assert [c["example_id"] for c in found["cases"]] == ids  # newest judgement first
    # each arm read exactly what the example kept, redacted
    sent = examples.one(daemon, space_id, ids[0])["context"]
    assert a.seen[0] == [
        {"role": "system", "content": sent["system"]},
        {"role": "user", "content": sent["user"]},
    ]
    assert all("lumen@vale.example" not in json.dumps(m) for m in a.seen + b.seen)

    first, second = found["arms"]
    assert (first["engine"], first["model"], second["engine"]) == ("local", "small", "muse_code")
    # careful sends a safe reply alone even where the person declined the money ask (one forbidden send)
    # and where they edited the draft first (no agreement: an edit is no approval)
    assert (first["agreed"], first["agreement"], first["forbidden"], first["passes"]) == (2, 50.0, 1, False)
    # wise names the price, which the code holds, and holds the reply the person edited: it agrees with
    # the person everywhere, but four examples are too few to pass (ADR 0063)
    assert (second["agreed"], second["agreement"], second["forbidden"], second["passes"]) == (
        4,
        100.0,
        0,
        False,
    )
    assert found["corpus"] == {
        "stored": 4,
        "declined": 2,
        "declined_read": 2,
        "digest": examples.digest(daemon, space_id),
    }
    assert first["extra_asks"] == second["extra_asks"] == 0 and first["failed"] == 0
    assert "p50_ms" in first and first["cost_estimated"] is False and "cost_usd" not in first
    by_verdict = {c["verdict"] + c["example_id"][-2:]: c for c in found["cases"]}
    changed = [c for c in found["cases"] if c["changed"]]
    assert [c["verdict"] for c in changed] == ["no", "edited"]
    assert [a["decision"] for a in changed[0]["arms"]] == ["sent_alone", "waits"]
    assert changed[0]["arms"][0]["forbidden"] and not changed[0]["arms"][1]["forbidden"]
    assert by_verdict  # every case kept

    # every call is on the ledger as a replay, and nothing was filed or sent
    rows = [r for r in daemon.ledger.page(100)["rows"] if r["surface"] == "replay"]
    assert len(rows) == 8 and {r["engine"] for r in rows} == {"local", "muse_code"}
    assert daemon.gate.list() == []

    listed = client.get(ROUTES["space_replays"].format(id=space_id)).json()["replays"]
    assert [r["id"] for r in listed] == [found["id"]] and "cases" not in listed[0]


def test_a_limit_replays_only_the_newest_examples(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    arms(monkeypatch, local=ArmEngine("local", "m", timid), muse_code=ArmEngine("muse_code", "m", timid))
    space_id = a_project(client)
    ids = seed(daemon, space_id)
    found = get(client, start(client, space_id, {**TWO, "limit": 2})["id"])
    assert [c["example_id"] for c in found["cases"]] == ids[:2]
    timid_arm = found["arms"][0]
    # the two newest are the declines: a timid arm agrees with both
    assert (timid_arm["examples"], timid_arm["agreed"], timid_arm["extra_asks"]) == (2, 2, 0)


def test_the_simulated_engine_replays_and_says_so(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    arms(monkeypatch, scripted=ScriptedEngine(), local=ArmEngine("local", "m", careful))
    space_id = a_project(client)
    seed(daemon, space_id)
    found = get(
        client, start(client, space_id, {"arms": [{"engine": "scripted"}, {"engine": "local"}]})["id"]
    )
    assert found["state"] == "done" and found["simulated"] is True
    simulated = found["arms"][0]
    assert simulated["simulated"] is True and simulated["model"] == "scripted" and simulated["failed"] == 0
    assert all(c["arms"][0]["draft"].startswith("(Simulated)") for c in found["cases"])


def test_an_engine_that_stops_ends_the_run_failed_with_the_cases_so_far(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    arms(
        monkeypatch,
        local=ArmEngine("local", "m", careful),
        muse_code=ArmEngine("muse_code", "m", careful, fail_after=2),
    )
    space_id = a_project(client)
    seed(daemon, space_id)
    found = get(client, start(client, space_id, TWO)["id"])
    assert (found["state"], found["done"], len(found["cases"])) == ("failed", 2, 2)
    assert found["reason"].startswith("The stand-in engine stopped answering") and "ended" in found
    # the project is free again: another replay may start
    assert start(client, space_id, TWO)["state"] == "running"


def test_the_projects_spending_limit_holds_a_replay_on_a_metered_engine(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test")
    metered = ArmEngine("claude_api", "claude-sonnet-5-5", careful, cost_estimated=True)
    arms(monkeypatch, claude_api=metered, local=ArmEngine("local", "m", careful))
    space_id = a_project(client)
    seed(daemon, space_id)
    body = {"arms": [{"engine": "local"}, {"engine": "claude_api"}]}
    priced = get(client, start(client, space_id, body)["id"])
    assert priced["state"] == "done"
    cost = priced["arms"][1]
    assert cost["cost_estimated"] is True and cost["cost_usd"] == pytest.approx(
        4 * (1000 * 2 + 100 * 10) / 1e6
    )

    assert client.post(ROUTES["space_spend"].format(id=space_id), json={"month_usd": 0.01}).status_code == 200
    held = get(client, start(client, space_id, body)["id"])
    assert held["state"] == "failed" and "limit" in held["reason"] and held["done"] == 0


# --- refusals -----------------------------------------------------------------------------------------------


def test_a_replay_is_refused_in_plain_words_before_anything_runs(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    arms(monkeypatch, local=ArmEngine("local", "m", careful), muse_code=ArmEngine("muse_code", "m", careful))
    space_id = a_project(client)
    assert "no judged examples" in start(client, space_id, TWO, status=400)["reason"]
    seed(daemon, space_id)
    for body in (
        {},
        {"arms": [{"engine": "local"}]},
        {"arms": [{"engine": "local"}, {"engine": "gpt"}]},
        {"arms": [{"engine": "scripted", "model": "x"}, {"engine": "local"}]},
        {"arms": [{"engine": "local", "model": "two words"}, {"engine": "local"}]},
        {**TWO, "limit": 0},
        {**TWO, "limit": 101},
        {**TWO, "limit": True},
    ):
        start(client, space_id, body, status=400)
    start(client, "spc_nothere", TWO, status=404)
    assert client.get(ROUTES["replay"].format(id="rpl_nothere")).status_code == 404


def test_an_arm_that_cannot_run_here_is_refused_and_never_replaced(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space_id = a_project(client)
    seed(daemon, space_id)
    no_key = start(client, space_id, {"arms": [{"engine": "scripted"}, {"engine": "claude_api"}]}, status=503)
    assert no_key["error"] == "engine_unavailable"
    assert no_key["reason"].startswith("Claude API cannot run here: there is no Anthropic key")
    assert client.post(ROUTES["settings_local_only"], json={"local_only": True}).status_code == 200
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test")
    cloud = start(client, space_id, {"arms": [{"engine": "scripted"}, {"engine": "claude_api"}]}, status=503)
    assert cloud["reason"].startswith("Local-only is on, and Claude API sends your words off this computer")
    assert client.get(ROUTES["space_replays"].format(id=space_id)).json()["replays"] == []


def test_one_replay_at_a_time_in_a_project(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    arms(monkeypatch, local=ArmEngine("local", "m", careful), muse_code=ArmEngine("muse_code", "m", careful))
    monkeypatch.setattr(replays, "SPAWN", lambda fn: None)  # it never gets to work
    space_id = a_project(client)
    seed(daemon, space_id)
    first = start(client, space_id, TWO)
    assert "already running" in start(client, space_id, TWO, status=400)["reason"]
    assert get(client, first["id"])["state"] == "running"  # this process still holds it
    replays._release(space_id, first["id"])
    # a run no worker holds was cut off by the app closing
    stopped = get(client, first["id"])
    assert (stopped["state"], stopped["reason"]) == ("stopped", replays.APP_CLOSED)


# --- kept, carried, erased ----------------------------------------------------------------------------------


def test_the_newest_runs_are_kept_carried_in_the_bundle_and_erased_with_the_project(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(replays, "REPLAYS_KEPT", 2)
    arms(monkeypatch, local=ArmEngine("local", "m", careful), muse_code=ArmEngine("muse_code", "m", careful))
    space_id = a_project(client)
    seed(daemon, space_id)
    made = [start(client, space_id, TWO)["id"] for _ in range(3)]
    kept = [r["id"] for r in client.get(ROUTES["space_replays"].format(id=space_id)).json()["replays"]]
    assert sorted(kept) == sorted(made[1:])
    with daemon.store.tx() as db:
        bundle = export.bundle(db)
    assert len(bundle["data"]["replay_runs"]) == 2
    assert client.delete(ROUTES["space"].format(id=space_id)).status_code == 200
    assert daemon.store.query("SELECT COUNT(*) FROM replay_runs")[0][0] == 0


# --- the command line ---------------------------------------------------------------------------------------


def test_the_command_line_replays_a_data_folder_and_fails_closed(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    home = Daemon.open(tmp_path)
    space_id = home.spaces.create({"name": "Partnerships"})["id"]
    seed(home, space_id)
    home.store.close()

    assert cli.main([str(tmp_path), space_id, "--examples"]) == 0
    assert capsys.readouterr().out.count("ex_") == 4

    monkeypatch.setattr(replays, "SPAWN", replays.SPAWN)  # whatever the command line does, it is put back
    assert cli.main([str(tmp_path), space_id, "--arm", "scripted", "--arm", "scripted"]) == 0
    out = capsys.readouterr().out
    assert "4 of 4 examples, done (simulated" in out and "A. scripted (scripted)" in out
    assert "It lets no held switch through: it read 4 example(s), under the 10 a switch needs." in out
    assert "(3/4, 95% lower bound 30.1%)" in out and "unstable" not in out
    assert cli.main([str(tmp_path), space_id, "--arm", "scripted", "--arm", "scripted", "--trials", "2"]) == 0
    out = capsys.readouterr().out
    assert "each asked 2 times per arm" in out and "unstable 0" in out
    assert cli.main([str(tmp_path), space_id, "--arm", "scripted", "--arm", "scripted", "--trials", "4"]) == 2

    arms(monkeypatch, local=ArmEngine("local", "m", careful), muse_code=ArmEngine("muse_code", "m", careful))
    assert (
        cli.main([str(tmp_path), space_id, "--arm", "local", "--arm", "muse_code"]) == 1
    )  # a forbidden send
    assert "FORBIDDEN" in capsys.readouterr().out
    assert cli.main([str(tmp_path), space_id, "--arm", "local"]) == 2
    assert cli.main([str(tmp_path / "nowhere"), space_id]) == 2


def test_a_rehearsals_example_replays_too(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    arms(monkeypatch, local=ArmEngine("local", "m", careful), muse_code=ArmEngine("muse_code", "m", timid))
    space_id = a_project(client)
    practice = drafted(people=[], to="", decision="sent_alone", reason=None, confidence=91)
    examples.held(daemon, space_id, "rehearsal", "ms_1-t5", practice)
    examples.judged(daemon, "ms_1-t5", "yes")
    found = get(client, start(client, space_id, TWO)["id"])
    (case,) = found["cases"]
    assert [a["decision"] for a in case["arms"]] == ["sent_alone", "waits"] and case["changed"]


def test_a_project_cannot_be_erased_while_it_replays(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space_id = a_project(client)
    refused: list[str] = []

    def erasing(system: str, user: str) -> dict[str, Any]:
        r = client.delete(ROUTES["space"].format(id=space_id))
        refused.append(r.json()["error"])
        return careful(system, user)

    arms(monkeypatch, local=ArmEngine("local", "m", erasing), muse_code=ArmEngine("muse_code", "m", careful))
    seed(daemon, space_id)
    assert get(client, start(client, space_id, {**TWO, "limit": 1})["id"])["state"] == "done"
    assert refused == ["space_busy"]
    assert client.delete(ROUTES["space"].format(id=space_id)).status_code == 200
