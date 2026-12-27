"""An app's rows as the store keeps and the window is given them."""

from __future__ import annotations

import typing
from typing import Any

from apps_fake import TOOLS, FakeApps
from athena.app import Daemon
from athena.apps.client import access_of
from athena.apps.store import AppRow
from athena.contracts import App, AppRemote, AppTool

LISTED: list[AppTool] = [
    {
        "name": t["name"],
        "description": t["description"],
        "access": access_of(t["annotations"]),
        "input_schema": t["inputSchema"],
    }
    for t in TOOLS
]


def row(space: str, url: str = "http://127.0.0.1:9/mcp", **kw: Any) -> AppRow:
    fields: dict[str, Any] = {"status": "ok", "tools": LISTED, **kw}
    return AppRow("app_q", space, "mcp_http", "Queue", "queue", url, **fields)


def wire(d: Daemon, *rows: AppRow, remotes: dict[str, list[AppRemote]] | None = None) -> FakeApps:
    fake = FakeApps(list(rows), remotes)  # type: ignore[arg-type]
    d.apps = fake  # type: ignore[assignment]
    return fake


SECRET = "tok-" + "9f3c" * 8  # a made-up token; never a real one


_HINTS = typing.get_type_hints(App, include_extras=True)


#: The contract's App keys, and the ones it requires (NotRequired read from the annotations).
APP_KEYS = set(_HINTS)


APP_REQUIRED = {k for k, v in _HINTS.items() if typing.get_origin(v) is not typing.NotRequired}


def shaped(app: App) -> App:
    """Every App answered keeps to the contract: no key outside it, every required key present."""
    keys = set(app)
    assert keys <= APP_KEYS, keys - APP_KEYS
    assert keys >= APP_REQUIRED, APP_REQUIRED - keys
    assert all(v is not None for v in app.values())
    return app
