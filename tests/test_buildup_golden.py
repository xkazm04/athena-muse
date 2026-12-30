"""The 50 golden paths through the daemon's build-up (ADR 0091), on the scripted engine.

The daemon keeps its own copy of the paths (src/athena/buildup/golden.json, written from the concept by
scripts/golden_buildup.mjs). Each golden sentence read by the scripted engine passes the door as its
golden plan, unchanged: the daemon's budget, intake, archetype, develop path, locks and gates agree with
the framework's own. With the model's locks and gates taken away, the daemon's rules put back what
they can and never more. The blueprint is the golden engine's for every single answer. And every path
runs over the routes from the sentence to the signature and the workspace, in the person's four ways of
answering, with each locked option refused with its rule.
"""

from __future__ import annotations

import copy
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any, cast

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import blueprint as bp
from athena.buildup import golden, measure, reading, rules, scripted
from athena.buildup import plan as plans
from athena.buildup.reading import PLAN_HEADING
from athena.contracts import Answer, BuildUp, BuildUpPlan, BuildUpSigned, WorkspaceSpec
from athena.settings import ACTIVE_SPACE_KEY
from contract_kit import golden as concept
from contract_kit import plans as concept_plans
from shape_kit import conforms

ROOT = Path(__file__).resolve().parents[1]
AT = "2026-12-21T09:00:00Z"
PATHS = golden.paths()


def _events(response: Any) -> list[dict[str, Any]]:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("application/x-ndjson")
    return [json.loads(line) for line in response.text.splitlines() if line]


def _answers(given: dict[str, Any]) -> list[Answer]:
    return [
        {"question": q, "values": v if isinstance(v, list) else [v], "source": "you", "at": AT}
        for q, v in given.items()
    ]


def test_the_daemons_copy_of_the_golden_paths_is_the_concepts() -> None:
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not installed; the repo's gates need it (scripts/check.mjs)")
    run = [node, str(ROOT / "scripts/golden_buildup.mjs"), "--check"]
    done = subprocess.run(run, capture_output=True, text=True, encoding="utf-8", timeout=60, cwd=ROOT)
    assert done.returncode == 0, done.stdout + done.stderr
    assert [p["id"] for p in PATHS] == [p["id"] for p in concept()["paths"]]


def _drawn(plan: BuildUpPlan) -> BuildUpPlan:
    """The concept's plan with its intakes drawn, as the daemon's copy folds golden/intakes.js in, and the
    intake's own questions first, as the door puts them (`plans.intake_first`)."""
    out = copy.deepcopy(plan)
    path = golden.by_id(plan["example"]["id"])
    assert path is not None
    for q, raw in zip(out["questions"], path["questions"], strict=True):
        if "intake" in raw:
            golden._intake(cast("dict[str, Any]", q), raw["intake"], many=raw["kind"] == "multi")
    led = plans.intake_first(cast("list[dict[str, Any]]", out["questions"]), out["intake"])
    out["questions"] = cast("Any", led)
    if "twin" in path:  # said beside the concept, by scripts/golden_buildup.mjs
        out["twin"] = path["twin"]
    return out


def _by_id(questions: Any) -> dict[str, Any]:
    return {q["id"]: q for q in questions}


def test_each_golden_sentence_read_by_the_scripted_engine_is_its_golden_plan() -> None:
    """The door changes nothing a golden path says: its budget, intake, archetype, develop path, locks and
    gates are the ones the daemon's rules give, it drops no question, and decides none itself."""
    for want in concept_plans():
        got = plans.read(scripted.plan(PLAN_HEADING, want["request"]))
        assert got.problems == [], want["example"]["id"]
        assert got.plan == _drawn(want), want["example"]["id"]
        assert got.decided == {} and got.dropped == []
        assert got.reading.startswith("(Simulated) This is golden path")


#: Golden paths 2 to 5 (ADR 0098): the questions answered by looking, the kind each is drawn with, and its
#: material's view (the prototype's pick, calibrate, sort and place intakes).
INTAKES = {
    "art-direction": {"decide": ("pick", "react"), "checks": ("pick", "lens"), "size": ("pick", "size")},
    "vat-expenses": {"samples": ("calibrate", "samples"), "threshold": ("calibrate", "curve")},
    "onsite-shortlist": {"criteria": ("sort", None)},
    "sell-flat": {"pin": ("place", "pin"), "docs": ("place", "papers")},
}


def test_the_prototypes_intakes_are_drawn_with_their_material() -> None:
    """Each intake question passes the door with its kind and material; one of several values (a multi
    drawn by an intake) still takes its several values, and every other question keeps its own kind."""
    for path in PATHS:
        got = plans.read(scripted.plan(PLAN_HEADING, path["request"]))
        assert got.plan is not None, (path["id"], got.problems)
        drawn = INTAKES.get(path["id"], {})
        raws = _by_id(path["questions"])
        assert set(raws) == {q["id"] for q in got.plan["questions"]}
        for q in got.plan["questions"]:
            raw = raws[q["id"]]
            if q["id"] not in drawn:
                assert q["kind"] == raw["kind"] and "material" not in q, (path["id"], q["id"])
                continue
            kind, view = drawn[q["id"]]
            assert q["kind"] == kind and q["material"]["items"], (path["id"], q["id"])
            assert q["material"].get("extra", {}).get("view") == view, (path["id"], q["id"])
            assert rules.takes_many(q) == (raw["kind"] == "multi"), (path["id"], q["id"])
            assert bp.suggested(q) == (raw["rec"] if raw["kind"] == "multi" else [raw["rec"]])
            assert reading.check_values(q, bp.suggested(q)) is None
    pick = plans.read(scripted.plan(PLAN_HEADING, PATHS[1]["request"])).plan
    assert pick is not None
    frames = pick["questions"][0]["material"]["items"]
    assert [i.get("file") for i in frames] == [
        "grovekeeper-simulated.webp",
        "sunforged-simulated.webp",
        "tideborn-simulated.webp",
    ]


def test_the_intakes_own_questions_are_asked_first() -> None:
    """The prototype starts with the intake's own question (the parity walk; the owner approved it): the
    door puts a plan's questions of the intake's kind first, each in order, the rest in module order
    after them. Before, the outcome came first in calibrate and place (sort and pick led already)."""
    first = {
        "art-direction": ["decide", "checks", "size", "share"],
        "vat-expenses": ["samples", "threshold", "outcome", "bank", "readers", "privacy", "cadence"],
        "onsite-shortlist": ["criteria", "evidence", "rank", "invite", "after"],
        "sell-flat": ["pin", "docs", "scope", "speed", "where", "after"],
    }
    for path_id, order in first.items():
        path = golden.by_id(path_id)
        assert path is not None
        got = plans.read(scripted.plan(PLAN_HEADING, path["request"])).plan
        assert got is not None
        assert [q["id"] for q in got["questions"]] == order, path_id
    # a path with no question of its intake's kind keeps its module order
    plain = PATHS[0]
    got = plans.read(scripted.plan(PLAN_HEADING, plain["request"])).plan
    assert got is not None and [q["id"] for q in got["questions"]] == [q["id"] for q in plain["questions"]]


def test_a_question_of_the_intakes_kind_leads_only_after_what_its_when_names() -> None:
    """Every `when` still names an earlier question: one that depends on a question that follows keeps its
    place, and one that depends on another intake question follows it."""
    q = [
        {"id": "goal", "kind": "choice"},
        {"id": "look", "kind": "pick"},
        {"id": "then", "kind": "pick", "when": [{"question": "goal", "op": "is", "value": "x"}]},
        {"id": "more", "kind": "pick", "when": [{"question": "look", "op": "is", "value": "y"}]},
    ]
    assert [x["id"] for x in plans.intake_first(q, "pick")] == ["look", "more", "goal", "then"]
    assert [x["id"] for x in plans.intake_first(q, "interview")] == ["goal", "look", "then", "more"]


def test_a_drawn_question_takes_several_values_only_when_its_material_says_so() -> None:
    """Without `extra.many`, a pick is one value: two suggestions or a required option are refused."""
    path = golden.by_id("art-direction")
    assert path is not None
    raw = copy.deepcopy(scripted.plan(PLAN_HEADING, path["request"]))
    checks = next(q for q in raw["questions"] if q["id"] == "checks")
    assert checks["material"]["extra"]["many"] is True
    del checks["material"]["extra"]["many"]
    read = plans.read(raw)
    assert read.plan is None
    assert any("exactly one option for a pick question" in p for p in read.problems), read.problems
    one = copy.deepcopy(scripted.plan(PLAN_HEADING, path["request"]))
    decide = next(q for q in one["questions"] if q["id"] == "decide")
    decide["options"][0]["required"] = True
    refused = plans.read(one)
    assert any("only a question of several values has required options" in p for p in refused.problems)


def test_the_daemons_locks_and_gates_put_back_what_they_can_and_never_more() -> None:
    """With every lock and gate the golden plans carry taken away, the daemon's §8 rules lock again 29 of
    the 33 locked options (the four left are the path's own rules, not §8's) and gate 49 of the 80 gated
    outputs, and lock or gate nothing the golden plans leave open: a plan may lock and gate more."""
    locks = gates = locked = gated = 0
    for path in PATHS:
        draft = golden.draft(path)
        bare = copy.deepcopy(draft)
        for q in bare["questions"]:
            for o in q["options"]:
                o.pop("locked", None)
        for p in bare["parts"]:
            p.pop("gate", None)
        got = plans.read(bare)
        assert got.plan is not None, (path["id"], got.problems)
        assert len(got.plan["questions"]) == len(draft["questions"])
        before_q = _by_id(draft["questions"])
        for q in got.plan["questions"]:
            was = before_q[q["id"]]
            for o, before in zip(q["options"], was["options"], strict=True):
                locks += "locked" in before
                locked += "locked" in before and "locked" in o
                assert "locked" in before or "locked" not in o, (path["id"], o["label"])
        for p, before in zip(got.plan["parts"], draft["parts"], strict=True):
            gates += bool(before.get("gate"))
            gated += bool(before.get("gate")) and bool(p.get("gate"))
            assert before.get("gate") or not p.get("gate"), (path["id"], p["label"])
    assert (locks, locked) == (33, 29)
    assert (gates, gated) == (80, 49)


def test_the_blueprint_is_the_golden_engines_for_every_single_answer() -> None:
    g = concept()
    for path, plan, cases in zip(g["paths"], concept_plans(), g["cases"], strict=True):
        for case in cases:
            drawn = bp.blueprint(plan, _answers(case["answers"]))
            assert [p["id"] for p in drawn["parts"]] == case["parts"], (path["id"], case["answers"])


def test_every_golden_question_changes_the_blueprint() -> None:
    for plan in concept_plans():
        for q in plan["questions"]:
            assert bp.earns(plan, q), (plan["example"]["id"], q["id"])


def test_the_intake_and_archetype_each_golden_path_proposes_are_admitted() -> None:
    for plan in concept_plans():
        assert rules.intake(plan["profile"], plan["intake"]) == plan["intake"]
        assert rules.archetype(plan["profile"], plan["archetype"]) == plan["archetype"]
        assert rules.develop_path(plan["profile"]) == plan["develop"]["path"]


def test_the_paths_that_write_as_the_person_propose_a_twin_and_a_trip_does_not() -> None:
    """The scripted reading of every path: a twin arrives through the door where people are written to."""
    twins = {}
    for path in PATHS:
        plan = plans.read(scripted.plan(PLAN_HEADING, path["request"])).plan
        assert plan is not None
        if "twin" in plan:
            twins[path["id"]] = plan["twin"]
    assert set(twins) == {"support-inbox", "unpaid-invoices", "trade-fair-leads"}
    assert "family-trip" in {p["id"] for p in PATHS}
    assert twins["support-inbox"]["channels"] == ["gmail"] and "simulated" in twins["support-inbox"]["why"]


def _locked(plan: BuildUpPlan) -> list[tuple[str, str, str]]:
    return [
        (q["id"], o["value"], o["locked"]) for q in plan["questions"] for o in q["options"] if "locked" in o
    ]


@pytest.mark.parametrize("path", PATHS, ids=[p["id"] for p in PATHS])
def test_a_golden_path_runs_from_the_sentence_to_the_signature(
    client: TestClient, daemon: Daemon, path: dict[str, Any]
) -> None:
    made = client.post("/buildups", json={"sentence": path["request"]})
    assert made.status_code == 201
    buildup_id = made.json()["id"]
    assert made.json()["state"] == "reading" and "plan" not in made.json()

    events = _events(client.post(f"/buildups/{buildup_id}/say"))
    assert events[0]["type"] == "start" and events[0]["simulated"] is True
    assert [e["type"] for e in events][-2:] == ["buildup", "done"]
    assert [e["seq"] for e in events] == list(range(1, len(events) + 1))
    told = "".join(e["delta"] for e in events if e["type"] == "text")
    assert told.startswith("(Simulated)") and f"budget of {path['budget']}" in told
    b: BuildUp = events[-2]["buildup"]
    conforms(b, BuildUp, path["id"])
    plan = b["plan"]
    ceiling = plan["budget"]["ceiling"]
    assert ceiling == path["budget"] and b["state"] == "asking"
    assert len(plan["questions"]) <= ceiling
    assert all(p["state"] == "ghost" for p in b["blueprint"]["parts"])
    assert set(b["previews"]) == {q["id"] for q in plan["questions"]}

    for qid, value, rule in _locked(plan):  # a locked option is refused, with its rule
        refused = client.put(f"/buildups/{buildup_id}/answers/{qid}", json={"values": [value]})
        assert refused.status_code == 400 and refused.json()["reason"] == rule

    questions = plan["questions"]
    first = questions[0]
    b = client.put(f"/buildups/{buildup_id}/answers/{first['id']}", json={"values": first["suggest"]}).json()
    assert b["last"]["question"] == first["id"]
    if len(questions) > 1:  # in the person's own words
        q = questions[1]
        said = next(o["label"] for o in q["options"] if "locked" not in o)
        events = _events(client.post(f"/buildups/{buildup_id}/say", json={"question": q["id"], "text": said}))
        b = events[-2]["buildup"]
        mine = next(a for a in b["answers"] if a["question"] == q["id"])
        assert mine["source"] == "note" and mine["note"] == said
    if len(questions) > 2:  # Not sure yet
        b = client.post(f"/buildups/{buildup_id}/answers/{questions[2]['id']}/assume").json()
        assert b["answers"][-1]["source"] == "assumed"
    if len(questions) > 3:  # Decide for me
        b = client.post(f"/buildups/{buildup_id}/answers/{questions[3]['id']}/decide").json()
        assert b["answers"][-1]["source"] == "athena"
    b = client.post(f"/buildups/{buildup_id}/decide-rest").json()
    assert b["state"] == "ready" and "current" not in b
    assert len(b["answers"]) == len(questions) <= ceiling
    signature = b["signature"]
    assert signature["rev"] == b["rev"]
    assert {g["part"] for g in signature["grants"]} == {
        p["id"] for p in b["blueprint"]["parts"] if p["role"] == "source"
    }
    assert all(g["access"] == "read" for g in signature["grants"])
    assumed = {a["question"] for a in b["answers"] if a["source"] == "assumed"}
    assert {a["question"] for a in signature["assumptions"]} == assumed
    assert b["picture"]["understanding"] == bp.understanding(plan, b["answers"]) > bp.UNDERSTANDING_FLOOR
    # No routine is made by a build-up: a panel is set up empty, and nothing says it is kept current.
    tiles = [p["label"] for p in b["blueprint"]["parts"] if p["role"] == "tile"]
    does = b["picture"]["does"]
    assert sum("empty until something goes in: " + ", ".join(tiles) in line for line in does) == bool(tiles)
    assert not any("current" in line for line in does if line.startswith("Keep "))

    stale = client.post(f"/buildups/{buildup_id}/sign", json={"rev": b["rev"] - 1})
    assert stale.status_code == 409 and stale.json()["error"] == "review_stale"
    assert daemon.spaces.list() == [] and daemon.twins.ids() == []  # nothing was built
    signed = client.post(f"/buildups/{buildup_id}/sign", json={"rev": b["rev"]})
    assert signed.status_code == 200, signed.text
    out: BuildUpSigned = signed.json()
    conforms(out, BuildUpSigned, path["id"])
    space_id = out["space"]["id"]
    assert out["buildup"]["state"] == "signed" and out["buildup"]["space_id"] == space_id
    assert daemon.settings.get(ACTIVE_SPACE_KEY) == space_id
    assert daemon.twins.ids() == ([out["twin"]] if "twin" in path else [])
    assert ("twin" in plan) == ("twin" in out) == ("twin" in path)
    spec: WorkspaceSpec = client.get(f"/spaces/{space_id}/workspace").json()
    assert spec == out["workspace"]
    gated = {p["id"] for p in plan["parts"] if p["role"] == "output" and p.get("gate")}
    for part in spec["blueprint"]["parts"]:
        want = "needs_signature" if part["id"] in gated or part.get("gate") else "live"
        assert part["state"] == want, (path["id"], part["id"])
    assert spec["locks"] == plan["locks"] and spec["develop"] == plan["develop"]
    assert client.post(f"/buildups/{buildup_id}/sign", json={"rev": out["buildup"]["rev"]}).status_code == 400
    assert client.get("/buildups").json() == {"buildups": []}


def test_the_measures_over_the_golden_paths_are_the_ones_the_feature_doc_quotes() -> None:
    """FRAMEWORK §10, as far as a scripted walk can measure it: no path asks past its budget, and the
    table in docs/features/buildup.md is this run's (`python -m athena.buildup.measure` writes it)."""
    walks = measure.walks()
    assert len(walks) == 50
    assert all(w.asked <= w.ceiling for w in walks)
    assert all(w.by_you == 1 and w.decided == w.asked - 1 for w in walks)
    table = measure.table(walks)
    print("\n" + table)  # the measures, in the test output with -s
    doc = (ROOT / "docs/features/buildup.md").read_text(encoding="utf-8")
    assert table.splitlines()[-1] in doc
