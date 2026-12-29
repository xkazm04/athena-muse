"""The one switch of making an Athena (ADR 0192): off, as shipped, its limits stand in no list of settings."""

from __future__ import annotations

import pytest

from athena import contracts
from athena.app import Daemon


def _listed(daemon: Daemon) -> set[str]:
    return {row["key"] for row in daemon.usage.params.list() if row["key"].startswith("making_")}


def test_switched_off_no_setting_speaks_of_it() -> None:
    assert contracts.MAKING_OPEN is False
    assert _listed(Daemon.open(None)) == set()


def test_switched_on_both_limits_are_there(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(contracts, "MAKING_OPEN", True)
    assert _listed(Daemon.open(None)) == {"making_pictures_round", "making_pictures_max"}
