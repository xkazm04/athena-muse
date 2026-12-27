"""Two computers of one person, one with apps to lend."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from apps_fake import stdio_argv
from athena.app import Daemon
from athena.server import create_app
from peer_kit import host

TOKEN = "t"


H = {"Authorization": f"Bearer {TOKEN}"}


NARROW = "dev_dddddddddddd"


WAV = bytes(range(256)) * 41 + b"\r\n\x00end"


class Rig:
    """A (asks, holds the project) and B (Studio-PC: offers `Queue`, keeps `Private` to itself)."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.a = Daemon.open(root / "a")
        self.b = Daemon.open(root / "b")
        self.host_a, self.host_b = host(root / "pa"), host(root / "pb")
        self.a.peers, self.b.peers = self.host_a, self.host_b
        self.a_id = self.host_a.identity.identity.device_id
        self.b_id = self.host_b.identity.identity.device_id
        self.host_b.registry.admit(
            self.a_id, name="Laptop", kind="pc", grants=["chat", "apps"], token="tok-a", expires_days=None
        )
        self.host_b.registry.admit(
            NARROW, name="Old", kind="pc", grants=["chat"], token="tok-n", expires_days=None
        )
        self.host_a.registry.admit(
            self.b_id, name="Studio-PC", kind="pc", grants=["chat"], token="tok-b", expires_days=None
        )
        self.client_b = TestClient(create_app(self.b, TOKEN), headers=H)  # mounts B's peer routes
        self.client_a = TestClient(create_app(self.a, TOKEN), headers=H)
        self.host_b.reconcile()
        assert self.host_b.bound is not None
        self.url_b = f"http://127.0.0.1:{self.host_b.bound[1]}"
        self.host_a.keys.keep(self.b_id, self.url_b, "tok-a")
        self.out = root / "out"
        (self.out / "renders").mkdir(parents=True)
        (self.out / "renders" / "take1.wav").write_bytes(WAV)
        (root / "secret.txt").write_text("not yours", encoding="utf-8")
        self.app_id = self._wire("Queue", offered=True, output_dir=str(self.out))
        self.private_id = self._wire("Private", offered=False)

    def _wire(self, label: str, **kw: Any) -> str:
        made = self.b.apps.add("", {"kind": "mcp_stdio", "argv": stdio_argv(), "label": label, **kw})
        row = self.b.apps.get("", made["app_id"])
        found = self.b.app_clients.probe(row, None)
        assert found.status == "ok", found.reason
        self.b.apps.set_probe("", row.app_id, found.status, found.tools, found.reason)
        return made["app_id"]

    def audit(self) -> list[dict[str, Any]]:
        lines = self.host_b.audit.path.read_text(encoding="utf-8").splitlines()
        return [row for row in map(json.loads, lines) if row["act"] == "app_call"]

    def close(self) -> None:
        self.host_a.close()
        self.host_b.close()
        for d in (self.a, self.b):
            d.app_clients.shutdown()
            d.store.close()


@pytest.fixture
def rig(tmp_path: Path) -> Iterator[Rig]:
    made = Rig(tmp_path)
    yield made
    made.close()
