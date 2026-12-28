"""What the tests of a page of her own share: a project to ask about."""

from __future__ import annotations

from athena.app import Daemon

ACT = {"n": 1, "says": "Read 8 pages", "put": [{"kind": "exam", "key": "law", "fields": {"done": 8}}]}


def project(daemon: Daemon, name: str = "Exams") -> str:
    return daemon.spaces.create({"name": name})["id"]
