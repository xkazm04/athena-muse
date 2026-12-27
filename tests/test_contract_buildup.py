"""The build-up contract (ADR 0080) carries every golden path without loss.

The 50 golden paths (docs/concepts/next-gen-ui/golden/paths.js) are read as data, through node, the way
golden/check.cjs reads them. Each maps onto a `BuildUpPlan` that keeps to the contract's shapes, and
back to the very same path; the vocabulary of the golden engine is the contract's; the budget terms add
up to each path's budget; and the part rules `PlanPart` states give the golden engine's blueprint for
every single answer. Paths 1 to 5 are the prototype's five projects.
"""

from __future__ import annotations

import typing
from typing import Any

from athena import contracts
from athena.contracts import BuildUp, BuildUpPlan, Condition
from contract_kit import _ROLES, golden, plans
from shape_kit import conforms

AT = "2026-12-21T09:00:00Z"
LUMEN = ["release-date", "art-direction", "vat-expenses", "onsite-shortlist", "sell-flat"]


# --- the mapping, both ways -------------------------------------------------------------------------


def _when_back(conditions: list[Condition]) -> Any:
    back = [{"q": c["question"], c["op"]: c["value"]} for c in conditions]
    return back[0] if len(back) == 1 else back


def to_path(plan: BuildUpPlan) -> dict[str, Any]:
    example = plan["example"]
    blueprint: dict[str, list[dict[str, Any]]] = {key: [] for _, key in _ROLES}
    for part in plan["parts"]:
        it: dict[str, Any] = {k: v for k, v in part.items() if k not in ("role", "when")}
        if "when" in part:
            it["when"] = _when_back(part["when"])
        blueprint[dict(_ROLES)[part["role"]]].append(it)
    questions = []
    for q in plan["questions"]:
        back: dict[str, Any] = {k: v for k, v in q.items() if k not in ("ask", "suggest", "options")}
        back["q"] = q["ask"]
        back["rec"] = q["suggest"] if q["kind"] == "multi" else q["suggest"][0]
        back["options"] = [{("v" if k == "value" else k): v for k, v in o.items()} for o in q["options"]]
        questions.append(back)
    return {
        "n": example["n"],
        "id": example["id"],
        "domain": plan.get("domain"),
        "title": plan["title"],
        "request": plan["request"],
        "persona": example["persona"],
        "basis": example["basis"],
        "profile": dict(plan["profile"], recurrence=plan["profile"]["recurrence"].replace("_", "-")),
        "budget": plan["budget"]["ceiling"],
        "intake": plan["intake"],
        "archetype": plan["archetype"],
        "questions": questions,
        "blueprint": blueprint,
        "gates": plan["gates"],
        "locks": plan["locks"],
        "develop": plan["develop"],
        "done": plan["done"],
    }


# --- the part rules PlanPart states -------------------------------------------------------------------


def _holds(conditions: list[Condition], answers: dict[str, Any]) -> bool:
    def one(c: Condition) -> bool:
        given = answers.get(c["question"])
        values = [] if given is None else given if isinstance(given, list) else [given]
        if not values:
            return False
        return c["value"] not in values if c["op"] == "not" else c["value"] in values

    return all(one(c) for c in conditions)


def parts_for(plan: BuildUpPlan, answers: dict[str, Any]) -> list[str]:
    """Without `when` and added by no option, a part is there; with `when`, while it holds; each chosen
    option then adds and drops, in question order; a locked option changes nothing."""
    added = {i for q in plan["questions"] for o in q["options"] for i in o.get("adds", [])}
    on = {
        p["id"]
        for p in plan["parts"]
        if (_holds(p["when"], answers) if "when" in p else p["id"] not in added)
    }
    for q in plan["questions"]:
        given = answers.get(q["id"])
        for value in [] if given is None else given if isinstance(given, list) else [given]:
            option = next((o for o in q["options"] if o["value"] == value), None)
            if option is None or "locked" in option:
                continue
            on |= set(option.get("adds", []))
            on -= set(option.get("drops", []))
    return [p["id"] for p in plan["parts"] if p["id"] in on]


# --- the tests ------------------------------------------------------------------------------------------


def test_the_five_prototype_projects_are_paths_one_to_five() -> None:
    assert [p["id"] for p in golden()["paths"][:5]] == LUMEN


def test_every_golden_path_maps_onto_the_plan_and_back_without_loss() -> None:
    g = golden()
    assert len(g["paths"]) == 50
    for path, plan in zip(g["paths"], plans(), strict=True):
        conforms(plan, BuildUpPlan, f"#{path['n']}")
        assert to_path(plan) == path, path["id"]


def test_the_budget_terms_add_up_to_each_paths_budget() -> None:
    for path, plan in zip(golden()["paths"], plans(), strict=True):
        budget = plan["budget"]
        assert [t["term"] for t in budget["terms"]] == list(typing.get_args(contracts.BudgetTermName))
        assert budget["ceiling"] == path["budget"], path["id"]
        assert len(plan["questions"]) <= budget["ceiling"]


def test_the_engine_vocabulary_is_the_contracts() -> None:
    g, args = golden(), typing.get_args
    vocab = g["vocab"]
    assert vocab["modules"] == list(args(contracts.QuestionModule))
    assert vocab["modes"] == list(args(contracts.IntakeMode))
    assert vocab["archetypes"] == list(args(contracts.Archetype))
    assert vocab["kinds"] == list(args(contracts.QuestionKind))[:4]  # the rest are registered kinds
    assert vocab["evidence"] == list(args(contracts.ProfileEvidence))
    assert [r.replace("-", "_") for r in vocab["recurrence"]] == list(args(contracts.ProfileRecurrence))
    assert vocab["horizon"] == list(args(contracts.ProfileHorizon))
    assert vocab["expertise"] == list(args(contracts.ProfileExpertise))
    assert vocab["develop"] == list(args(contracts.DevelopPath))
    assert vocab["sourceKinds"] == list(args(contracts.PartSourceKind))
    assert sorted(g["glyphs"]) == sorted(args(contracts.PartGlyph))


def test_the_part_rules_give_the_golden_blueprint_for_every_single_answer() -> None:
    g = golden()
    for path, plan, cases in zip(g["paths"], plans(), g["cases"], strict=True):
        for case in cases:
            assert parts_for(plan, case["answers"]) == case["parts"], (path["id"], case["answers"])


def test_a_build_up_of_a_golden_path_keeps_to_the_shape() -> None:
    """What the scripted engine will answer for path 1 after its first answer, as a fixture of the shape."""
    plan = plans()[0]
    first = plan["questions"][0]
    answers = {first["id"]: first["suggest"][0]}
    on = set(parts_for(plan, answers))
    buildup: BuildUp = {
        "id": "bld_1",
        "sentence": plan["request"],
        "state": "asking",
        "rev": 2,
        "plan": plan,
        "answers": [{"question": first["id"], "values": first["suggest"], "source": "you", "at": AT}],
        "current": plan["questions"][1]["id"],
        "blueprint": {
            "parts": [dict(p, state="set") for p in plan["parts"] if p["id"] in on],
            "links": [{"from": plan["parts"][0]["id"], "to": plan["parts"][-1]["id"]}],
        },
        "picture": {
            "need": plan["request"],
            "get": [],
            "does": [],
            "decide": [],
            "behind": [],
            "understanding": 9,
        },
        "last": {"question": first["id"], "added": [], "dropped": [], "changed": [], "pruned": []},
        "carry": [],
        "engine": "scripted",
        "simulated": True,
        "created": AT,
        "updated": "2026-12-21T09:00:05Z",
    }
    conforms(buildup, BuildUp)
    for event in (
        {"type": "buildup", "buildup": buildup, "turn_id": "turn_1", "seq": 2},
        {"type": "text", "delta": "I read this as", "turn_id": "turn_1", "seq": 3},
    ):
        conforms(event, contracts.BuildUpEvent)
