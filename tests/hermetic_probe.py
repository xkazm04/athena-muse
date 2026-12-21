"""Run only by test_hermetic.py, in a child pytest whose environment is hostile on purpose (not
collected by the suite: its name does not start with `test_`). Each test checks one promise of
conftest.py from inside a test, where the inherited values would otherwise show."""

from __future__ import annotations

import os
import socket
import urllib.request
from pathlib import Path

import pytest

import hermetic
from athena.connectors import vault
from athena.engine import DEFAULT_MODELS, decide, engine_model
from athena.keys import KeyStore
from test_hermetic import hostile

#: Read as this module loads, before any fixture runs: what conftest cleared at its own import shows.
model_at_import = engine_model("claude_api")


def test_no_inherited_variable_is_left(tmp_path: Path) -> None:
    assert [name for name in hostile(tmp_path) if name in os.environ] == []


def test_the_engine_is_the_simulated_default() -> None:
    assert decide(KeyStore(None)) == ("scripted", "default")


def test_no_proxy_is_read_from_the_environment_or_the_system() -> None:
    assert urllib.request.getproxies() == {}


def test_a_value_read_at_import_is_not_the_shells() -> None:
    assert model_at_import == DEFAULT_MODELS["claude_api"]
    # The vault's opener is built at import and keeps the proxies it found then (none: no handler).
    assert [getattr(h, "proxies", None) for h in vault._OPENER.handlers if getattr(h, "proxies", None)] == []


def test_a_connection_past_loopback_is_refused_and_named() -> None:
    with pytest.raises(hermetic.OffLoopback, match=r"192\.0\.2\.1:443"):
        socket.create_connection(("192.0.2.1", 443), timeout=1)  # TEST-NET-1: never routed
    assert [(a.how, a.host) for a in hermetic.GUARD.taken()] == [("lookup", "192.0.2.1")]
