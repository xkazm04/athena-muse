"""A folder's onboarding discarded (buildup/adopt.py): the project and the folder stay, and pointing at
the folder again starts a new onboarding on the same project."""

from __future__ import annotations

from pathlib import Path

from starlette.testclient import TestClient

from athena.app import Daemon
from test_openwork import _agents, _start, home, repo

__all__ = ["_agents", "home", "repo"]  # fixtures


def test_a_discarded_onboarding_starts_again_on_the_same_project(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    daemon, client = home
    space_id, buildup_id, _ = _start(client, repo)
    assert client.delete(f"/buildups/{buildup_id}").status_code == 200
    assert daemon.spaces.get(space_id)["id"] == space_id
    again = client.post("/adopt", json={"path": str(repo)}).json()
    assert again["space_id"] == space_id and again["buildup_id"] != buildup_id
