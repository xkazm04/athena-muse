"""Replay before switching's shapes (ADRs 0053-0055) are the same on both sides of the wire: the judged
examples, their enums, the cap and the routes."""

from __future__ import annotations

import re
import typing

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys, _ts_union

SHAPES = ("ExampleRuling", "ExampleRedacted", "ExampleContext", "JudgedExample", "ExampleList")
UNIONS = ("ExampleSource", "ExampleVerdict")
CAPS = ("EXAMPLES_MAX",)
ROUTE_KEYS = ("space_examples", "space_example")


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
