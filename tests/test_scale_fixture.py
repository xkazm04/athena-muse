"""Years of use, filled into a showcase folder (scripts/scale_fixture.py): what grows with use is there in
the numbers asked for, the daemon reads it, and no folder is filled twice or that is not the showcase's."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

import pytest

from athena.app import Daemon
from athena.keys import KeyStore

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


def load(name: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / f"{name}.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_a_showcase_is_filled_once_with_what_was_asked_for(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    load("showcase_fixture").seed(daemon, KeyStore(tmp_path))
    daemon.store.close()
    scale = load("scale_fixture")
    store = tmp_path / "athena.db"
    scale.fill(store, projects=12, needs=9, long=30)
    with pytest.raises(ValueError, match="already filled"):
        scale.fill(store, projects=1, needs=1, long=2)
    daemon = Daemon.open(tmp_path)
    try:
        projects = [s for s in daemon.spaces.list() if s["id"]]
        assert len(projects) == 5 + 12
        assert all("(simulated)" in s["name"] for s in projects)
        assert len(daemon.spaces.needs()) == 9
        assert daemon.ledger.page(1)["totals"]["calls"] >= 12 * 120
    finally:
        daemon.store.close()


def test_a_folder_of_the_person_s_own_is_not_filled(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    daemon.spaces.create({"name": "My own project"})
    daemon.store.close()
    with pytest.raises(ValueError, match="only a folder the showcase made"):
        load("scale_fixture").fill(tmp_path / "athena.db", projects=1, needs=1, long=2)
