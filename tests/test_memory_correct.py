"""ADR 0039: memory the person can correct, where each row came from, and how long exchanges stay."""

from __future__ import annotations

import asyncio
import sqlite3
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import mcp, server, taint, turn
from athena.app import Daemon
from athena.contracts import MEMORY_TEXT_MAX, MEMORY_UNDO_S
from athena.engine import TextDelta, ToolCall, Usage
from athena.memory import LOCAL, Memory
from athena.store import Store

T0 = datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC)


class Clock:
    """The time the memory sweep reads, moved by hand."""

    def __init__(self) -> None:
        self.at = T0

    def __call__(self) -> datetime:
        return self.at


@pytest.fixture
def clock(daemon: Daemon) -> Clock:
    held = Clock()
    daemon.memory._now = held
    return held


@pytest.fixture(params=["fts", "like"])
def branch(request: pytest.FixtureRequest, daemon: Daemon) -> str:
    if request.param == "like":
        daemon.store.fts = False
    return str(request.param)


class Remembers:
    """An engine that keeps one fact, then answers."""

    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.calls = 0

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.calls += 1
        if self.calls == 1:
            yield ToolCall("c1", "remember", {"text": "the kiln fires at dawn"})
        else:
            yield TextDelta("Kept.")

    def probe(self) -> Any:
        return {"ok": True}


def _stored(daemon: Daemon, mem_id: str) -> sqlite3.Row:
    return daemon.store.query("SELECT * FROM memory WHERE id = ?", (mem_id,))[0]


# --- provenance -----------------------------------------------------------------------------------


def test_a_turn_stamps_her_memories_with_the_persons_turn(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Pottery"})["id"]
    list(turn.run_turn(daemon, Remembers(), "remember the kiln", space))  # type: ignore[arg-type]
    asked = daemon.conversation.list(space)[0]
    assert asked["role"] == "person"
    rows = daemon.memory.page(space, None, 10)["rows"]
    assert {r["kind"] for r in rows} == {"fact", "episode"}
    for row in rows:
        assert row["by"] == "athena" and row["turn_id"] == asked["id"]
        assert "device" not in row and "card_id" not in row and "edited" not in row


def test_a_lease_stamps_who_asked(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Lease"})["id"]
    with taint.turn() as running:  # the turn the lease serves runs now (ADR 0064)
        running.serves("turn_0000000000aa")
        turns = daemon.mcp.mint(space, turn_id="turn_0000000000aa")
        mcp.run(daemon, turns, "remember", {"text": "via the turn lease"})
    agent = daemon.mcp.mint(space, lease_id="agt_0000000000bb", label="Claude Code")
    filed = mcp.run(daemon, agent, "remember", {"text": "via an outside agent"})
    # ADR 0064: an outside agent's fact waits on the person's card; signed, it is the agent's
    daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
    daemon.gate.resolve(filed["structuredContent"]["pending"]["card_id"], "approve")
    by = {r["line"]: (r["by"], r.get("turn_id")) for r in daemon.memory.kept(space)}
    assert by == {
        "via the turn lease": ("athena", "turn_0000000000aa"),
        "via an outside agent": ("agent", None),
    }


def test_a_received_row_names_its_device_and_an_old_row_names_nothing(daemon: Daemon) -> None:
    row = {"id": "mem_0000000000c1", "kind": "fact", "text": "from afar", "created": "2026-12-01T00:00:00Z"}
    assert daemon.memory.receive(row, peer_id="dev_cccccccccccc") == "added"
    got = daemon.memory.get("mem_0000000000c1")
    assert (got["by"], got["device"]) == ("device", "dev_cccccccccccc")
    daemon.store.run(
        "INSERT INTO memory(id, kind, text, space_id, created) VALUES (?, 'fact', 'old', '', ?)",
        ("mem_0000000000c2", "2026-01-01T00:00:00Z"),
    )
    assert set(daemon.memory.get("mem_0000000000c2")) == {"id", "kind", "line", "created", "space_id"}


def test_memory_stored_before_provenance_reads_as_before(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE memory (id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, "
        "space_id TEXT NOT NULL, created TEXT NOT NULL);"
        "INSERT INTO memory VALUES "
        "('mem_0000000000d1', 'fact', 'the old fig tree', '', '2026-10-01T00:00:00Z');"
    )  # no index yet either: the migration builds it over the rows already there
    old.close()
    store = Store(path)  # the migration adds the columns and the trash tables
    memory = Memory(store)
    assert memory.get("mem_0000000000d1") == {
        "id": "mem_0000000000d1",
        "kind": "fact",
        "line": "the old fig tree",
        "created": "2026-10-01T00:00:00Z",
        "space_id": "",
    }
    gone = memory.delete("", "mem_0000000000d1")
    assert memory.restore("", gone["id"])["line"] == "the old fig tree"
    assert [r["id"] for r in memory.recall("", "fig")] == ["mem_0000000000d1"]
    store.close()


# --- the routes -----------------------------------------------------------------------------------


def test_the_person_adds_a_fact_in_their_own_words(client: TestClient, daemon: Daemon) -> None:
    a = client.post("/spaces", json={"name": "A"}).json()["id"]
    r = client.post(f"/spaces/{a}/memory", json={"text": "  call the plumber on Fridays  "})
    assert r.status_code == 201
    row = r.json()
    assert (row["kind"], row["line"], row["by"], row["space_id"]) == (
        "fact",
        "call the plumber on Fridays",
        "person",
        a,
    )
    assert client.post("/spaces/core/memory", json={"text": "core words"}).json()["space_id"] == ""
    for bad in ({}, {"text": 3}, {"text": "   "}, {"text": "x" * (MEMORY_TEXT_MAX + 1)}):
        assert client.post(f"/spaces/{a}/memory", json=bad).status_code == 400
    assert client.post("/spaces/spc_nope/memory", json={"text": "x"}).status_code == 404


def test_an_edit_changes_the_words_and_the_index(client: TestClient, daemon: Daemon, branch: str) -> None:
    a = client.post("/spaces", json={"name": "A"}).json()["id"]
    fact = daemon.memory.write_fact(a, "the gate code is 1234")
    episode = daemon.memory.append_episode(a, "Person: the gate\nAthena: noted")
    r = client.post(f"/spaces/{a}/memory/{fact['id']}", json={"text": "the gate code is 9876"})
    assert r.status_code == 200
    edited = r.json()
    assert edited["line"] == "the gate code is 9876" and edited["edited"] and edited["by"] == "athena"
    assert [x["id"] for x in daemon.memory.recall(a, "9876")] == [fact["id"]]
    assert daemon.memory.recall(a, "1234") == []
    assert client.post(
        f"/spaces/{a}/memory/{episode['id']}", json={"text": "an exchange, reworded"}
    ).is_success
    # Only where it is kept, and only words the person could write.
    other = client.post("/spaces", json={"name": "B"}).json()["id"]
    assert client.post(f"/spaces/{other}/memory/{fact['id']}", json={"text": "x"}).status_code == 404
    assert client.post(f"/spaces/core/memory/{fact['id']}", json={"text": "x"}).status_code == 404
    assert client.post(f"/spaces/{a}/memory/mem_nope", json={"text": "x"}).status_code == 404
    assert client.post(f"/spaces/{a}/memory/{fact['id']}", json={"text": ""}).status_code == 400


def test_delete_goes_to_the_trash_and_restores(
    client: TestClient, daemon: Daemon, clock: Clock, branch: str
) -> None:
    a = client.post("/spaces", json={"name": "A"}).json()["id"]
    older = daemon.memory.write_fact(a, "the boat is blue")
    newer = daemon.memory.write_fact(a, "the boat is moored at Ely")
    r = client.delete(f"/spaces/{a}/memory/{older['id']}")
    assert r.status_code == 200
    gone = r.json()
    assert gone["id"] == older["id"] and gone["deleted"] == "2026-12-01T12:00:00Z"
    assert gone["restore_until"] == (T0 + timedelta(seconds=MEMORY_UNDO_S)).strftime("%Y-%m-%dT%H:%M:%SZ")
    assert [x["id"] for x in daemon.memory.recall(a, "boat")] == [newer["id"]]  # the index forgot it
    assert client.get(f"/spaces/{a}/memory").json()["total"] == 1
    assert [x["id"] for x in client.get(f"/spaces/{a}/forgotten").json()["rows"]] == [older["id"]]
    assert client.get("/spaces/core/forgotten").json() == {"rows": []}
    assert client.delete(f"/spaces/{a}/memory/{older['id']}").status_code == 404

    back = client.post(f"/spaces/{a}/forgotten/{older['id']}/restore")
    assert back.status_code == 200 and back.json()["line"] == "the boat is blue"
    assert {x["id"] for x in daemon.memory.recall(a, "boat")} == {older["id"], newer["id"]}
    page = client.get(f"/spaces/{a}/memory").json()["rows"]
    assert [x["id"] for x in page] == [newer["id"], older["id"]]  # back in its place, not on top
    assert client.post(f"/spaces/{a}/forgotten/{older['id']}/restore").status_code == 404
    assert client.get(f"/spaces/{a}/forgotten").json() == {"rows": []}


def test_the_trash_is_swept_after_its_window(daemon: Daemon, clock: Clock) -> None:
    a = daemon.spaces.create({"name": "A"})["id"]
    fact = daemon.memory.write_fact(a, "a short-lived thought")
    daemon.memory.delete(a, fact["id"])
    clock.at = T0 + timedelta(seconds=MEMORY_UNDO_S - 1)
    assert daemon.memory.sweep().trash == 0
    assert len(daemon.memory.forgotten(a)) == 1
    clock.at = T0 + timedelta(seconds=MEMORY_UNDO_S)
    assert daemon.memory.forgotten(a) == []  # past its window it is not offered, swept or not
    with pytest.raises(Exception, match="nothing to restore"):
        daemon.memory.restore(a, fact["id"])
    assert daemon.memory.sweep().trash == 1
    assert daemon.store.query("SELECT COUNT(*) FROM memory_trash")[0][0] == 0
    # Its id (no words) is kept so a paired device cannot bring it back.
    gone = daemon.store.query("SELECT * FROM memory_gone")
    assert [tuple(r) for r in gone] == [(fact["id"], "2026-12-02T12:00:00Z")]


def test_the_chat_forget_card_goes_to_the_trash_too(daemon: Daemon) -> None:
    a = daemon.spaces.create({"name": "A"})["id"]
    fact = daemon.memory.write_fact(a, "the spare key is under the pot")
    filed = turn.dispatch(daemon, a, ToolCall("f", "forget", {"id": fact["id"]}))
    assert (
        filed.card is not None
        and turn.execute(daemon, filed.card) == "Forgotten. You can restore it for a day, under Memory."
    )
    assert daemon.memory.recall(a, "spare key") == []
    assert daemon.memory.restore(a, fact["id"])["id"] == fact["id"]


def test_a_core_fact_moves_back_into_a_project(client: TestClient, daemon: Daemon) -> None:
    a = client.post("/spaces", json={"name": "A"}).json()["id"]
    fact = daemon.memory.write_fact("", "the tax ID lives in the blue folder")
    episode = daemon.memory.append_episode("", "Person: hi\nAthena: hello")
    project_fact = daemon.memory.write_fact(a, "a project fact")
    assert (
        client.post(f"/spaces/core/memory/{fact['id']}/move", json={"space_id": "spc_nope"}).status_code
        == 404
    )
    for bad in ({}, {"space_id": ""}, {"space_id": 4}):
        assert client.post(f"/spaces/core/memory/{fact['id']}/move", json=bad).status_code == 400
    assert client.post(f"/spaces/core/memory/{episode['id']}/move", json={"space_id": a}).status_code == 400
    r = client.post(f"/spaces/{a}/memory/{project_fact['id']}/move", json={"space_id": a})
    assert r.status_code == 400 and "made core" in r.json()["reason"]
    moved = client.post(f"/spaces/core/memory/{fact['id']}/move", json={"space_id": a})
    assert moved.status_code == 200 and moved.json()["space_id"] == a
    assert daemon.memory.kept("") == [] and fact["id"] in {r["id"] for r in daemon.memory.kept(a)}
    other = daemon.spaces.create({"name": "B"})["id"]
    assert daemon.memory.recall(other, "tax folder") == []  # walled now
    assert daemon.memory.replicable(fact["id"]) is None  # only core replicates


def test_erase_takes_the_trash_with_it(daemon: Daemon) -> None:
    a = daemon.spaces.create({"name": "A"})["id"]
    fact = daemon.memory.write_fact(a, "trash me")
    daemon.memory.delete(a, fact["id"])
    daemon.spaces.erase(a)
    assert daemon.store.query("SELECT COUNT(*) FROM memory_trash")[0][0] == 0


# --- replication stays honest (ADR 0017) ----------------------------------------------------------


def test_a_change_made_here_is_local_and_never_a_conflict(daemon: Daemon, clock: Clock) -> None:
    def offered(mem_id: str, text: str, kind: str = "fact") -> str:
        row = {"id": mem_id, "kind": kind, "text": text, "created": "2026-11-30T00:00:00Z"}
        return daemon.memory.receive(row, peer_id="dev_dddddddddddd")

    assert offered("mem_0000000000e1", "edit me") == "added"
    daemon.memory.edit("", "mem_0000000000e1", "edited here")
    assert daemon.memory.replicable("mem_0000000000e1") is None
    assert daemon.memory.replicable_page(None, None, 50) == []
    assert offered("mem_0000000000e1", "edit me") == LOCAL

    assert offered("mem_0000000000e2", "delete me") == "added"
    daemon.memory.delete("", "mem_0000000000e2")
    assert offered("mem_0000000000e2", "delete me") == LOCAL  # in the trash
    clock.at = T0 + timedelta(days=2)
    daemon.memory.sweep()
    assert offered("mem_0000000000e2", "delete me") == LOCAL  # gone for good

    space = daemon.spaces.create({"name": "A"})["id"]
    assert offered("mem_0000000000e3", "move me") == "added"
    daemon.memory.move("", "mem_0000000000e3", space)
    assert offered("mem_0000000000e3", "move me") == LOCAL
    assert offered("mem_0000000000e4", "fresh") == "added"
    assert offered("mem_0000000000e4", "other words") == "differs"  # an unchanged row still compares


# --- retention ------------------------------------------------------------------------------------


def test_retention_sweeps_old_exchanges_and_never_a_fact(client: TestClient, daemon: Daemon) -> None:
    now = datetime.now(UTC)
    a = client.post("/spaces", json={"name": "A"}).json()["id"]
    for mem_id, kind, age in (
        ("mem_0000000000f1", "episode", 40),
        ("mem_0000000000f2", "episode", 10),
        ("mem_0000000000f3", "fact", 400),
    ):
        stamp = (now - timedelta(days=age)).strftime("%Y-%m-%dT%H:%M:%SZ")
        daemon.store.run(
            "INSERT INTO memory(id, kind, text, space_id, created) VALUES (?,?,?,?,?)",
            (mem_id, kind, f"{kind} aged {age}", a, stamp),
        )
    assert client.get("/settings").json()["memory"] == {}
    r = client.post("/settings/memory", json={"episode_days": 30})
    assert r.status_code == 200 and r.json()["memory"] == {"episode_days": 30}
    left = {x["id"] for x in daemon.memory.page(a, None, 10)["rows"]}
    assert left == {"mem_0000000000f2", "mem_0000000000f3"}  # swept at once, the fact kept
    old = (now - timedelta(days=31)).strftime("%Y-%m-%dT%H:%M:%SZ")
    row = {"id": "mem_0000000000f4", "kind": "episode", "text": "an old exchange", "created": old}
    assert daemon.memory.receive(row) == LOCAL  # a paired device's old exchange is not filed
    assert daemon.memory.receive({**row, "id": "mem_0000000000f5", "kind": "fact"}) == "added"
    assert client.post("/settings/memory", json={"episode_days": None}).json()["memory"] == {}
    assert daemon.memory.receive(row) == "added"


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"episode_days": 0},
        {"episode_days": 3651},
        {"episode_days": "30"},
        {"episode_days": True},
        {"episode_days": 2.5},
        {"episode_days": 30, "facts": 1},
    ],
)
def test_retention_refuses_what_is_not_a_number_of_days(client: TestClient, body: dict[str, Any]) -> None:
    r = client.post("/settings/memory", json=body)
    assert r.status_code == 400 and r.json()["error"] == "bad_request"
    assert client.get("/settings").json()["memory"] == {}


def test_an_unreadable_retention_row_keeps_everything(daemon: Daemon) -> None:
    for raw in ("", "-3", "0", "forever", "99999"):
        daemon.settings.set("episode_days", raw)
        assert daemon.settings.episode_days() is None


# --- when the sweep runs --------------------------------------------------------------------------


def test_the_sweep_runs_at_start(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    a = first.spaces.create({"name": "A"})["id"]
    fact = first.memory.write_fact(a, "deleted long ago")
    first.memory.delete(a, fact["id"])
    first.store.run("UPDATE memory_trash SET until = '2000-01-01T00:00:00Z'")
    first.store.close()
    again = Daemon.open(tmp_path)
    assert again.store.query("SELECT COUNT(*) FROM memory_trash")[0][0] == 0
    again.store.close()


def test_the_sweep_runs_on_a_timer(daemon: Daemon) -> None:
    a = daemon.spaces.create({"name": "A"})["id"]
    fact = daemon.memory.write_fact(a, "deleted a while ago")
    daemon.memory.delete(a, fact["id"])
    daemon.store.run("UPDATE memory_trash SET until = '2000-01-01T00:00:00Z'")

    async def main() -> None:
        task = asyncio.create_task(server.sweep_memory(daemon, every_s=0.01))
        for _ in range(200):
            await asyncio.sleep(0.01)
            if not daemon.store.query("SELECT 1 FROM memory_trash"):
                break
        task.cancel()

    asyncio.run(main())
    assert daemon.store.query("SELECT COUNT(*) FROM memory_trash")[0][0] == 0
