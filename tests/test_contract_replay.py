"""Replay before switching's shapes (ADRs 0053-0055) are the same on both sides of the wire: the judged
examples, the replays, their enums, the caps and the routes; a replay's calls have their own surface."""

from __future__ import annotations

import re
import typing

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys, _ts_union

SHAPES = ("ExampleRuling", "ExampleRedacted", "ExampleContext", "JudgedExample", "ExampleList")
SHAPES += ("ReplayArmBody", "ReplayBody", "ReplayArmCase", "ReplayCase", "ReplayArmSummary", "ReplayRun")
SHAPES += ("ReplayCorpus",)
SHAPES += ("ReplayList", "ReplayHold", "ReplayHoldBody", "SpaceEngineBody", "EngineChoiceBody")
SHAPES += ("SavingsArm", "ReportSavings", "LedgerRow")
UNIONS = ("ExampleSource", "ExampleVerdict", "ReplayState", "ErrorWord", "SavingsArmName")
CAPS = ("EXAMPLES_MAX", "REPLAY_MAX", "REPLAY_BAR_DEFAULT", "REPLAY_FRESH_DAYS", "REPLAY_BAR_MIN")
CAPS += ("REPLAY_MIN", "REPLAY_TRIALS_MAX")
CAPS += ("SAVINGS_MAX",)
ROUTE_KEYS = ("space_examples", "space_example", "space_replays", "replay", "space_replay_hold")
ROUTE_KEYS += ("space_report_savings",)


def test_replay_shapes_match() -> None:
    # Every key on both sides, optional on one side exactly when on the other.
    for name in SHAPES:
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_replay_unions_match() -> None:
    for name in UNIONS:
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name


def test_replay_caps_and_routes_match() -> None:
    for cap in CAPS:
        m = re.search(rf"export const {cap} = ([\d_]+);", TS)
        assert m and float(m.group(1).replace("_", "")) == getattr(contracts, cap), cap
    for key in ROUTE_KEYS:
        assert f'{key}: "{contracts.ROUTES[key]}"' in TS, key


def test_a_held_switch_has_its_own_error_word() -> None:
    from athena.errors import STATUS

    assert "switch_held" in _ts_union("ErrorWord") and STATUS["switch_held"] == 409


def test_a_replays_calls_have_their_own_surface() -> None:
    assert "replay" in typing.get_args(contracts.Surface)
    assert "replay" in _ts_union("Surface")
