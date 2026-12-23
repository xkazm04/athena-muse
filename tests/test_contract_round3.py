"""The shapes of an engine's own model, a sum's other units and a blocked routine match on both sides."""

from __future__ import annotations

from athena import contracts
from athena.usage.params import CATALOGUE
from test_contract_parity import _py_keys, _ts_interface_keys, _ts_union


def test_the_shapes_have_the_same_keys() -> None:
    names = ("SettingsView", "EngineChoiceBody", "ExportSettings", "SumApart", "BlockValue", "PendingItem")
    for name in names:
        assert _py_keys(name) == _ts_interface_keys(name), name


def test_the_kinds_and_reasons_are_the_same() -> None:
    for name in ("SkipReason", "PendingKind"):
        assert set(getattr(contracts, name).__args__) == _ts_union(name), name


def test_an_answers_time_limit_is_a_setting() -> None:
    limit = next(p for p in CATALOGUE if p.key == "answer_max_s")
    assert (limit.default, limit.low, limit.high, limit.unit) == (600.0, 60, 3600, "seconds")
