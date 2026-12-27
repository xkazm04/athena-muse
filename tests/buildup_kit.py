"""A build-up over its routes: a plan, the questions answered, and a scripted engine that writes one."""

from __future__ import annotations

import copy
import json
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena.buildup import scripted
from athena.buildup.reading import KEEP_KEY
from athena.contracts import BuildUp, Profile
from athena.engine.scripted import ScriptedEngine

PROFILE: Profile = {
    "stakes": 1,
    "reversibility": 1,
    "unknowns": 1,
    "parties": 1,
    "sensitivity": 0,
    "recurrence": "one_off",
    "horizon": "weeks",
    "expertise": "practitioner",
    "evidence": ["documents", "text"],
}


def draft(**over: Any) -> dict[str, Any]:
    """A plan as a model writes it: a deposit back from a landlord, with a question that depends on an
    earlier answer, an option the daemon must lock, and an output it must gate."""
    out: dict[str, Any] = {
        "title": "Get the deposit back",
        "request": "My landlord kept my deposit. Help me get it back.",
        "domain": "Housing",
        "profile": copy.deepcopy(PROFILE),
        "intake": "calibrate",
        "archetype": "pipeline",
        "questions": [
            {
                "id": "goal",
                "module": "outcome",
                "kind": "choice",
                "ask": "What do you want at the end?",
                "short": "Goal",
                "why": "It decides what I hand you.",
                "suggest": ["letter"],
                "because": "A letter usually settles it.",
                "options": [
                    {"value": "letter", "label": "A letter that asks for it back", "adds": ["letter"]},
                    {"value": "claim", "label": "A claim for the tribunal", "adds": ["claim"]},
                ],
            },
            {
                "id": "read",
                "module": "evidence",
                "kind": "multi",
                "ask": "Where can I read about it?",
                "why": "Everything is read-only.",
                "suggest": ["you", "lease"],
                "because": "The lease says what the deposit covers.",
                "options": [
                    {"value": "you", "label": "What you tell me", "required": True},
                    {"value": "lease", "label": "The lease", "adds": ["lease"]},
                    {"value": "mail", "label": "Mail with the landlord", "adds": ["mail"]},
                ],
            },
            {
                "id": "tribunal",
                "module": "method",
                "kind": "choice",
                "ask": "Which tribunal hears it?",
                "why": "It decides the form.",
                "suggest": ["small"],
                "because": "Most deposits are small claims.",
                "when": [{"question": "goal", "op": "is", "value": "claim"}],
                "options": [
                    {"value": "small", "label": "Small claims", "adds": ["form"]},
                    {"value": "rent", "label": "The rent tribunal", "adds": ["rentform"]},
                ],
            },
            {
                "id": "send",
                "module": "autonomy",
                "kind": "choice",
                "ask": "Once the letter is ready, what do I do?",
                "why": "It decides what waits for you.",
                "suggest": ["hold"],
                "because": "You sign what goes out.",
                "options": [
                    {"value": "hold", "label": "Hold it for you to read"},
                    {"value": "auto", "label": "Send it to the landlord automatically", "adds": ["sent"]},
                    {"value": "remind", "label": "Hold it, and remind you in a week", "adds": ["remind"]},
                ],
            },
        ],
        "parts": [
            {"id": "said", "role": "source", "label": "What you tell me", "kind": "you"},
            {"id": "lease", "role": "source", "label": "Lease", "kind": "file"},
            {"id": "mail", "role": "source", "label": "Mail with the landlord", "kind": "mail"},
            {"id": "facts", "role": "tile", "label": "What happened", "glyph": "list"},
            {"id": "letter", "role": "output", "label": "Letter to the landlord"},
            {"id": "claim", "role": "output", "label": "Claim, ready to submit"},
            {"id": "form", "role": "tile", "label": "Small claims form", "glyph": "doc"},
            {"id": "rentform", "role": "tile", "label": "Rent tribunal form", "glyph": "doc"},
            {"id": "sent", "role": "output", "label": "Letter sent"},
            {"id": "remind", "role": "output", "label": "A reminder in a week"},
        ],
        "gates": ["Anything that goes to the landlord"],
        "locks": [],
        "develop": {"path": "close", "why": "A deposit comes back once."},
        "done": ["The deposit is back, or the claim is filed"],
        "reading": "I read this as a deposit to recover.",
    }
    out.update(over)
    return out


@pytest.fixture
def written(monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[[dict[str, Any]], None]]:
    """The scripted engine writes the given plan for any sentence; for a grown project it keeps every
    question but the goal."""
    shown: dict[str, Any] = {"plan": draft()}

    def plan(system: str, sentence: str) -> dict[str, Any]:
        out = copy.deepcopy(shown["plan"])
        if "This build-up grows a project" in system:
            out[KEEP_KEY] = [q["id"] for q in out["questions"] if q["id"] != "goal"]
        return out

    monkeypatch.setattr(scripted, "plan", plan)
    yield lambda p: shown.update(plan=p)


def events(response: httpx.Response) -> list[dict[str, Any]]:
    assert response.status_code == 200, response.text
    return [json.loads(line) for line in response.text.splitlines() if line]


def started(client: TestClient, sentence: str = "My landlord kept my deposit.", **more: Any) -> BuildUp:
    made = client.post("/buildups", json={"sentence": sentence, **more})
    assert made.status_code == 201, made.text
    out: BuildUp = events(client.post(f"/buildups/{made.json()['id']}/say"))[-2]["buildup"]
    return out


def put(client: TestClient, b: BuildUp, question: str, *values: str) -> httpx.Response:
    return client.put(f"/buildups/{b['id']}/answers/{question}", json={"values": list(values)})


class Live(ScriptedEngine):
    """The scripted engine, as a real one would be told: not simulated."""

    simulated = False
