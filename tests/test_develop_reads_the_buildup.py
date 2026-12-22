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


def test_a_built_up_projects_outcome_does_not_lead_with_the_default_layouts_counts(
    client: TestClient, daemon: Daemon
) -> None:
    """Its answer is its signed blueprint's panels (FRAMEWORK §1.7): while the report is the default
    layout, the outcome says the panels have read nothing, and the signature names no project twice."""
    path = golden.paths()[0]
    made = client.post("/buildups", json={"sentence": path["request"]}).json()
    _events(client.post(f"/buildups/{made['id']}/say"))
    ready = client.post(f"/buildups/{made['id']}/decide-rest").json()
    space = client.post(f"/buildups/{made['id']}/sign", json={"rev": ready["rev"]}).json()["space"]["id"]
    assert client.post(f"/spaces/{space}/phase", json={"phase": "delivered"}).status_code == 200
    assert client.get(f"/spaces/{space}/report").json()["default"] is True

    outcome = client.get(f"/spaces/{space}/outcome").json()
    view = client.get(f"/spaces/{space}/develop").json()
    default_titles = {b["title"] for b in client.get(f"/spaces/{space}/report").json()["spec"]["blocks"]}
    assert not any(outcome["headline"].startswith(f"{t}:") for t in default_titles), outcome
    assert "No panel figure: the workspace's panels have read nothing yet." in outcome["missing"]
    assert view["signatures"]["grow"]["title"] == "Grow this project"
    assert view["signatures"]["close"]["title"] == "Archive this project"
    assert view["signatures"]["reuse"]["title"] == "Save as a playbook and archive"
