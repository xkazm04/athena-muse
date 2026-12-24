"""After delivery (ADR 0081): the prototype's develop step for Relay (lumen/flows/relay.js, `next`) keeps
to the contract's shapes, a Reuse playbook made from a golden path carries its shape and nothing
personal, and the develop default of every golden path is the one FRAMEWORK §9 derives. ADR 0094's
additions (the basis of the view, what is missing, the signed path, the started run) are on both sides."""

from __future__ import annotations

import typing

from athena import contracts
from athena.contracts import DevelopView, KeepReview, Outcome, Retention, ReusePlaybook
from shape_kit import conforms
from test_contract_buildup import golden, plans
from test_contract_parity import _py_keys, _ts_interface_keys
from test_contract_port import _ts_union_in_order

AT = "2026-03-25T09:00:00Z"
REVIEW: KeepReview = {"space_id": "spc_relay", "items": [], "facts": 5, "episodes": 12, "decisions": []}
RETENTION: Retention = {
    "space_id": "spc_relay",
    "kept": [{"what": "decisions", "count": 7, "kept": "until you erase the project"}],
    "stopped": [],
    "elsewhere": "Nothing of it is on another device.",
    "erase": "Erasing removes the archive from this computer.",
}


def relay_outcome() -> Outcome:
    return {
        "space_id": "spc_relay",
        "headline": "1.0 shipped on 18 March",
        "line": "On the date Mara asked for. Simulated, following the example choices.",
        "facts": [
            {
                "label": "Forecast on 24 Feb",
                "value": "90% for 18 Mar, with both changes",
                "receipts": ["rcp_1"],
            },
            {"label": "Actual pace", "value": "8% slower than the 8-week history", "receipts": []},
            {"label": "Agent fixes", "value": "3 merged, 1 rejected by you", "receipts": ["rcp_2"]},
            {
                "label": "Athena's compute",
                "value": "41 min over four weeks",
                "receipts": [],
                "estimate": True,
            },
        ],
        "receipts": [
            {
                "id": "rcp_2",
                "version": contracts.RECEIPT_VERSION,
                "space_id": "spc_relay",
                "at": AT,
                "actor": "person",
                "action": "github.merge",
                "target": "R-428",
                "summary": "Merge R-428",
                "key": "crd_9",
                "outcome": "ok",
            }
        ],
        "simulated": True,
        "at": AT,
        "missing": [],
    }


def relay_develop() -> DevelopView:
    sign = {
        "title": "Open 1.1 on this workspace",
        "fields": [{"label": "Project", "value": "Relay"}],
        "checks": [],
    }
    return {
        "space_id": "spc_relay",
        "suggest": "grow",
        "because": "1.1 already has the conflict UI and 23 issues.",
        "why": {
            "grow": "Each release adds pace history.",
            "reuse": "A checklist is enough.",
            "close": "Archive it.",
        },
        "grow": {
            "timeline": [
                {"when": "18 Mar", "label": "1.0 shipped", "detail": "On the target date", "state": "done"},
                {"when": "Today", "label": "1.1 build-up", "detail": "2 questions", "state": "now"},
                {"when": "Q3", "label": "2.0 planning", "state": "later"},
            ],
            "carry": ["11 weeks of pace history, was 8"],
            "asks": [{"id": "goal", "ask": "Is 1.1 tied to a date or to scope?"}],
        },
        "reuse": {
            "title": "The release playbook",
            "kit": [{"label": "5 sources", "detail": "Tracker, CI, beta, runbooks, mail"}],
            "unit": "Minutes from first sentence to first forecast",
            "runs": [
                {"label": "1.0 · this one", "value": 52, "estimate": False},
                {"label": "1.1", "value": 14, "estimate": True},
            ],
            "asks": [{"id": "goal", "ask": "Which date are we checking?"}],
            "words": [{"id": "title", "role": "title", "words": "The release playbook"}],
            "left_out": ["Issue history and pace data"],
        },
        "close": {
            "keep": ["7 decisions and the reason for each"],
            "remove": ["Sandbox copy of the repository"],
            "revoke": ["Tracker", "CI"],
            "retention": RETENTION,
        },
        "signatures": {"grow": sign, "reuse": sign, "close": sign},
        "review": REVIEW,
        "rev": 4,
        "simulated": True,
        "basis": "buildup",
        "missing": [],
        "signed": {"path": "grow", "at": AT},
    }


def test_the_prototypes_develop_step_keeps_to_the_shapes() -> None:
    conforms(relay_outcome(), Outcome)
    conforms(relay_develop(), DevelopView)
    assert len(relay_outcome()["facts"]) <= contracts.OUTCOME_FACTS_MAX
    view = relay_develop()
    assert set(view["why"]) == set(view["signatures"]) == set(typing.get_args(contracts.DevelopPath))


def test_a_playbook_keeps_the_shape_and_nothing_personal() -> None:
    plan = next(p for p in plans() if p["develop"]["path"] == "reuse")
    answers: list[contracts.Answer] = [
        {"question": q["id"], "values": q["suggest"], "source": "you", "at": AT} for q in plan["questions"]
    ]
    playbook: ReusePlaybook = {
        "id": "rpb_1",
        "title": plan["title"],
        "made": AT,
        "made_from": plan["title"],
        "intake": plan["intake"],
        "archetype": plan["archetype"],
        "parts": plan["parts"],
        "questions": plan["questions"],
        "gates": plan["gates"],
        "locks": plan["locks"],
        "answers": answers,
        "left_out": ["The receipts, records and files", "Your notes on each answer"],
        "runs": 0,
    }
    conforms(playbook, ReusePlaybook)
    personal = {"records", "files", "memory", "receipts", "facts", "turns", "people", "members", "space_id"}
    assert not personal & set(typing.get_type_hints(ReusePlaybook))


def test_every_golden_paths_develop_default_follows_its_recurrence() -> None:
    default = {"one-off": "close", "recurring": "reuse", "ongoing": "grow"}
    for path in golden()["paths"]:
        assert path["develop"]["path"] == default[path["profile"]["recurrence"]], path["id"]


def test_adr_0094s_additions_are_on_both_sides() -> None:
    for name in ("OutcomeFact", "Outcome", "ReuseRun", "DevelopSigned", "DevelopView", "ReusePlaybook"):
        assert _ts_interface_keys(name) == _py_keys(name), name
    assert _ts_interface_keys("ReuseStarted") == _py_keys("ReuseStarted")
    assert _ts_union_in_order("DevelopBasis") == list(typing.get_args(contracts.DevelopBasis))
