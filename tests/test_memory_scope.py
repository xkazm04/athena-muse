"""ADR 0038: core's exchanges never reach a project; core's facts reach one only while it lets them in."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.busy import Busy
from athena.contracts import Card
from athena.engine import TextDelta, ToolCall, Usage
from athena.errors import ApiError
from athena.memory import Memory, memory_sha
from athena.spaces import Spaces
from athena.store import Store


class Says:
    """An engine that answers each call with one line and keeps everything it was sent."""

    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self, reply: str = "Noted.") -> None:
        self.reply = reply
        self.sent: list[list[dict[str, Any]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append([dict(m) for m in messages])
        yield TextDelta(self.reply)

    def probe(self) -> Any:
        return {"ok": True}


def prompt(daemon: Daemon, text: str, space: str) -> str:
    """Everything one whole turn sent its engine: the frame and the history, as one text."""
    engine = Says()
    list(turn.run_turn(daemon, engine, text, space))  # type: ignore[arg-type]
    return "\n".join(str(m["content"]) for m in engine.sent[0])


@pytest.fixture(params=["fts", "like"])
def branch(request: pytest.FixtureRequest, daemon: Daemon) -> str:
    """Both ways recall searches: the full-text index, and the fallback without it."""
    if request.param == "like":
        daemon.store.fts = False
    return str(request.param)


def _world(daemon: Daemon) -> tuple[str, str]:
    """Project A and B, a core exchange, a core fact, and B's exchange and fact, all about otters."""
    a = daemon.spaces.create({"name": "Alpha"})["id"]
    b = daemon.spaces.create({"name": "Beta"})["id"]
    prompt(daemon, "my otter diary entry: the otter swam at dawn", "")  # a core exchange
    daemon.memory.write_fact("", "the otter sanctuary is in Wales")
    prompt(daemon, "beta otter budget is secret", b)
    daemon.memory.write_fact(b, "the beta otter codename is Kelp")
    return a, b


def test_a_project_turn_never_carries_a_core_exchange_or_another_projects_memory(
    daemon: Daemon, branch: str
) -> None:
    a, _ = _world(daemon)
    own = daemon.memory.write_fact(a, "the alpha otter tank holds 400 litres")
    sent = prompt(daemon, "tell me everything about the otter", a)
    assert "otter swam at dawn" not in sent  # core's raw chat
    assert "beta otter budget" not in sent and "Kelp" not in sent  # project B
    assert "the otter sanctuary is in Wales" in sent  # a core fact, kept on purpose
    assert f"[{own['id']}]" in sent  # its own fact


def test_with_the_switch_off_no_core_fact_either(daemon: Daemon, client: TestClient, branch: str) -> None:
    a, _ = _world(daemon)
    daemon.memory.write_fact(a, "the alpha otter eats trout")
    r = client.post(f"/spaces/{a}/core-recall", json={"on": False})
    assert r.status_code == 200 and r.json()["core_recall"] is False
    sent = prompt(daemon, "tell me everything about the otter", a)
    assert "Wales" not in sent and "otter swam at dawn" not in sent and "Kelp" not in sent
    assert "the alpha otter eats trout" in sent
    assert "core_recall" not in client.post(f"/spaces/{a}/core-recall", json={"on": True}).json()
    assert "the otter sanctuary is in Wales" in prompt(daemon, "the otter again", a)


def test_core_still_sees_core_and_nothing_of_a_project(daemon: Daemon, branch: str) -> None:
    _, b = _world(daemon)
    found = [r["line"] for r in daemon.memory.recall("", "otter", limit=50)]
    assert any("otter swam at dawn" in line for line in found)
    assert "the otter sanctuary is in Wales" in found
    assert not any("beta" in line or "Kelp" in line for line in found)
    assert {r["space_id"] for r in daemon.memory.recall(b, "otter", limit=50)} == {"", b}


def test_the_recall_tool_keeps_the_same_scope(daemon: Daemon, branch: str) -> None:
    a, _ = _world(daemon)
    found = turn.dispatch(daemon, a, ToolCall("c1", "recall", {"query": "otter dawn diary sanctuary"}))
    assert "Wales" in found.result and "dawn" not in found.result
    daemon.spaces.set_core_recall(a, False)
    again = turn.dispatch(daemon, a, ToolCall("c2", "recall", {"query": "otter sanctuary"}))
    assert again.result == "Nothing found."


def test_forget_aimed_outside_the_view_is_refused(daemon: Daemon) -> None:
    a, b = _world(daemon)
    beta_fact = daemon.memory.kept(b)[0]["id"]
    core_exchange = daemon.store.query("SELECT id FROM memory WHERE space_id = '' AND kind = 'episode'")[0][0]
    core_fact = daemon.memory.kept("")[0]["id"]
    for mem_id in (beta_fact, core_exchange):
        refused = turn.dispatch(daemon, a, ToolCall("f", "forget", {"id": mem_id}))
        assert refused.refused and refused.card is None and refused.result == "There is no such memory."
    filed = turn.dispatch(daemon, a, ToolCall("f", "forget", {"id": core_fact}))
    assert filed.card is not None  # a core fact this project sees

    # The switch goes off before the card is signed: the signature is refused, the card waits.
    daemon.spaces.set_core_recall(a, False)
    with pytest.raises(ApiError) as e:
        turn.execute(daemon, filed.card)
    assert e.value.error == "unknown_ref"
    assert daemon.memory.get(core_fact)["id"] == core_fact
    daemon.spaces.set_core_recall(a, True)
    assert turn.execute(daemon, filed.card).startswith("Forgotten.")

    # A card filed in B for B's own fact still signs; one carried to A does not.
    card: Card = {
        **filed.card,
        "space_id": a,
        "args": {"id": beta_fact, "sha": memory_sha("the beta otter codename is Kelp")},
    }
    with pytest.raises(ApiError):
        turn.execute(daemon, card)
    assert turn.execute(daemon, {**card, "space_id": b}).startswith("Forgotten.")


def test_make_core_aimed_at_another_projects_memory_is_refused(daemon: Daemon) -> None:
    a, b = _world(daemon)
    beta_fact = daemon.memory.kept(b)[0]["id"]
    with pytest.raises(ApiError) as e:
        daemon.memory.make_core(a, beta_fact)
    assert e.value.error == "unknown_ref"
    assert daemon.memory.get(beta_fact)["space_id"] == b


def test_replication_is_unchanged(daemon: Daemon) -> None:
    _world(daemon)
    rows = daemon.memory.replicable_page(None, None, 50)
    assert {r["kind"] for r in rows} == {"episode", "fact"}  # core's exchanges and facts still travel
    assert not any("beta" in r["text"] for r in rows)


def test_the_core_recall_route(client: TestClient) -> None:
    a = client.post("/spaces", json={"name": "A"}).json()["id"]
    assert "core_recall" not in client.get(f"/spaces/{a}").json()  # on by default
    for bad in ({}, {"on": "no"}, {"on": 0}):
        r = client.post(f"/spaces/{a}/core-recall", json=bad)
        assert r.status_code == 400 and r.json()["error"] == "bad_request"
    assert client.post("/spaces/core/core-recall", json={"on": False}).status_code == 404
    assert client.post("/spaces/spc_nope/core-recall", json={"on": False}).status_code == 404
    assert client.post(f"/spaces/{a}/core-recall", json={"on": False}).json()["core_recall"] is False
    assert client.get("/spaces").json()["spaces"][0]["core_recall"] is False


def test_a_project_stored_before_the_switch_lets_core_facts_in(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL, "
        "apps TEXT NOT NULL, hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);"
        "INSERT INTO spaces VALUES ('spc_0000000000aa', 'Old', '', '[]', 3, "
        "'2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z');"
    )
    old.close()
    store = Store(path)  # the migration adds the column; the old row holds NULL
    memory = Memory(store)
    memory.write_fact("", "core heron fact")
    memory.append_episode("", "core heron chat")
    assert [r["line"] for r in memory.recall("spc_0000000000aa", "heron")] == ["core heron fact"]
    assert "core_recall" not in Spaces(store, Busy()).get("spc_0000000000aa")
    store.close()
