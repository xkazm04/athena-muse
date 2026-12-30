"""scripts/home_setup.py: a device set up in a made-up life. Every step can be signed and none of them
reaches the computer it runs on."""

from __future__ import annotations

import socket
import subprocess
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from athena import turn
from athena.app import Daemon
from athena.peer import setup
from athena.peer.overlay import Overlay

SCRIPTS = Path(__file__).parent.parent / "scripts"


@pytest.fixture
def home_setup(monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    """The script, with nothing it plays waiting for the clock, and no program or connection let out."""
    monkeypatch.syspath_prepend(str(SCRIPTS))
    monkeypatch.delitem(sys.modules, "home_setup", raising=False)
    import home_setup

    def no(*args: Any, **_: Any) -> None:
        raise AssertionError(f"reached out: {args[1:]}")

    monkeypatch.setattr(subprocess.Popen, "__init__", no)
    monkeypatch.setattr(socket.socket, "connect", no)
    monkeypatch.setattr(home_setup, "later", lambda _seconds, act: act())
    return home_setup


def _step(daemon: Daemon, played: Any, text: str | None) -> dict[str, Any]:
    events = list(setup.run_setup_turn(daemon, played, text, start=text is None))
    assert events[0]["simulated"] is True
    said = "".join(e["delta"] for e in events if e["type"] == "text")
    assert said.startswith("(Simulated)"), said
    return next(e["card"] for e in events if e["type"] == "card")


@pytest.mark.parametrize(("kind", "text"), [("phone", "Set up my phone"), ("pc", "Set up another computer")])
def test_a_device_is_set_up_from_nothing_and_no_program_starts(
    home_setup: ModuleType, tmp_path: Path, kind: str, text: str
) -> None:
    daemon = Daemon.open(tmp_path / "data")
    host = home_setup.MadeUpHost(tmp_path / "made-up", probe=lambda: Overlay(host.network))
    daemon.peers = host
    daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
    home_setup.install(daemon, host, lambda _token, _name: None)
    played = home_setup.Played(daemon, host)

    for words, tool in ((text, "install_overlay"), (None, "overlay_login"), (None, "open_pairing")):
        card = _step(daemon, played, words)
        assert card["args"]["tool"] == tool
        assert daemon.gate.resolve(card["id"], "approve")["state"] == "approved"

    (asking,) = host.pairings.pending()
    assert asking.kind == kind and asking.name.endswith("(simulated)")
    assert host.bound is None  # nothing ever listens
    daemon.store.close()
