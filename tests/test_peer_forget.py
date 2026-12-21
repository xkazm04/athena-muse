"""Forget reaches paired devices (ADR 0052): deleting or correcting a core episode or fact writes a
deletion marker that replicates; a paired device that holds those words moves its copy to its trash,
one that never had the row keeps the marker so no later copy brings it back, the person's own change
on that device stands, and what is kept aside is listed through a route. Over real peer listeners."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import pytest
from starlette.applications import Starlette
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES, MemoryConflicts
from athena.export import KEPT_OUT, bundle
from athena.memory import LOCAL, Memory, memory_sha
from athena.peer import replicate
from athena.peer.client import call
from athena.server import create_app
from athena.store import Store
from connectors_kit import conforms
from test_peer import TOKEN as DAEMON_TOKEN
from test_peer_replicate import Side, host, side

A, B, C = "dev_aaaaaaaaaaaa", "dev_bbbbbbbbbbbb", "dev_cccccccccccc"
MARK_KEYS = {"id", "kind", "created", "sha256", "why", "at", "noted"}


@dataclass
class Link:
    """`client` pulls `server`."""

    server: Side
    client: Side
    server_id: str
    url: str
    token: str

    def pull(self) -> replicate.PassResult:
        return self.client.puller.pull(self.server_id, self.url, self.token)


def calls(caller: str, callee: str) -> str:
    return f"tok-{caller}-calls-{callee}-0123456789"


def link(server: Side, server_id: str, client: Side, client_id: str) -> Link:
    """The server lets the client in with `memory`; the client keeps the server's address and token.
    Each row holds the token the other calls with, so linking both ways keeps both."""
    token, back = calls(client_id, server_id), calls(server_id, client_id)
    server.host.registry.admit(
        client_id, name="Client", kind="pc", grants=["memory"], token=token, expires_days=None
    )
    server.host.reconcile()
    assert server.host.bound is not None
    url = f"http://127.0.0.1:{server.host.bound[1]}"
    client.host.registry.admit(
        server_id, name="Server", kind="pc", grants=["memory"], token=back, expires_days=None
    )
    client.host.keys.keep(server_id, url, token)
    return Link(server, client, server_id, url, token)


@pytest.fixture
def sides(tmp_path: Path) -> Iterator[dict[str, Side]]:
    made = {name: side(tmp_path / name) for name in ("a", "b", "c")}
    yield made
    for one in made.values():
        one.host.close()


def fresh(link: Link) -> None:
    """A fresh pairing: the client reads everything from the start again."""
    link.client.puller._cursors.clear()
    link.client.puller.cursors_path.unlink(missing_ok=True)


def served_marks(link: Link) -> list[dict[str, str]]:
    answer = call(link.url, "GET", "/peer/brain/marks", token=link.token)
    assert answer.status == 200
    items: list[dict[str, str]] = answer.body["items"]
    return items


def ids(rows: list[dict[str, str]] | list[str]) -> set[str]:
    return {r if isinstance(r, str) else r["id"] for r in rows}


def test_a_core_memory_forgotten_here_is_withdrawn_from_a_paired_device(sides: dict[str, Side]) -> None:
    a, b = sides["a"], sides["b"]
    ab = link(a, A, b, B)
    fact = a.memory.write_fact("", "Ada takes her coffee black")
    said = a.memory.append_episode("", "the person asked about the mix; she answered")
    kept = a.memory.write_fact("", "the studio is on the third floor")
    a.memory.append_episode("spc_000000000001", "a project's exchange")  # never travels, never marked
    assert ab.pull().pulled == 3

    a.memory.delete("", fact["id"])  # the person's delete
    a.memory.forget(said["id"])  # a signed forget card
    marks = served_marks(ab)
    assert ids(marks) == {fact["id"], said["id"]}
    assert all(set(m) == MARK_KEYS and m["why"] == "deleted" for m in marks)  # never the words
    assert {m["sha256"] for m in marks} == {
        memory_sha("Ada takes her coffee black"),
        memory_sha(said_text(a, said["id"])),
    }

    result = ab.pull()
    assert (result.state, result.withdrawn, result.conflicts) == ("ok", 2, 0)
    assert ids(b.memory.forgotten("")) == {fact["id"], said["id"]}  # restorable there for a day
    assert b.memory.recall("", "coffee") == []
    assert b.memory.replicable(kept["id"]) is not None
    fresh(ab)
    again = ab.pull()
    assert (again.pulled, again.withdrawn, again.conflicts) == (0, 0, 0)
    assert b.memory.replicable(fact["id"]) is None


def said_text(side: Side, mem_id: str) -> str:
    rows = side.store.query("SELECT text FROM memory_trash WHERE id = ?", (mem_id,))
    return str(rows[0]["text"])


def test_a_correction_withdraws_the_old_words_and_keeps_the_new_ones_here(sides: dict[str, Side]) -> None:
    a, b = sides["a"], sides["b"]
    ab = link(a, A, b, B)
    fact = a.memory.write_fact("", "she prefers tea")
    ab.pull()
    a.memory.edit("", fact["id"], "she prefers coffee")
    a.memory.edit("", fact["id"], "she prefers coffee, black")  # the old words were withdrawn once
    (mark,) = served_marks(ab)
    assert (mark["why"], mark["sha256"]) == ("corrected", memory_sha("she prefers tea"))
    a.memory.edit("", a.memory.write_fact("", "unchanged")["id"], "unchanged")  # the same words: no marker
    assert len(served_marks(ab)) == 1

    assert ab.pull().withdrawn == 1
    assert b.memory.forgotten("")[0]["line"] == "she prefers tea"
    assert a.memory.get(fact["id"])["line"] == "she prefers coffee, black"  # the new words stay here
    assert a.memory.replicable(fact["id"]) is None


def test_a_marker_travels_on_and_no_later_copy_brings_the_row_back(sides: dict[str, Side]) -> None:
    a, b, c = sides["a"], sides["b"], sides["c"]
    ab, ca, cb = link(a, A, b, B), link(a, A, c, C), link(b, B, c, C)
    fact = a.memory.write_fact("", "the master is due Friday")
    assert ab.pull().pulled == 1  # b holds a copy; c has nothing yet
    a.memory.delete("", fact["id"])

    assert ca.pull().withdrawn == 0  # c never had it: it keeps the marker
    from_b = cb.pull()
    assert (from_b.pulled, from_b.skipped) == (0, 1)  # b still offers the row; c does not take it
    assert c.memory.replicable(fact["id"]) is None
    assert (
        c.memory.receive(
            {"id": fact["id"], "kind": "fact", "text": "the master is due Friday", "created": fact["created"]}
        )
        == LOCAL
    )

    assert ab.pull().withdrawn == 1
    assert ids(served_marks(cb)) == {fact["id"]}  # b serves a's marker on
    fresh(cb)
    assert cb.pull().pulled == 0


def test_a_marker_reaches_a_computer_paired_only_through_another(sides: dict[str, Side]) -> None:
    a, b, c = sides["a"], sides["b"], sides["c"]
    ab, cb = link(a, A, b, B), link(b, B, c, C)
    fact = a.memory.write_fact("", "the van is booked")
    ab.pull()
    assert cb.pull().pulled == 1  # c got it through b
    a.memory.delete("", fact["id"])
    ab.pull()
    assert cb.pull().withdrawn == 1
    assert ids(c.memory.forgotten("")) == {fact["id"]}


def test_the_persons_change_on_the_paired_device_stands(sides: dict[str, Side]) -> None:
    a, b = sides["a"], sides["b"]
    ab, ba = link(a, A, b, B), link(b, B, a, A)
    reworded, moved, plain = (a.memory.write_fact("", t) for t in ("one", "two", "three"))
    assert ab.pull().pulled == 3
    b.memory.edit("", reworded["id"], "one, as I recall it")
    b.store.run(
        "INSERT INTO spaces(id, name, brief, apps, hue, created, updated) "
        "VALUES ('spc_0000000000aa', 'P', '', '[]', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
    )
    b.memory.move("", moved["id"], "spc_0000000000aa")
    for row in (reworded, moved, plain):
        a.memory.delete("", row["id"])

    result = ab.pull()
    assert (result.withdrawn, result.conflicts) == (1, 0)
    assert b.memory.get(reworded["id"])["line"] == "one, as I recall it"
    assert b.memory.get(moved["id"])["space_id"] == "spc_0000000000aa"

    b.memory.restore("", plain["id"])  # the person on b wants it after all
    fresh(ab)
    assert ab.pull().withdrawn == 0
    assert b.memory.replicable(plain["id"]) is not None
    assert plain["id"] in ids(served_marks(ab))  # a still withdraws it
    assert plain["id"] not in ids(served_marks(ba))  # b no longer serves a's marker on
    assert ba.pull().pulled == 0  # a deleted it: b's copy offered back is not filed there
    assert a.memory.replicable(plain["id"]) is None


def test_a_restore_where_it_was_forgotten_stops_its_marker(sides: dict[str, Side]) -> None:
    a, b = sides["a"], sides["b"]
    ab = link(a, A, b, B)
    early, late = a.memory.write_fact("", "early"), a.memory.write_fact("", "late")
    ab.pull()
    a.memory.delete("", early["id"])
    assert ab.pull().withdrawn == 1  # b took it before the restore
    a.memory.restore("", early["id"])
    a.memory.delete("", late["id"])
    a.memory.restore("", late["id"])  # restored before b looked
    assert served_marks(ab) == []
    assert ab.pull().withdrawn == 0
    assert b.memory.replicable(late["id"]) is not None
    assert ids(b.memory.forgotten("")) == {early["id"]}  # a restore does not reach b: b can restore it


def test_other_words_here_are_a_conflict_listed_through_a_route(sides: dict[str, Side]) -> None:
    a, b = sides["a"], sides["b"]
    ab = link(a, A, b, B)
    gone = {"id": "mem_0000000000f1", "kind": "fact", "created": "2026-01-01T00:00:00Z"}
    both = {"id": "mem_0000000000f2", "kind": "fact", "created": "2026-01-01T00:00:01Z"}
    assert a.memory.receive({**gone, "text": "their words"}) == "added"
    assert b.memory.receive({**gone, "text": "my words"}) == "added"
    assert a.memory.receive({**both, "text": "their take"}) == "added"
    assert b.memory.receive({**both, "text": "my take"}) == "added"
    a.memory.delete("", gone["id"])

    result = ab.pull()
    assert (result.withdrawn, result.conflicts) == (0, 2)
    assert b.memory.get(gone["id"])["line"] == "my words"
    assert ab.pull().conflicts == 0  # counted once
    view = b.puller.view(A)
    assert view is not None and view["conflicts"] == 2

    app = Starlette(routes=replicate.loopback_routes(b.host))
    listed = TestClient(app).get("/devices/memory/conflicts").json()
    conforms(listed, MemoryConflicts)
    assert listed["total"] == 2
    by_id = {c["id"]: c for c in listed["conflicts"]}
    assert by_id[gone["id"]] | {"filed": ""} == {
        "id": gone["id"],
        "peer_id": A,
        "kind": "fact",
        "created": gone["created"],
        "filed": "",
        "withdrawn": "deleted",
        "ours": "my words",
    }
    assert by_id[both["id"]] | {"filed": ""} == {
        "id": both["id"],
        "peer_id": A,
        "kind": "fact",
        "created": both["created"],
        "filed": "",
        "theirs": "their take",
        "ours": "my take",
    }
    b.memory.edit("", both["id"], "settled in my words")
    assert "ours" not in {c["id"]: c for c in replicate.conflicts_view(b.host)["conflicts"]}[both["id"]]
    assert replicate.conflicts_view(a.host) == {"conflicts": [], "total": 0}


def test_markers_ask_for_the_memory_grant_and_an_older_device_still_syncs(
    sides: dict[str, Side], tmp_path: Path
) -> None:
    a, b = sides["a"], sides["b"]
    ab = link(a, A, b, B)
    assert call(ab.url, "GET", "/peer/brain/marks").status == 401
    assert call(ab.url, "GET", "/peer/brain/marks?since=nonsense", token=ab.token).status == 400
    assert call(ab.url, "GET", f"/peer/brain/marks?after={'mem_' + '0' * 12}", token=ab.token).status == 400
    a.host.registry.admit(B, name="Client", kind="pc", grants=["chat"], token=ab.token, expires_days=None)
    assert call(ab.url, "GET", "/peer/brain/marks", token=ab.token).status == 403
    assert ab.pull().state == "not_shared"

    older = host(tmp_path / "older")  # a device from before markers: no marks route
    memory = Memory(Store(":memory:"))
    older.add_routes([r for r in replicate.peer_routes(older, memory) if r.path != "/peer/brain/marks"])
    old = link(Side(older, memory, memory._store, replicate._PULLERS[older]), "dev_dddddddddddd", b, B)
    memory.write_fact("", "from an older device")
    try:
        result = old.pull()
        assert (result.state, result.pulled) == ("ok", 1)
    finally:
        older.close()


def test_markers_page_and_the_cursor_moves_on(
    sides: dict[str, Side], monkeypatch: pytest.MonkeyPatch
) -> None:
    a, b = sides["a"], sides["b"]
    ab = link(a, A, b, B)
    rows = [a.memory.write_fact("", f"fact {n}") for n in range(5)]
    ab.pull()
    for row in rows:
        a.memory.delete("", row["id"])
    monkeypatch.setattr(replicate, "MANIFEST_PAGE", 2)
    assert ab.pull().withdrawn == 5
    assert b.puller.cursor(f"{A}{replicate.MARKS_CURSOR}") is not None


def test_withdraw_is_idempotent_and_strict() -> None:
    memory = Memory(Store(":memory:"))
    row = memory.write_fact("", "t")
    mark = {
        "id": row["id"],
        "kind": "fact",
        "created": row["created"],
        "sha256": memory_sha("t"),
        "why": "deleted",
        "at": "2026-01-01T00:00:00Z",
    }
    assert memory.withdraw(mark, peer_id=A) == "withdrawn"
    assert memory.withdraw(mark, peer_id=B) == "same"
    assert memory.withdraw({**mark, "id": "mem_000000000099"}) == "absent"
    for bad in (
        {**mark, "id": "mem_short"},
        {**mark, "kind": "case"},
        {**mark, "why": "because"},
        {**mark, "sha256": "abc"},
        {**mark, "at": "yesterday"},
    ):
        with pytest.raises(ValueError):
            memory.withdraw(bad)


def test_markers_stay_on_this_computer_and_an_older_database_gains_them(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    sqlite3.connect(path).close()
    store = Store(path)
    memory = Memory(store)
    memory.delete("", memory.write_fact("", "gone")["id"])
    made = bundle(store.db)
    assert "memory_marks" not in made["data"] and "memory_marks" in KEPT_OUT
    assert {"what": "the table memory_marks", "why": KEPT_OUT["memory_marks"]} in made["manifest"]["left_out"]
    words = store.query("SELECT * FROM memory_marks")[0]
    assert "gone" not in [str(v) for v in dict(words).values()]
    store.close()


def test_the_daemon_serves_the_conflicts_behind_its_token(daemon: Daemon, tmp_path: Path) -> None:
    daemon.peers = host(tmp_path / "peer")
    try:
        app = create_app(daemon, token=DAEMON_TOKEN)
        path = ROUTES["memory_conflicts"]
        assert TestClient(app).get(path).status_code == 401
        listed = TestClient(app, headers={"Authorization": f"Bearer {DAEMON_TOKEN}"}).get(path)
        assert listed.status_code == 200 and listed.json() == {"conflicts": [], "total": 0}
    finally:
        daemon.peers.close()
