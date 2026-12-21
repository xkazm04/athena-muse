"""ADR 0040: Athena's own manner, set by the person, read into her instructions and nowhere else."""

from __future__ import annotations

import ast
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import manner, turn
from athena.app import Daemon
from athena.engine import TextDelta, ToolCall, Usage
from athena.twins.voice import compile_voice
from twins_web_kit import web_twin

SRC = Path(__file__).resolve().parents[1] / "src" / "athena"
GROUPS: dict[str, dict[Any, str]] = {
    "length": dict(manner.LENGTH),
    "warmth": dict(manner.WARMTH),
    "challenge": dict(manner.CHALLENGE),
    "checkins": dict(manner.CHECKINS),
}


class Says:
    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.sent: list[list[dict[str, Any]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append([dict(m) for m in messages])
        yield TextDelta("Fine.")

    def probe(self) -> Any:
        return {"ok": True}


def system(daemon: Daemon, space: str = "") -> str:
    """The system text one whole turn sent its engine."""
    engine = Says()
    list(turn.run_turn(daemon, engine, "what next?", space))  # type: ignore[arg-type]
    return str(engine.sent[0][0]["content"])


def test_the_defaults_are_brief_plain_and_no_check_ins(client: TestClient, daemon: Daemon) -> None:
    assert client.get("/settings").json()["manner"] == {
        "length": "brief",
        "warmth": "plain",
        "challenge": "sometimes",
        "checkins": "off",
    }
    text = system(daemon)
    assert text.startswith(turn.LAW)
    assert manner.instructions(manner.DEFAULT_MANNER) in text
    for line in (manner.LENGTH["brief"], manner.WARMTH["plain"], manner.CHECKINS["off"], manner.NEVER):
        assert f"- {line}" in text


@pytest.mark.parametrize(
    ("group", "value"), [(g, v) for g, lines in GROUPS.items() for v in lines], ids=lambda x: str(x)
)
def test_each_setting_reaches_her_instructions(
    client: TestClient, daemon: Daemon, group: str, value: str
) -> None:
    r = client.post("/settings/manner", json={group: value})
    assert r.status_code == 200 and r.json()["manner"][group] == value
    space = daemon.spaces.create({"name": "Garden"})["id"]
    for where in ("", space):  # core and a project alike
        text = system(daemon, where)
        assert f"- {GROUPS[group][value]}" in text
        assert not [line for other, line in GROUPS[group].items() if other != value and line in text]
        assert f"- {manner.NEVER}" in text  # whatever the preferences say


def test_a_partial_write_keeps_the_rest(client: TestClient) -> None:
    client.post("/settings/manner", json={"length": "detailed", "challenge": "often"})
    got = client.post("/settings/manner", json={"warmth": "warm"}).json()["manner"]
    assert got == {"length": "detailed", "warmth": "warm", "challenge": "often", "checkins": "off"}


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"tone": "warm"},
        {"length": "epic"},
        {"warmth": 3},
        {"checkins": "daily"},
        {"length": "brief", "x": 1},
    ],
)
def test_a_bad_body_is_refused_whole(client: TestClient, body: dict[str, Any]) -> None:
    before = client.get("/settings").json()["manner"]
    r = client.post("/settings/manner", json={**body, "challenge": "often"} if body else body)
    assert r.status_code == 400 and r.json()["error"] == "bad_request"
    assert client.get("/settings").json()["manner"] == before


def test_an_unknown_stored_row_reads_as_its_default(daemon: Daemon) -> None:
    daemon.settings.set("manner_length", "epic")
    daemon.settings.set("manner_checkins", "")
    assert daemon.settings.manner() == manner.DEFAULT_MANNER


def test_it_survives_a_reopen(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    first.settings.set_manner({"warmth": "friendly"})
    first.store.close()
    again = Daemon.open(tmp_path)
    assert again.settings.manner()["warmth"] == "friendly"
    again.store.close()


# --- one never teaches the other ------------------------------------------------------------------


def test_her_manner_never_reaches_a_twins_voice(daemon: Daemon) -> None:
    _, twin_id = web_twin(daemon, ("gmail", "mail_web"), state="setting_up")
    before = {ch: compile_voice(daemon, twin_id, ch) for ch in (None, "gmail", "mail_web")}
    daemon.settings.set_manner(
        {"length": "detailed", "warmth": "warm", "challenge": "often", "checkins": "often"}
    )
    after = {ch: compile_voice(daemon, twin_id, ch) for ch in (None, "gmail", "mail_web")}
    assert after == before
    assert not any(
        line in text for text in after.values() for group in GROUPS.values() for line in group.values()
    )


def test_a_twins_dials_never_reach_her_instructions(daemon: Daemon) -> None:
    space, twin_id = web_twin(daemon, ("gmail",), state="setting_up")
    before = system(daemon, space)
    for dial in ("warmth", "length", "directness"):
        daemon.twins.save("dials", twin_id, space, dial, {"value": 5, "source": "you"})
    daemon.conversation.erase_space(space)  # the same history, so only the dials differ
    daemon.store.run("DELETE FROM memory WHERE space_id = ?", (space,))
    assert system(daemon, space) == before


def _imports(path: Path) -> set[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    out: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module:
            out.add(node.module)
            out.update(f"{node.module}.{a.name}" for a in node.names)
        elif isinstance(node, ast.Import):
            out.update(a.name for a in node.names)
    return out


def test_no_twin_reads_her_manner_and_she_reads_no_twin() -> None:
    for path in (SRC / "twins").rglob("*.py"):
        assert not {m for m in _imports(path) if m.startswith("athena.manner")}, path.name
        assert "manner" not in path.read_text(encoding="utf-8"), path.name
    assert not {m for m in _imports(SRC / "manner.py") if "twins" in m}
