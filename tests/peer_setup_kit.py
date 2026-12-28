"""Shared by the tests of the setup conversation: a runner that records every command and runs none, and the
setup's tools over it."""

from __future__ import annotations

import json
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from athena.peer.listener import PeerHost
from athena.peer.overlay import Overlay
from athena.peer.setup import Ran, SetupTools
from peer_kit import MemorySeal


def status_doc(
    *, running: bool = True, peers: Sequence[tuple[str, str, bool]] = (), auth: str | None = None
) -> str:
    doc: dict[str, Any] = {
        "BackendState": "Running" if running else "NeedsLogin",
        "Self": {"TailscaleIPs": ["100.64.0.1"]},
        "CurrentTailnet": {"Name": "me@example.com"},
        "Peer": {
            f"k{i}": {"HostName": name, "TailscaleIPs": [ip], "OS": "windows", "Online": online}
            for i, (name, ip, online) in enumerate(peers)
        },
    }
    if auth:
        doc["AuthURL"] = auth
    return json.dumps(doc)


class Recorder:
    """A CommandRunner that records every argv and answers from a table."""

    def __init__(self, status: str = "", rule: bool = False) -> None:
        self.status = status
        self.rule = rule
        self.ran: list[list[str]] = []
        self.spawned: list[list[str]] = []
        self.spawn_ok = True

    def run(self, argv: Sequence[str], timeout: float) -> Ran | None:
        self.ran.append(list(argv))
        if argv[1:3] == ["status", "--json"]:
            return Ran(0, self.status)
        if argv[0] == "netsh":
            return Ran(0 if self.rule else 1, "Rule Name: Athena peer" if self.rule else "")
        if argv[0] == "powershell":
            self.rule = True  # the person said yes to Windows' prompt
        return Ran(0)

    def spawn(self, argv: Sequence[str]) -> bool:
        self.spawned.append(list(argv))
        return self.spawn_ok


def peer_host(root: Path, overlay: Overlay | None = None) -> PeerHost:
    up = overlay or Overlay("up", "127.0.0.1")
    return PeerHost(root, port=17491, probe=lambda: up, seal=MemorySeal(), admit_loopback=True)  # type: ignore[arg-type]


def tools(
    host: PeerHost,
    runner: Recorder,
    *,
    binary: str | None = "tailscale",
    platform: str = "win32",
    knock: Callable[[str, int], bool] = lambda ip, port: True,
    opened: list[str] | None = None,
) -> SetupTools:
    return SetupTools(
        host,
        runner=runner,
        knock=knock,
        opener=(opened if opened is not None else []).append,
        platform=platform,
        binary=lambda: binary,
        sleep=lambda s: None,
    )
