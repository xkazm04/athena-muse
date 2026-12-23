"""The usage service's shapes and words are the same on both sides of the wire (ADR 0071, ADR 0072), and
every setting is in the one catalogue, with a default that fits its own range."""

from __future__ import annotations

import re
import typing

import pytest

from athena import contracts
from athena.app import Daemon
from athena.errors import ApiError
from athena.usage.params import CATALOGUE, fault
from test_contract_parity import TS, _py_keys, _ts_interface_keys, _ts_union

SHAPES = [n for n in vars(contracts) if n.startswith("Usage") and hasattr(getattr(contracts, n), "__total__")]
WORDS = [n for n in vars(contracts) if n.startswith("Usage") and n not in SHAPES]


def test_shapes_and_words_match() -> None:
    assert len(SHAPES) == 17 and len(WORDS) == 9
    for name in SHAPES:
        assert _ts_interface_keys(name) == _py_keys(name), name
    for name in WORDS:
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name
    for name in ("SkipReason", "UsageHoldReason"):
        assert _ts_union(name) == set(typing.get_args(getattr(contracts, name))), name
    m = re.search(r"export const USAGE_BUDGET_MAX = ([\d_]+);", TS)
    assert m and float(m.group(1).replace("_", "")) == contracts.USAGE_BUDGET_MAX


def test_every_default_fits_its_own_range() -> None:
    assert len({p.key for p in CATALOGUE}) == len(CATALOGUE)
    for p in CATALOGUE:
        assert p.default is None or fault(p, p.default) is None, p.key


def test_a_setting_is_kept_refused_out_of_range_and_put_back() -> None:
    params = Daemon.open(None).usage.params
    assert params.number("hold_at_pct") == 95
    params.set("hold_at_pct", 80)
    assert params.number("hold_at_pct") == 80
    for key, bad in (
        ("hold_at_pct", 20),
        ("hold_at_pct", True),
        ("hold_at_pct", float("nan")),
        ("auto_switch", 1),
        ("watch.codex", "maybe"),
        ("budget_usd.meta", 0),
        ("nothing", 1),
        (None, 1),
    ):
        with pytest.raises(ApiError):
            params.set(key, bad)
    assert params.number("hold_at_pct") == 80
    params.set("hold_at_pct", None)
    assert params.number("hold_at_pct") == 95
    assert params.budget("anthropic") is None
    params.set("budget_usd.anthropic", 20)
    assert params.budget("anthropic") == 20.0


def test_the_reply_threads_settings_are_declared_for_the_threads_to_read() -> None:
    # ADR NEXT-e (needs.md): declared in the one catalogue; the threads read them.
    params = Daemon.open(None).usage.params
    assert params.on("reply_threads") and not params.on("reply_talk_waits")
    assert params.number("reply_parts_at_once") == 3
    assert params.get("reply_outline_model") == params.get("reply_build_model") == "same"
    params.set("reply_parts_at_once", 1)
    params.set("reply_build_model", "small")
    assert (params.number("reply_parts_at_once"), params.get("reply_build_model")) == (1, "small")
    for key, bad in (("reply_parts_at_once", 4), ("reply_parts_at_once", 0), ("reply_outline_model", "big")):
        with pytest.raises(ApiError):
            params.set(key, bad)


def test_the_composition_settings_are_declared_for_the_three_packages_to_read() -> None:
    # COMPOSITION.md: declared in the one catalogue, each with its default and its range.
    params = Daemon.open(None).usage.params
    flags = ("questions_first", "read_sites", "pictures_site", "pictures_generate", "overview_thread")
    assert all(params.on(key) for key in flags)
    numbers = {"asks_max": 5, "options_max": 6, "pages_read_max": 6, "pictures_generated_max": 4}
    numbers["listings_max"] = 12
    assert {key: params.number(key) for key in numbers} == numbers
    assert params.get("pictures_generator") == "none"  # no image key is spent until the owner says so
    for key, low, high in (("asks_max", 1, 8), ("options_max", 2, 8), ("pages_read_max", 1, 20)):
        for bad in (low - 1, high + 1):
            with pytest.raises(ApiError):
                params.set(key, bad)
    for key, low, high in (("pictures_generated_max", 0, 8), ("listings_max", 1, 30)):
        params.set(key, low)
        params.set(key, high)
        with pytest.raises(ApiError):
            params.set(key, high + 1)
    params.set("pictures_generator", "openai")
    with pytest.raises(ApiError):
        params.set("pictures_generator", "midjourney")
