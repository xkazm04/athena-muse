"""The develop view reads a signed build-up (ADR 0091, ADR 0094): a project built up from one sentence and
delivered is suggested the path its build-up chose, with the build-up as the reason, not its history."""

from __future__ import annotations

import json
from typing import Any

from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import golden


def _events(response: Any) -> list[dict[str, Any]]:
    assert response.status_code == 200, response.text
    return [json.loads(line) for line in response.text.splitlines() if line.strip()]


def test_a_delivered_project_follows_the_path_its_build_up_chose(client: TestClient, daemon: Daemon) -> None:
    path = golden.paths()[0]
    made = client.post("/buildups", json={"sentence": path["request"]}).json()
    built = _events(client.post(f"/buildups/{made['id']}/say"))[-2]["buildup"]
    develop_path = built["plan"]["develop"]["path"]
    ready = client.post(f"/buildups/{made['id']}/decide-rest").json()
    signed = client.post(f"/buildups/{made['id']}/sign", json={"rev": ready["rev"]})
    assert signed.status_code == 200, signed.text
    space = signed.json()["space"]["id"]
    assert client.post(f"/spaces/{space}/phase", json={"phase": "delivered"}).status_code == 200

    view = client.get(f"/spaces/{space}/develop").json()
    assert view["basis"] == "buildup", view
    assert view["suggest"] == develop_path
