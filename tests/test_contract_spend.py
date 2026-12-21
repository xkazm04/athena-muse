"""The spending limits' shapes (ADR 0043) are the same on both sides of the wire: the caps, the body
that sets them, the view of a month's spend, the largest limit and the route."""

from __future__ import annotations

import re

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys

SHAPES = ("SpendCaps", "SpendCapsBody", "SpendView")


def test_spend_shapes_match() -> None:
    # Every key on both sides, optional on one side exactly when on the other.
    for name in SHAPES:
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_spend_cap_and_route_match() -> None:
    m = re.search(r"export const SPEND_CAP_MAX = ([\d_]+);", TS)
    assert m and float(m.group(1).replace("_", "")) == contracts.SPEND_CAP_MAX
    assert contracts.ROUTES["space_spend"] == "/spaces/{id}/spend"
    assert 'space_spend: "/spaces/{id}/spend"' in TS
