"""The shapes of rules and attention are the same on both sides of the wire: the rules that hold in a
project (`GET /spaces/{id}/rules`), with their sources and their route; what a turn recalled and the
memories it may leave out (ADR 0048); the review of what a delivered project keeps; what a project
keeps and what closing it stopped (ADR 0049); the decisions a delivered project carries (projects.md)."""

from __future__ import annotations

import re
import typing

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys, _ts_union

SHAPES = ("SpaceRule", "SpaceRules", "RecalledItem", "RecalledPart", "RunBody")
SHAPES += ("KeepItem", "KeepReview", "KeepBody", "KeepApplied", "RetentionLine", "Retention", "PhaseAnswer")
SHAPES += ("KeepDecision",)
ENUMS = ("RuleSource", "RecallHow", "DecisionSource")
CAPS = ("RECALL_EXCLUDE_MAX", "REVIEW_FACTS_MAX", "REVIEW_EPISODES", "REVIEW_CARDS")
ROUTES = {
    "space_rules": "/spaces/{id}/rules",
    "space_review": "/spaces/{id}/review",
    "space_retention": "/spaces/{id}/retention",
}


def test_shapes_match() -> None:
    # Every key on both sides, optional on one side exactly when on the other.
    for name in SHAPES:
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_enums_match() -> None:
    for name in ENUMS:
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name


def test_routes_match() -> None:
    for key, path in ROUTES.items():
        assert contracts.ROUTES[key] == path
        assert f'{key}: "{path}"' in TS


def test_caps_match() -> None:
    for cap in CAPS:
        m = re.search(rf"export const {cap} = (\d+);", TS)
        assert m and int(m.group(1)) == getattr(contracts, cap), cap
