"""The audit's shapes (ADR 0041) are the same on both sides of the wire: receipts, their page, their
outcomes, their version and the caps on a page."""

from __future__ import annotations

import re
import typing

from athena import contracts
from test_contract_parity import TS, _py_keys, _ts_interface_keys, _ts_union

ENUMS = ("ReceiptOutcome",)
SHAPES = ("Receipt", "ReceiptPage")
CAPS = ("RECEIPT_VERSION", "RECEIPTS_PAGE_DEFAULT", "RECEIPTS_PAGE_MAX")


def test_audit_enums_match() -> None:
    for name in ENUMS:
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name


def test_audit_shapes_match() -> None:
    # Every key on both sides, optional on one side exactly when on the other.
    for name in SHAPES:
        assert _ts_interface_keys(name) == _py_keys(name), name


def test_audit_caps_match() -> None:
    for cap in CAPS:
        m = re.search(rf"export const {cap} = (\d+);", TS)
        assert m and int(m.group(1)) == getattr(contracts, cap), cap


def test_audit_routes_and_envelope() -> None:
    assert contracts.ROUTES["receipts"] == "/receipts"
    assert contracts.ROUTES["space_receipts"] == "/spaces/{id}/receipts"
    assert list(contracts.ReceiptPage.__annotations__) == ["receipts", "next"]
