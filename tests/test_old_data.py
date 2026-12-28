"""A data folder from an Athena that still had chores opens, lists, exports and erases (ADR NEXT-ch)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena import told
from athena.app import Daemon
from athena.links import tools as links_tools
from athena.server import create_app
from old_data_kit import LABEL, old_folder


@pytest.fixture
def old(tmp_path: Path) -> Iterator[tuple[Daemon, TestClient, str, str, str]]:
    space, draft, card = old_folder(tmp_path / "data")
    daemon = Daemon.open(tmp_path / "data")
    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    yield daemon, client, space, draft, card["id"]
    daemon.store.close()


def test_an_old_card_is_listed_by_its_label_and_can_be_declined(
    old: tuple[Daemon, TestClient, str, str, str],
) -> None:
    daemon, client, space, _, card_id = old
    (listed,) = client.get("/cards?state=waiting").json()["cards"]
    assert (listed["id"], listed["label"], listed["state"]) == (card_id, LABEL, "waiting")
    (project,) = client.get("/spaces").json()["spaces"]
    assert project["id"] == space and project["pending"]["total"] == 1 and "draft" not in project
    assert links_tools._kind(daemon.gate.get(card_id)) == "Something she asked for"  # what an app reads
    assert "Something she asked for" in told.cards(daemon, space, "")

    signed = client.post(f"/decisions/{card_id}", json={"verdict": "approve"})
    assert signed.status_code == 400 and signed.json()["reason"] == "that action cannot be signed"
    assert daemon.gate.get(card_id)["state"] == "waiting"  # nothing ran, so it can still be declined
    declined = client.post(f"/decisions/{card_id}", json={"verdict": "decline"})
    assert declined.status_code == 200 and declined.json()["state"] == "declined"
    assert client.get("/receipts").status_code == 200


def test_an_old_draft_is_exported_and_erased_with_its_project_and_a_kept_chore_is_left_alone(
    old: tuple[Daemon, TestClient, str, str, str], tmp_path: Path
) -> None:
    daemon, client, space, draft, _ = old
    bundle = client.get("/export").json()
    assert [d["id"] for d in bundle["data"]["drafts"]] == [draft]
    assert "page_reads" not in bundle["data"]
    assert any("page_reads" in str(x) or "practice pages" in str(x) for x in bundle["manifest"]["left_out"])
    kept = client.get(f"/spaces/{space}/retention").json()
    assert ("old drafts", 1) in [(line["what"], line["count"]) for line in kept["kept"]]

    data = tmp_path / "data"
    assert client.delete(f"/spaces/{space}").status_code == 200
    for table in ("drafts", "page_reads", "cards"):
        assert daemon.store.query(f"SELECT 1 FROM {table} WHERE space_id = ?", (space,)) == []
    assert not (data / "drafts" / draft).exists()
    assert (data / "chores" / "club-invoice" / "playbook.json").read_text(encoding="utf-8") == "{}"
