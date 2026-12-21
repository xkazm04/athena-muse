"""What the person pastes into the app: how it starts the bridge (`athena.link_bridge`). It holds no
secret, so it can be shown again. It is written on the person's own computer, for that computer, so it
names the program and the data folder by their full paths.

The program is this Python running the bridge as a module, not the `athena-link` script: an app keeps the
bridge running for as long as it is open, and on Windows a script in use cannot be replaced when Athena is
updated. `-P` keeps the folder the app happens to start in off the import path.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from athena.contracts import LinkConfig

#: Codex ends a tool call after 60 s unless told otherwise (docs, read 2026-12-21); an answer of hers can
#: take minutes. The bridge itself waits longer than this (`link_bridge.CALL_S`).
CODEX_TOOL_TIMEOUT_S = 600


def _toml(value: str) -> str:
    """A TOML basic string: JSON's escapes are TOML's, for text that is not cut into surrogates."""
    return json.dumps(value, ensure_ascii=False)


def build(link_id: str, data_dir: Path, *, program: str | None = None) -> LinkConfig:
    command = program or sys.executable
    args = ["-P", "-m", "athena.link_bridge", "--link", link_id, "--data", str(data_dir.resolve())]
    desktop = {"mcpServers": {"athena": {"command": command, "args": args}}}
    codex = [
        "[mcp_servers.athena]",
        f"command = {_toml(command)}",
        f"args = [{', '.join(_toml(a) for a in args)}]",
        f"tool_timeout_sec = {CODEX_TOOL_TIMEOUT_S}",
    ]
    return {
        "claude_desktop": json.dumps(desktop, indent=2, ensure_ascii=False),
        "chatgpt": "\n".join(codex) + "\n",
    }
