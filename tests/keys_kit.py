"""Shared by the tests of the key desk (ADR NEXT-uk): a provider that answers as a test says, and a search for
a key in everything a daemon keeps, says or asks."""

from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path
from typing import Any

import httpx

from athena import export
from athena.app import Daemon

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import sample_providers

#: No word of Athena's own holds this, so one hit anywhere is a leak.
MARK = "zq7Marker7qz"
MODEL = f"sk-ant-sample-{MARK}-0001"
ADMIN = f"sk-ant-admin01-{MARK}-0002"
OPENAI = f"sk-proj-Sample0Sample0{MARK}"


class Provider:
    """Answers each request with `status` (or raises when it is None), and keeps what it was asked."""

    def __init__(self, status: int | None = 200) -> None:
        self.status = status
        self.asked: list[httpx.Request] = []
        self.before: Any = None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(request)
        if self.before is not None:
            self.before()
        if self.status is None:
            raise httpx.ConnectError("no way out", request=request)
        if self.status == 200:
            return sample_providers.answer(request)
        # a provider's own words about a key may quote it
        said = {"error": {"type": "authentication_error", "message": f"invalid key {MARK}"}}
        headers = {"location": f"https://example.com/{MARK}"} if self.status in (301, 302, 307, 308) else {}
        return httpx.Response(self.status, json=said, headers=headers)


def answers(daemon: Daemon, status: int | None = 200) -> Provider:
    provider = Provider(status)
    daemon.keydesk.stand_in = httpx.MockTransport(provider)
    return provider


def held_in(daemon: Daemon, folder: Path | None = None) -> list[str]:
    """Where the marker stands: every row of every table, the export, and every file of the folder."""
    found = []
    for row in daemon.store.query("SELECT name FROM sqlite_master WHERE type = 'table'"):
        name = row["name"]
        try:
            rows = daemon.store.query(f'SELECT * FROM "{name}"')
        except sqlite3.OperationalError:  # a shadow table of the search
            continue
        found += [f"table {name}" for r in rows if any(MARK in str(v) for v in tuple(r))]
    if folder is not None:
        if MARK in json.dumps(export.from_folder(folder)):
            found.append("the export")
        found += [f.name for f in folder.rglob("*") if f.is_file() and MARK.encode() in f.read_bytes()]
    return found
