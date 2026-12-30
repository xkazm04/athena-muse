"""What the `/connect` skill has to know before it can ask anything (docs/features/connected-apps.md): whether
Athena runs on this computer, on which data folder, and whether Windows lets the other computer in.

    uv run python scripts/connect.py            what is there now, as JSON
    uv run python scripts/connect.py --wait 300 the same, once Athena answers, or after so many seconds

It reads. It starts nothing, changes nothing and prints no token: only which port answered. Exit 0 when Athena
answers, 2 when she does not.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import httpx

from athena.peer.listener import DEFAULT_PEER_PORT
from athena.peer.setup import FIREWALL_REMOTE, FIREWALL_RULE, firewall_show_argv

#: The data folder's name of a copy started from source, and of an installed one (tauri.conf.json and
#: tauri.release.conf.json).
FOLDERS = {"source": "ai.athena.meta", "installed": "ai.athena.desktop"}
HEALTH_S = 2.0
LOOK_EVERY_S = 1.0
#: For the person, in a terminal opened as administrator. Nobody runs it for them.
FIREWALL_COMMAND = (
    f'netsh advfirewall firewall add rule name="{FIREWALL_RULE}" dir=in action=allow protocol=TCP '
    f"localport={DEFAULT_PEER_PORT} remoteip={FIREWALL_REMOTE}"
)


def folders(env: Mapping[str, str]) -> dict[str, Path]:
    """Where an Athena here keeps its data: the folder the shell names, else the two of the app."""
    if named := env.get("ATHENA_DATA_DIR"):
        return {"named": Path(named)}
    root = env.get("APPDATA")
    return {kind: Path(root) / name for kind, name in FOLDERS.items()} if root else {}


def answers(data: Path) -> int | None:
    """The port the Athena of this folder answers on, or None. A folder may name one that has ended."""
    try:
        port = json.loads((data / "daemon.json").read_text(encoding="utf-8"))["port"]
        said = httpx.get(f"http://127.0.0.1:{int(port)}/health", timeout=HEALTH_S, trust_env=False)
        return int(port) if said.status_code == 200 and said.json().get("ok") is True else None
    except (OSError, ValueError, KeyError, TypeError, AttributeError, httpx.HTTPError):
        return None


def let_in() -> bool | None:
    """Whether the firewall rule is there; None where there is no such firewall."""
    if sys.platform != "win32":
        return None
    try:
        ran = subprocess.run(firewall_show_argv(), capture_output=True, text=True, timeout=10, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    return ran.returncode == 0 and FIREWALL_RULE in ran.stdout


def look(env: Mapping[str, str]) -> dict[str, Any]:
    found = folders(env)
    running = [{"kind": k, "data": str(p), "port": port} for k, p in found.items() if (port := answers(p))]
    return {"running": running, "looked_in": {k: str(p) for k, p in found.items()}}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    parser.add_argument("--wait", type=float, default=0.0, metavar="SECONDS")
    args = parser.parse_args(argv)
    ends = time.monotonic() + args.wait
    while not (seen := look(os.environ))["running"] and time.monotonic() < ends:
        time.sleep(LOOK_EVERY_S)
    if (rule := let_in()) is not None:
        seen["firewall_rule"] = rule
        if not rule:
            seen["firewall_command"] = FIREWALL_COMMAND
    print(json.dumps(seen, indent=2))
    return 0 if seen["running"] else 2


if __name__ == "__main__":
    sys.exit(main())
