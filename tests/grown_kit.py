"""A build-up answered to the end, and signed."""

from __future__ import annotations

from typing import Any

from starlette.testclient import TestClient

from athena.contracts import BuildUp
from buildup_kit import started


def ready(client: TestClient, sentence: str = "My landlord kept my deposit.", **more: Any) -> BuildUp:
    b = started(client, sentence, **more)
    out: BuildUp = client.post(f"/buildups/{b['id']}/decide-rest").json()
    return out


def sign(client: TestClient, b: BuildUp) -> str:
    out = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]})
    assert out.status_code == 200, out.text
    return str(out.json()["space"]["id"])
