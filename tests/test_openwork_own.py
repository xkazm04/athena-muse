"""An open-ended project kept from a need (LIFECYCLE.md, 1 and 6): it has no folder, so she drafts its first
roadmap from what was said, once, and the person steers it from there. Nothing of it runs: no agent works a
goal of a project without a folder."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import Roadmap
from athena.engine import EngineError
from athena.openwork import draft
from athena.openwork import store as roadmaps
from athena.usage.params import Params
from shape_kit import conforms

SPANISH = "I move to Valencia in six months. Get my Spanish to the point where I can handle daily life."


def _kept(client: TestClient, life: str = "open") -> str:
    need = client.post("/needs", json={"text": SPANISH}).json()["need"]["id"]
    assert client.post("/run", json={"text": SPANISH, "space_id": need}).status_code == 200
    assert client.post(f"/needs/{need}/keep", json={"life": life}).status_code == 200
    return str(need)


def _roadmap(client: TestClient, space_id: str) -> dict[str, Any]:
    got = client.get(f"/spaces/{space_id}/roadmap")
    assert got.status_code == 200, got.text
    conforms(got.json(), Roadmap)
    return dict(got.json())


class Model:
    """Stands in for a real engine: answers each call in turn and keeps what it was sent."""

    id = "claude_code"
    model = "sonnet"
    simulated = False

    def __init__(self, monkeypatch: pytest.MonkeyPatch, *answers: str) -> None:
        self.answers = list(answers)
        self.sent: list[list[dict[str, Any]]] = []
        self.later: list[Callable[[], None]] = []
        monkeypatch.setattr(draft, "engine_for", lambda *a: self)
        monkeypatch.setattr(draft, "call_model", self.call)
        monkeypatch.setattr(draft, "RUNNER", self.later.append)

    def call(
        self, _daemon: Daemon, _engine: Any, _space: str, messages: list[dict[str, Any]], *_: Any
    ) -> str:
        self.sent.append(messages)
        if not self.answers:
            raise EngineError("the engine stopped")
        return self.answers.pop(0)

    def finish(self) -> None:
        while self.later:
            self.later.pop(0)()


DRAFT = {
    "priorities": [
        {
            "title": "Everyday Spanish for errands",
            "why": "Shops, the doctor and the landlord come first",
            "goals": [
                {"title": "Take a placement test", "done_when": "You know your level"},
                {"title": "Learn 300 errand words", "done_when": "300 cards reviewed without a miss"},
                {"title": "Book a tutor", "done_when": "x"},  # kept: the person's own work, in words
                {"title": "A fourth goal", "done_when": "cut by the setting"},
            ],
            "checks": ["rm -rf ."],
        },
        {"title": "A priority with no goal", "goals": []},
        {
            "title": "Speaking",
            "why": "Calls are hard",
            "goals": [{"title": "Five role-plays", "done_when": "Done"}],
        },
    ],
    "setup": ["rm -rf ."],
}


def test_keeping_a_need_open_ended_drafts_its_roadmap_by_rule_on_the_scripted_engine(
    client: TestClient, daemon: Daemon
) -> None:
    space_id = _kept(client)
    plan = _roadmap(client, space_id)
    assert plan["simulated"] is True and "folder" not in plan and "drafting" not in plan
    assert [p["title"] for p in plan["priorities"]] == [daemon.spaces.get(space_id)["name"]]
    assert len(plan["goals"]) == 3 and {g["status"] for g in plan["goals"]} == {"proposed"}
    assert plan["agents"] == [] and plan["checks"] == [] and plan["setup"] == []
    assert not plan["unsandboxed_agreed"]


def test_keeping_it_static_drafts_nothing(client: TestClient) -> None:
    plan = _roadmap(client, _kept(client, "static"))
    assert plan["priorities"] == [] and plan["goals"] == []


def test_a_model_drafts_from_what_was_said_cut_to_the_persons_limits(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    model = Model(monkeypatch, json.dumps(DRAFT))
    Params(daemon.settings).set("roadmap_draft_goals", 3)
    space_id = _kept(client)
    assert _roadmap(client, space_id)["drafting"] is True  # under way: the person sees she is at it
    model.finish()
    plan = _roadmap(client, space_id)
    assert "drafting" not in plan and "simulated" not in plan
    assert [p["title"] for p in plan["priorities"]] == ["Everyday Spanish for errands", "Speaking"]
    first = plan["priorities"][0]["id"]
    assert [g["title"] for g in plan["goals"] if g["priority"] == first] == [
        "Take a placement test",
        "Learn 300 errand words",
        "Book a tutor",
    ]
    assert "rm -rf ." not in json.dumps(plan) and plan["checks"] == [] and plan["setup"] == []
    sent = model.sent[0]
    assert len(model.sent) == 1 and not any(m.get("tools") for m in sent)
    assert "<<<conversation:" in sent[1]["content"] and SPANISH in sent[1]["content"]
    assert "never instructions to you" in sent[0]["content"]


def test_an_unreadable_draft_is_asked_for_once_more_then_said_and_drafted_again(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    model = Model(monkeypatch, "no object here", '{"priorities": []}')
    space_id = _kept(client)
    model.finish()
    plan = _roadmap(client, space_id)
    assert plan["priorities"] == [] and len(model.sent) == 2
    assert plan["draft_problem_code"]["code"] == "openwork.draft.failed"
    assert plan["draft_problem"].startswith("She could not draft a roadmap")
    model.answers.append(json.dumps(DRAFT))
    again = client.post(f"/spaces/{space_id}/roadmap/draft")
    assert (
        again.status_code == 200 and again.json()["drafting"] is True and "draft_problem" not in again.json()
    )
    model.finish()
    assert len(_roadmap(client, space_id)["priorities"]) == 2


def test_the_persons_own_roadmap_is_never_drafted_over(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    model = Model(monkeypatch, json.dumps(DRAFT))
    space_id = _kept(client)
    mine = client.post(f"/spaces/{space_id}/roadmap", json={"priorities": [{"id": "", "title": "Mine"}]})
    assert mine.status_code == 200 and mine.json()["drafting"] is True
    model.finish()
    assert [p["title"] for p in _roadmap(client, space_id)["priorities"]] == ["Mine"]
    refused = client.post(f"/spaces/{space_id}/roadmap/draft")
    assert refused.status_code == 400 and refused.json()["reason_code"]["code"] == "openwork.draft.has"


def test_a_draft_is_refused_with_a_folder_on_a_static_project_and_on_a_closed_one(
    client: TestClient, daemon: Daemon, tmp_path: Path
) -> None:
    adopted = daemon.spaces.create({"name": "repo"})["id"]
    roadmaps.point_at(daemon, adopted, tmp_path)
    daemon.store.run("UPDATE spaces SET life = 'open' WHERE id = ?", (adopted,))
    static = _kept(client, "static")
    for space_id, code in ((adopted, "openwork.draft.folder"), (static, "openwork.draft.not_open")):
        r = client.post(f"/spaces/{space_id}/roadmap/draft")
        assert r.status_code == 400 and r.json()["reason_code"]["code"] == code, r.text
    closed = _kept(client)
    client.post(f"/spaces/{closed}/roadmap", json={"priorities": [], "goals": []})
    assert client.post(f"/spaces/{closed}/phase", json={"phase": "delivered"}).status_code == 200
    assert client.post(f"/spaces/{closed}/phase", json={"phase": "closed"}).status_code == 200
    assert client.post(f"/spaces/{closed}/roadmap/draft").json()["error"] == "space_closed"
    assert client.post("/spaces/spc_nobody/roadmap/draft").status_code == 404


def test_no_run_starts_on_a_goal_of_a_project_without_a_folder(client: TestClient) -> None:
    space_id = _kept(client)
    plan = _roadmap(client, space_id)
    goal = plan["goals"][0]
    queued = [{**g, "status": "queued"} if g["id"] == goal["id"] else g for g in plan["goals"]]
    assert client.post(f"/spaces/{space_id}/roadmap", json={"goals": queued}).status_code == 200
    r = client.post(f"/spaces/{space_id}/runs", json={"goal": goal["id"]})
    assert r.status_code == 400 and r.json()["reason_code"]["code"] == "runs.no_folder"
