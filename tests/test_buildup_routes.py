"""A build-up over the routes (ADR 0080, ADR 0091), on plans written for the case.

The scripted engine answers a build-up's reading with whatever plan the test puts in its place, so each
test reads a plan that shows one rule: the daemon's locks and gates, a question that changes nothing,
the budget as a ceiling, questions that depend on earlier answers and are pruned when those change,
what a connected account reads, a corrected profile, a project grown, an engine that stops, and the
signature on the revision the person saw.
"""

from __future__ import annotations

import copy
import json
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import routes_turn
from athena.app import Daemon
from athena.buildup import blueprint as bp
from athena.buildup import plan as plans
from athena.buildup import rules, scripted, session
from athena.buildup.reading import KEEP_KEY
from athena.contracts import BUDGET_MAX, BuildUp, Profile
from athena.engine import EngineError
from athena.engine.scripted import ScriptedEngine
from athena.report import compose
from shape_kit import conforms

PROFILE: Profile = {
    "stakes": 1,
    "reversibility": 1,
    "unknowns": 1,
    "parties": 1,
    "sensitivity": 0,
    "recurrence": "one_off",
    "horizon": "weeks",
    "expertise": "practitioner",
    "evidence": ["documents", "text"],
}


def draft(**over: Any) -> dict[str, Any]:
    """A plan as a model writes it: a deposit back from a landlord, with a question that depends on an
    earlier answer, an option the daemon must lock, and an output it must gate."""
    out: dict[str, Any] = {
        "title": "Get the deposit back",
        "request": "My landlord kept my deposit. Help me get it back.",
        "domain": "Housing",
        "profile": copy.deepcopy(PROFILE),
        "intake": "calibrate",
        "archetype": "pipeline",
        "questions": [
            {
                "id": "goal",
                "module": "outcome",
                "kind": "choice",
                "ask": "What do you want at the end?",
                "short": "Goal",
                "why": "It decides what I hand you.",
                "suggest": ["letter"],
                "because": "A letter usually settles it.",
                "options": [
                    {"value": "letter", "label": "A letter that asks for it back", "adds": ["letter"]},
                    {"value": "claim", "label": "A claim for the tribunal", "adds": ["claim"]},
                ],
            },
            {
                "id": "read",
                "module": "evidence",
                "kind": "multi",
                "ask": "Where can I read about it?",
                "why": "Everything is read-only.",
                "suggest": ["you", "lease"],
                "because": "The lease says what the deposit covers.",
                "options": [
                    {"value": "you", "label": "What you tell me", "required": True},
                    {"value": "lease", "label": "The lease", "adds": ["lease"]},
                    {"value": "mail", "label": "Mail with the landlord", "adds": ["mail"]},
                ],
            },
            {
                "id": "tribunal",
                "module": "method",
                "kind": "choice",
                "ask": "Which tribunal hears it?",
                "why": "It decides the form.",
                "suggest": ["small"],
                "because": "Most deposits are small claims.",
                "when": [{"question": "goal", "op": "is", "value": "claim"}],
                "options": [
                    {"value": "small", "label": "Small claims", "adds": ["form"]},
                    {"value": "rent", "label": "The rent tribunal", "adds": ["rentform"]},
                ],
            },
            {
                "id": "send",
                "module": "autonomy",
                "kind": "choice",
                "ask": "Once the letter is ready, what do I do?",
                "why": "It decides what waits for you.",
                "suggest": ["hold"],
                "because": "You sign what goes out.",
                "options": [
                    {"value": "hold", "label": "Hold it for you to read"},
                    {"value": "auto", "label": "Send it to the landlord automatically", "adds": ["sent"]},
                    {"value": "remind", "label": "Hold it, and remind you in a week", "adds": ["remind"]},
                ],
            },
        ],
        "parts": [
            {"id": "said", "role": "source", "label": "What you tell me", "kind": "you"},
            {"id": "lease", "role": "source", "label": "Lease", "kind": "file"},
            {"id": "mail", "role": "source", "label": "Mail with the landlord", "kind": "mail"},
            {"id": "facts", "role": "tile", "label": "What happened", "glyph": "list"},
            {"id": "letter", "role": "output", "label": "Letter to the landlord"},
            {"id": "claim", "role": "output", "label": "Claim, ready to submit"},
            {"id": "form", "role": "tile", "label": "Small claims form", "glyph": "doc"},
            {"id": "rentform", "role": "tile", "label": "Rent tribunal form", "glyph": "doc"},
            {"id": "sent", "role": "output", "label": "Letter sent"},
            {"id": "remind", "role": "output", "label": "A reminder in a week"},
        ],
        "gates": ["Anything that goes to the landlord"],
        "locks": [],
        "develop": {"path": "close", "why": "A deposit comes back once."},
        "done": ["The deposit is back, or the claim is filed"],
        "reading": "I read this as a deposit to recover.",
    }
    out.update(over)
    return out


@pytest.fixture
def written(monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[[dict[str, Any]], None]]:
    """The scripted engine writes the given plan for any sentence; for a grown project it keeps every
    question but the goal."""
    shown: dict[str, Any] = {"plan": draft()}

    def plan(system: str, sentence: str) -> dict[str, Any]:
        out = copy.deepcopy(shown["plan"])
        if "This build-up grows a project" in system:
            out[KEEP_KEY] = [q["id"] for q in out["questions"] if q["id"] != "goal"]
        return out

    monkeypatch.setattr(scripted, "plan", plan)
    yield lambda p: shown.update(plan=p)


def events(response: httpx.Response) -> list[dict[str, Any]]:
    assert response.status_code == 200, response.text
    return [json.loads(line) for line in response.text.splitlines() if line]


def started(client: TestClient, sentence: str = "My landlord kept my deposit.", **more: Any) -> BuildUp:
    made = client.post("/buildups", json={"sentence": sentence, **more})
    assert made.status_code == 201, made.text
    out: BuildUp = events(client.post(f"/buildups/{made.json()['id']}/say"))[-2]["buildup"]
    return out


def put(client: TestClient, b: BuildUp, question: str, *values: str) -> httpx.Response:
    return client.put(f"/buildups/{b['id']}/answers/{question}", json={"values": list(values)})


# --- the door --------------------------------------------------------------------------------------------


def test_the_daemon_locks_what_section_8_forbids_and_gates_what_goes_out() -> None:
    got = plans.read(draft())
    assert got.plan is not None, got.problems
    send = bp.question_of(got.plan, "send")
    assert send is not None
    assert send["options"][1]["locked"] == rules.RULE_SEND and "locked" not in send["options"][0]
    assert rules.RULE_SEND in got.plan["locks"]
    gates = {p["id"]: p.get("gate", False) for p in got.plan["parts"] if p["role"] == "output"}
    assert gates == {"letter": False, "claim": True, "sent": True, "remind": False}
    # the daemon's budget, intake and archetype, whatever the model wrote
    assert got.plan["budget"] == rules.budget(PROFILE)
    assert got.plan["intake"] == "calibrate" and got.plan["archetype"] == "pipeline"
    place = plans.read(draft(intake="place", archetype="map")).plan
    assert place is not None and (place["intake"], place["archetype"]) == ("calibrate", "pipeline")


@pytest.mark.parametrize(
    ("label", "rule", "profile"),
    [
        ("Merge it when the checks pass", rules.RULE_MERGE, {}),
        ("Pay the invoice automatically", rules.RULE_MONEY, {}),
        ("Rank the candidates by score", rules.RULE_RANK, {}),
        ("Tell me what treatment she needs", rules.RULE_DIAGNOSE, {"evidence": ["text"]}),
        ("Upload the pupils' marks to the cloud", rules.RULE_MINORS, {}),
    ],
)
def test_each_section_8_rule_locks_its_option(label: str, rule: str, profile: dict[str, Any]) -> None:
    plan = draft()
    plan["profile"].update(profile)
    plan["questions"][3]["options"][1]["label"] = label
    got = plans.read(plan).plan
    assert got is not None
    assert got["questions"][-1]["options"][1]["locked"] == rule


def test_a_plan_that_suggests_a_locked_option_goes_back_for_repair() -> None:
    plan = draft()
    plan["questions"][3]["suggest"] = ["auto"]
    got = plans.read(plan)
    assert got.plan is None and "suggests a locked option" in got.problems[0]


def test_a_question_that_changes_nothing_is_not_asked() -> None:
    plan = draft()
    plan["questions"].append(
        {
            "id": "tone",
            "module": "audience",
            "kind": "choice",
            "ask": "Friendly or firm?",
            "why": "Colour.",
            "suggest": ["firm"],
            "because": "It is your money.",
            "options": [{"value": "firm", "label": "Firm"}, {"value": "kind", "label": "Friendly"}],
        }
    )
    got = plans.read(plan)
    assert got.plan is not None and got.dropped == ["tone"]
    assert "tone" not in [q["id"] for q in got.plan["questions"]]


def test_beyond_the_budget_athena_decides_and_says_so() -> None:
    low = dict(PROFILE, stakes=0, reversibility=0, unknowns=0, parties=0, evidence=["text"])
    got = plans.read(draft(profile=low))
    assert got.plan is not None and got.plan["budget"]["ceiling"] == 2
    # the tribunal is asked only after a claim; it counts all the same, so no answer asks past the budget
    assert list(got.decided) == ["tribunal", "send"]
    assert "Within the budget of 2 questions" in got.decided["send"]


def test_a_mail_source_a_connected_account_reads_is_read_not_asked() -> None:
    got = plans.read(draft(), connected=["gmail"])
    assert got.plan is not None
    read = bp.question_of(got.plan, "read")
    assert read is not None
    mail = read["options"][2]
    assert mail.get("required") is True and "mail" in read["suggest"]
    assert got.decided == {}  # the lease is still asked about


def test_a_malformed_plan_names_its_problem() -> None:
    plan = draft()
    plan["questions"][2]["when"] = [{"question": "send", "op": "is", "value": "auto"}]  # a later question
    assert "its when must name an earlier question" in plans.read(plan).problems[0]
    assert plans.read({"parts": []}).problems == ["parts must be a list of 1 to 40 parts"]
    assert plans.read(draft(profile=dict(PROFILE, stakes=9))).plan is None


def test_the_titles_key_words_are_kept_only_as_they_stand_in_it() -> None:
    # the stage's head accents them (lumen-parity.md, the head's key word); they never add a word
    kept = plans.read(draft(title="Can we get the deposit back?", title_key="  the   deposit "))
    assert kept.plan is not None and kept.plan["title_key"] == "the deposit"
    for odd in ("the bond", "", "Can we get the deposit back?", ["the deposit"]):
        got = plans.read(draft(title="Can we get the deposit back?", title_key=odd))
        assert got.plan is not None and "title_key" not in got.plan, odd


def test_the_budget_is_capped() -> None:
    high = dict(PROFILE, stakes=3, reversibility=2, unknowns=2, parties=3, sensitivity=2)
    assert rules.budget(high)["ceiling"] == BUDGET_MAX
    assert rules.budget(high)["raw"] > BUDGET_MAX


# --- the routes ------------------------------------------------------------------------------------------


def test_a_sentence_is_kept_and_nothing_runs_until_she_reads_it(client: TestClient) -> None:
    assert client.post("/buildups", json={"sentence": " "}).status_code == 400
    assert client.post("/buildups", json={"sentence": "x" * 601}).status_code == 400
    made = client.post("/buildups", json={"sentence": "Help me  plan a garden."}).json()
    assert made["state"] == "reading" and made["sentence"] == "Help me plan a garden."
    assert client.get("/buildups").json()["buildups"][0]["id"] == made["id"]
    assert client.get("/buildups/bld_none").status_code == 404


def test_answers_prune_what_no_longer_applies_and_say_what_changed(client: TestClient, written: Any) -> None:
    b = started(client)
    conforms(b, BuildUp)
    assert b["current"] == "goal" and b["state"] == "asking"
    assert b["previews"]["goal"]["claim"]["added"] == ["claim"]
    assert "tribunal" not in b["previews"]  # it does not apply yet
    b = put(client, b, "goal", "claim").json()
    assert b["last"] == {"question": "goal", "added": ["claim"], "dropped": [], "changed": [], "pruned": []}
    b = put(client, b, "read", "lease").json()
    assert next(a for a in b["answers"] if a["question"] == "read")["values"] == ["lease", "you"]
    assert b["current"] == "tribunal"
    b = put(client, b, "tribunal", "rent").json()
    assert "rentform" in [p["id"] for p in b["blueprint"]["parts"]]
    b = put(client, b, "goal", "letter").json()  # the tribunal no longer applies: its answer goes
    assert b["last"]["pruned"] == ["tribunal"] and "rentform" in b["last"]["dropped"]
    assert "tribunal" not in [a["question"] for a in b["answers"]]
    assert put(client, b, "tribunal", "small").status_code == 400
    assert put(client, b, "goal", "nope").status_code == 400
    assert put(client, b, "ghost", "x").status_code == 404


def test_a_locked_option_is_refused_with_its_rule(client: TestClient, written: Any) -> None:
    b = started(client)
    refused = put(client, b, "send", "auto")
    assert refused.status_code == 400 and refused.json()["reason"] == rules.RULE_SEND


def test_decide_assume_and_own_words_carry_their_source(client: TestClient, written: Any) -> None:
    b = started(client)
    b = client.post(f"/buildups/{b['id']}/answers/goal/decide").json()
    assert b["answers"][0] == {**b["answers"][0], "values": ["letter"], "source": "athena"}
    b = client.post(f"/buildups/{b['id']}/answers/read/assume").json()
    assert b["answers"][1]["source"] == "assumed"
    said = events(
        client.post(f"/buildups/{b['id']}/say", json={"question": "send", "text": "hold it please"})
    )
    b = said[-2]["buildup"]
    assert b["answers"][2] == {
        **b["answers"][2],
        "values": ["hold"],
        "source": "note",
        "note": "hold it please",
    }
    assert b["state"] == "ready"
    assert [a["question"] for a in b["signature"]["assumptions"]] == ["read"]
    assert b["picture"]["understanding"] == round(12 + 88 * (0.85 + 0.55 + 1) / 3)


def test_decide_the_rest_answers_every_open_question_as_hers(client: TestClient, written: Any) -> None:
    b = started(client)
    b = put(client, b, "goal", "claim").json()
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    assert [(a["question"], a["source"]) for a in b["answers"]] == [
        ("goal", "you"),
        ("read", "athena"),
        ("tribunal", "athena"),
        ("send", "athena"),
    ]
    assert b["state"] == "ready" and b["signature"]["gates"] == ["Claim, ready to submit"]


def test_her_reading_twice_is_refused_but_a_corrected_profile_reads_again(
    client: TestClient, written: Any
) -> None:
    b = started(client)
    b = put(client, b, "goal", "claim").json()
    assert client.post(f"/buildups/{b['id']}/say").status_code == 400
    corrected = dict(PROFILE, stakes=3, sensitivity=2)
    again = events(client.post(f"/buildups/{b['id']}/say", json={"profile": corrected}))[-2]["buildup"]
    assert again["plan"]["profile"] == corrected
    assert again["plan"]["budget"] == rules.budget(corrected)
    assert again["answers"][0]["values"] == ["claim"]  # what still fits stays
    bad = client.post(f"/buildups/{b['id']}/say", json={"profile": {"stakes": 1}})
    assert bad.status_code == 400


def test_an_engine_that_cannot_run_stops_the_reading_and_builds_nothing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, written: Any
) -> None:
    made = client.post("/buildups", json={"sentence": "My landlord kept my deposit."}).json()
    routes_turn.TRANSPORT = httpx.MockTransport(lambda _: httpx.Response(401))
    monkeypatch.setenv("META_API_KEY", "sk-live-abc")
    try:
        out = events(client.post(f"/buildups/{made['id']}/say"))
    finally:
        routes_turn.TRANSPORT = None
    assert out[0]["simulated"] is False
    assert out[-1]["type"] == "error" and out[-1]["error"] == "engine_unavailable"
    kept = client.get(f"/buildups/{made['id']}").json()
    assert kept["state"] == "reading" and kept["stopped"] and "plan" not in kept
    monkeypatch.delenv("META_API_KEY")
    again = events(client.post(f"/buildups/{made['id']}/say"))  # after a stop she reads again
    assert again[-2]["buildup"]["state"] == "asking" and "stopped" not in again[-2]["buildup"]


def test_an_engine_that_will_not_start_is_refused_before_the_stream(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = client.post("/buildups", json={"sentence": "My landlord kept my deposit."}).json()

    def refuse(*_: Any, **__: Any) -> Any:
        raise EngineError("There is no key")

    monkeypatch.setattr("athena.engine.for_daemon", refuse)
    refused = client.post(f"/buildups/{made['id']}/say")
    assert refused.status_code == 503 and refused.json()["error"] == "engine_unavailable"
    assert session.store(daemon).get(made["id"])["stopped"] == "There is no key"


def test_signing_builds_the_project_on_the_revision_seen(
    client: TestClient, daemon: Daemon, written: Any
) -> None:
    published: list[dict[str, Any]] = []
    daemon.events.listen(published.append)
    b = started(client)
    assert client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).status_code == 400  # asking
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    assert client.post(f"/buildups/{b['id']}/sign", json={"rev": "1"}).status_code == 400
    stale = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"] - 1})
    assert stale.status_code == 409 and daemon.spaces.list() == []
    out = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()
    space = out["space"]
    assert space["name"] == "Get the deposit back"
    assert daemon.spaces.get(space["id"])["brief"].startswith(
        "My landlord kept my deposit. Help me get it back."
    )
    assert daemon.records.kinds(space["id"]) == ["request", "commitment", "file"]
    assert {e["type"] for e in published} >= {"space_changed", "active_space"}
    states = {p["id"]: p["state"] for p in out["workspace"]["blueprint"]["parts"]}
    assert states["letter"] == "live" and states["said"] == "live"
    assert out["workspace"]["grants"] == out["buildup"]["signature"]["grants"]
    assert out["workspace"]["domain"] == "Housing" and "title_key" not in out["workspace"]
    assert client.get(f"/spaces/{space['id']}/workspace").json() == out["workspace"]
    assert out["space"]["built_up"] is True  # the window asks for a workspace only of these
    assert [s.get("built_up") for s in daemon.spaces.list()] == [True]
    assert client.delete(f"/buildups/{b['id']}").status_code == 400  # it made the project
    assert put(client, out["buildup"], "goal", "claim").status_code == 400


def test_a_project_not_built_up_has_no_workspace_spec(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "By hand"})
    assert "built_up" not in space and "built_up" not in daemon.spaces.get(space["id"])
    assert client.get(f"/spaces/{space['id']}/workspace").status_code == 404
    assert client.get("/spaces/sp_none/workspace").status_code == 404


def test_growing_a_project_asks_only_what_changed(client: TestClient, daemon: Daemon, written: Any) -> None:
    b = started(client)
    b = put(client, b, "goal", "letter").json()
    b = put(client, b, "read", "mail").json()
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    space_id = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()["space"]["id"]

    grown = started(client, "Now they won't answer my letter.", grows=space_id)
    assert grown["grows"] == space_id and grown["current"] == "goal"
    carried = {a["question"]: (a["values"], a["source"]) for a in grown["answers"]}
    assert carried == {"read": (["mail", "you"], "memory"), "send": (["hold"], "memory")}
    assert "carry over from the last round" not in grown.get("stopped", "")
    grown = put(client, grown, "goal", "claim").json()
    grown = client.post(f"/buildups/{grown['id']}/decide-rest").json()
    out = client.post(f"/buildups/{grown['id']}/sign", json={"rev": grown["rev"]}).json()
    assert out["space"]["id"] == space_id and len(daemon.spaces.list()) == 1
    assert out["workspace"]["buildup_id"] == grown["id"]
    assert client.post("/buildups", json={"sentence": "x", "grows": "sp_none"}).status_code == 404


def test_abandoning_drops_an_unsigned_build_up(client: TestClient, written: Any) -> None:
    b = started(client)
    assert client.delete(f"/buildups/{b['id']}").json() == {"id": b["id"], "abandoned": True}
    assert client.get(f"/buildups/{b['id']}").status_code == 404
    assert client.get("/buildups").json() == {"buildups": []}


def test_a_payload_must_be_one_the_answer_takes(client: TestClient, written: Any) -> None:
    b = started(client)
    url = f"/buildups/{b['id']}/answers/goal"
    assert client.put(url, json={"values": ["letter"], "payload": {"point": 2}}).status_code == 400
    assert client.put(url, json={"values": ["letter"], "payload": {"rm": 1}}).status_code == 400
    assert client.put(url, json={"values": "letter"}).status_code == 400
    ok = client.put(url, json={"values": ["letter"], "payload": {"point": 0.5}, "note": "soon"})
    assert ok.status_code == 200 and ok.json()["answers"][0]["note"] == "soon"


class Live(ScriptedEngine):
    """The scripted engine, as a real one would be told: not simulated."""

    simulated = False


def test_a_real_engines_signature_composes_the_first_report(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch, written: Any
) -> None:
    monkeypatch.setattr("athena.engine.for_daemon", lambda *_, **__: Live())
    spawned: list[Callable[[], None]] = []
    monkeypatch.setattr(compose, "SPAWN", spawned.append)
    b = started(client)
    assert b["simulated"] is False
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    space = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()["space"]["id"]
    assert spawned == []  # no records yet: nothing to arrange
    record = {"asked_by": "me", "what": "the deposit", "received_at": "2026-12-23", "status": "open"}
    assert (
        client.post(f"/spaces/{space}/records", json={"kind": "request", "body": record}).status_code == 200
    )
    assert len(spawned) == 1


def test_a_simulated_signature_keeps_the_default_report(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, written: Any
) -> None:
    spawned: list[Callable[[], None]] = []
    monkeypatch.setattr(compose, "SPAWN", spawned.append)
    b = started(client)
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    space_id = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()["space"]["id"]
    assert spawned == []
    assert client.get(f"/spaces/{space_id}/report").json()["default"] is True


def test_the_answer_about_afterwards_decides_how_the_project_lives_on(
    client: TestClient, daemon: Daemon, written: Callable[[dict[str, Any]], None]
) -> None:
    after = {
        "id": "after",
        "module": "after",
        "kind": "choice",
        "ask": "Once it is done, what happens?",
        "why": "It decides what I keep.",
        "suggest": ["close"],
        "because": "A deposit comes back once.",
        "options": [
            {"value": "close", "label": "Close it", "adds": ["form"]},
            {"value": "grow", "label": "Keep watching the landlord", "adds": ["remind"]},
        ],
    }
    plan = draft()
    plan["questions"].append(after)
    written(plan)
    b = started(client)
    assert b["plan"]["develop"]["path"] == "close"  # the profile's reading, until the person says
    b = put(client, b, "after", "grow").json()
    assert b["plan"]["develop"] == {
        "path": "grow",
        "why": "Your answer about afterwards: Keep watching the landlord.",
    }
    b = put(client, b, "after", "close").json()
    assert b["plan"]["develop"]["why"] == "A deposit comes back once."
    put(client, b, "after", "grow")
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    signed = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()
    assert signed["workspace"]["develop"]["path"] == "grow"
    space = signed["space"]["id"]
    assert client.post(f"/spaces/{space}/phase", json={"phase": "delivered"}).status_code == 200
    assert client.get(f"/spaces/{space}/develop").json()["suggest"] == "grow"


def test_the_list_is_the_unsigned_ones_and_a_discarded_growth_leaves_the_project(
    client: TestClient, daemon: Daemon, written: Any
) -> None:
    b = started(client)
    sid = client.post(
        f"/buildups/{b['id']}/sign",
        json={"rev": client.post(f"/buildups/{b['id']}/decide-rest").json()["rev"]},
    ).json()["space"]["id"]
    growth = started(client, "Also get the cleaning fee back.", grows=sid)
    assert [x["id"] for x in client.get("/buildups").json()["buildups"]] == [growth["id"]]
    assert client.delete(f"/buildups/{growth['id']}").status_code == 200
    assert client.get("/buildups").json() == {"buildups": []}
    assert client.get(f"/spaces/{sid}/workspace").json()["buildup_id"] == b["id"]
    assert daemon.spaces.get(sid)["built_up"] is True
