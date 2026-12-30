"""Memory replication between two devices (ADR 0017): the manifest, the pull, the laws."""

from __future__ import annotations

import json
import time
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from athena.memory import Memory, memory_sha
from athena.peer import replicate
from athena.peer.client import call
from athena.store import Store
from peer_kit import Side, side

TOKEN = "tok-from-the-serving-device-0123456789"
PUSHER = "dev_aaaaaaaaaaaa"
SERVER = "dev_bbbbbbbbbbbb"


@dataclass
class Fleet:
    server: Side  # the device that is pulled
    client: Side  # the device that pulls
    url: str


@pytest.fixture
def fleet(tmp_path: Path) -> Iterator[Fleet]:
    server, client = side(tmp_path / "server"), side(tmp_path / "client")
    # The server lets the client in, with memory; the client holds the server's token.
    server.host.registry.admit(
        PUSHER, name="Client", kind="pc", grants=["memory"], token=TOKEN, expires_days=None
    )
    server.host.reconcile()
    assert server.host.bound is not None
    url = f"http://127.0.0.1:{server.host.bound[1]}"
    client.host.registry.admit(
        SERVER, name="Server", kind="pc", grants=["memory"], token="x", expires_days=None
    )
    client.host.keys.keep(SERVER, url, TOKEN)
    yield Fleet(server, client, url)
    server.host.close()
    client.host.close()


def pull(fleet: Fleet) -> replicate.PassResult:
    return fleet.client.puller.pull(SERVER, fleet.url, TOKEN)


def put(memory: Memory, mem_id: str, text: str, created: str, kind: str = "episode") -> None:
    assert memory.receive({"id": mem_id, "kind": kind, "text": text, "created": created}) == "added"


def test_the_manifest_pages_by_created_then_id(fleet: Fleet) -> None:
    for n in range(5):
        put(fleet.server.memory, f"mem_{n:012x}", f"m{n}", "2026-01-01T00:00:00Z")
    first = replicate.manifest(fleet.server.memory, None, None, limit=2)
    assert [i["id"] for i in first["items"]] == ["mem_000000000000", "mem_000000000001"]
    assert first["truncated"] and first["next"] == "2026-01-01T00:00:00Z"
    assert first["next_after"] == "mem_000000000001"
    second = replicate.manifest(fleet.server.memory, first["next"], first["next_after"], limit=10)
    assert [i["id"] for i in second["items"]] == [f"mem_{n:012x}" for n in (2, 3, 4)]
    assert not second["truncated"] and second["next"] is None
    assert second["items"][0]["sha256"] == memory_sha("m2")
    assert set(second["items"][0]) == {"id", "kind", "created", "sha256"}


def test_a_pull_files_new_rows_once_and_recall_finds_them(fleet: Fleet) -> None:
    put(fleet.server.memory, "mem_0000000000a1", "the cat sat on the mat", "2026-01-01T00:00:00Z")
    put(fleet.server.memory, "mem_0000000000a2", "she prefers tea", "2026-01-01T00:00:05Z", "fact")
    result = pull(fleet)
    assert (result.state, result.pulled) == ("ok", 2)
    assert [r["id"] for r in fleet.client.memory.recall("", "cat")] == ["mem_0000000000a1"]
    again = pull(fleet)
    assert again.pulled == 0 and again.skipped >= 1
    view = fleet.client.puller.view(SERVER)
    assert view is not None and view["pulled"] == 2 and view["conflicts"] == 0 and view["state"] == "ok"
    assert replicate.memory_view(fleet.client.host, SERVER) == view


def test_project_rows_are_never_served(fleet: Fleet) -> None:
    fleet.server.memory.append_episode("proj_aaaaaaaaaaaa", "secret project episode")
    core = fleet.server.memory.write_fact("", "core fact")
    listed = call(fleet.url, "GET", "/peer/brain/manifest", token=TOKEN).body["items"]
    assert [i["id"] for i in listed] == [core["id"]]
    project = fleet.server.store.query("SELECT id FROM memory WHERE space_id != ''")[0]["id"]
    assert call(fleet.url, "GET", f"/peer/brain/file?id={project}", token=TOKEN).status == 404
    served = call(fleet.url, "GET", f"/peer/brain/file?id={core['id']}", token=TOKEN)
    assert served.status == 200 and served.body["text"] == "core fact" and served.body["kind"] == "fact"
    assert call(fleet.url, "GET", "/peer/brain/file?id=nope", token=TOKEN).body["error"] == "not_found"


def test_a_conflict_keeps_the_local_row_and_the_remote_copy(fleet: Fleet) -> None:
    put(fleet.server.memory, "mem_0000000000c1", "their words", "2026-01-01T00:00:00Z")
    put(fleet.client.memory, "mem_0000000000c1", "my words", "2026-01-01T00:00:00Z")
    result = pull(fleet)
    assert result.conflicts == 1 and result.pulled == 0
    kept_row = fleet.client.memory.replicable("mem_0000000000c1")
    assert kept_row is not None and kept_row["text"] == "my words"
    kept = fleet.client.host.root / "conflicts" / f"mem_0000000000c1.{SERVER}.json"
    assert json.loads(kept.read_text(encoding="utf-8"))["text"] == "their words"
    assert pull(fleet).conflicts == 0  # counted once
    view = fleet.client.puller.view(SERVER)
    assert view is not None and view["conflicts"] == 1


def test_the_cursor_is_held_back_by_the_skew_margin_and_the_oldest_failure(fleet: Fleet) -> None:
    put(fleet.server.memory, "mem_0000000000d1", "one", "2026-01-01T10:00:00Z")
    put(fleet.server.memory, "mem_0000000000d2", "two", "2026-01-01T11:00:00Z")
    pull(fleet)
    cursors = json.loads(fleet.client.host.root.joinpath("cursors.json").read_text(encoding="utf-8"))
    assert cursors == {SERVER: "2026-01-01T10:50:00Z"}
    # A reload of the file gives the next puller the same cursor.
    assert replicate.Puller(fleet.client.host, fleet.client.memory).cursor(SERVER) == "2026-01-01T10:50:00Z"
    # An item that cannot be fetched holds the cursor at its own stamp (minus the margin).
    put(fleet.server.memory, "mem_0000000000d3", "three", "2026-01-01T12:00:00Z")
    original = fleet.client.puller._fetch
    fleet.client.puller._fetch = lambda *_: None  # type: ignore[method-assign]
    assert pull(fleet).failed == 1
    fleet.client.puller._fetch = original  # type: ignore[method-assign]
    assert fleet.client.puller.cursor(SERVER) == "2026-01-01T11:50:00Z"


def test_a_paged_manifest_is_followed_to_the_end(fleet: Fleet, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(replicate, "MANIFEST_PAGE", 2)
    for n in range(5):
        put(fleet.server.memory, f"mem_{n:012x}", f"m{n}", "2026-01-01T00:00:00Z")
    assert pull(fleet).pulled == 5


def test_grants_and_removal_are_states(fleet: Fleet) -> None:
    # The server withdraws the grant: 403 -> not_shared.
    fleet.server.host.registry.admit(
        PUSHER, name="Client", kind="pc", grants=["chat"], token=TOKEN, expires_days=None
    )
    assert pull(fleet).state == "not_shared"
    # The server no longer knows this token: 401 -> removed_there, and the link says so.
    fleet.server.host.registry.admit(
        PUSHER, name="Other", kind="pc", grants=["memory"], token="other", expires_days=None
    )
    assert pull(fleet).state == "removed_there"
    link = fleet.client.host.presence.link(SERVER)
    assert link is not None and link["state"] == "removed_there"
    assert link["evidence"]["memory"] == "removed_there"


def test_an_unreachable_peer_is_a_state(fleet: Fleet) -> None:
    result = fleet.client.puller.pull(SERVER, "http://127.0.0.1:1", TOKEN)
    assert result.state == "unreachable"
    view = fleet.client.puller.view(SERVER)
    assert view is not None and view["state"] == "unreachable"


def test_the_manifest_asks_for_a_token_and_a_sane_query(fleet: Fleet) -> None:
    assert call(fleet.url, "GET", "/peer/brain/manifest").status == 401
    assert call(fleet.url, "GET", "/peer/brain/manifest?since=nonsense", token=TOKEN).status == 400
    assert call(fleet.url, "GET", "/peer/brain/manifest?after=mem_000000000001", token=TOKEN).status == 400


def test_the_persons_changes_stay_local_and_are_never_a_conflict(fleet: Fleet) -> None:
    """ADR 0039: an edited row is not served; a row deleted, edited or moved here is not filed again
    when a fresh pass offers it, and no conflict is kept. A pulled row names the device it came from."""
    put(fleet.server.memory, "mem_0000000000b1", "kept as said", "2026-01-01T00:00:00Z", "fact")
    put(fleet.server.memory, "mem_0000000000b2", "to be reworded", "2026-01-01T00:00:01Z", "fact")
    put(fleet.server.memory, "mem_0000000000b3", "an exchange", "2026-01-01T00:00:02Z")
    put(fleet.server.memory, "mem_0000000000b4", "to be moved", "2026-01-01T00:00:03Z", "fact")
    fleet.server.memory.edit("", "mem_0000000000b2", "reworded on the server")
    assert call(fleet.url, "GET", "/peer/brain/file?id=mem_0000000000b2", token=TOKEN).status == 404
    assert pull(fleet).pulled == 3
    got = fleet.client.memory.get("mem_0000000000b1")
    assert (got["by"], got["device"]) == ("device", SERVER)

    fleet.client.memory.delete("", "mem_0000000000b1")
    fleet.client.memory.edit("", "mem_0000000000b3", "an exchange, as I recall it")
    space = fleet.client.store.run(
        "INSERT INTO spaces(id, name, brief, apps, hue, created, updated) "
        "VALUES ('spc_0000000000aa', 'P', '', '[]', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
    )
    assert space == 1
    fleet.client.memory.move("", "mem_0000000000b4", "spc_0000000000aa")
    fleet.client.puller.cursors_path.unlink()  # a fresh pairing reads everything again
    fleet.client.puller._cursors.clear()
    again = pull(fleet)
    assert (again.pulled, again.skipped, again.conflicts) == (0, 3, 0)
    assert fleet.client.memory.forgotten("")[0]["id"] == "mem_0000000000b1"
    assert fleet.client.memory.get("mem_0000000000b3")["line"] == "an exchange, as I recall it"
    assert fleet.client.memory.get("mem_0000000000b4")["space_id"] == "spc_0000000000aa"


def test_receive_is_idempotent_and_strict() -> None:
    memory = Memory(Store(":memory:"))
    row = {"id": "mem_0000000000e1", "kind": "fact", "text": "t", "created": "2026-01-01T00:00:00Z"}
    assert memory.receive(row) == "added" and memory.receive(row) == "same"
    assert memory.receive({**row, "text": "other"}) == "differs"
    for bad in (
        {**row, "id": "mem_short"},
        {**row, "id": "ep_0000000000e1"},
        {**row, "kind": "case"},
        {**row, "text": ""},
        {**row, "created": "yesterday"},
    ):
        with pytest.raises(ValueError):
            memory.receive(bad)
    assert memory.counts("") == {"episodes": 0, "facts": 1}


def test_the_status_is_null_until_the_first_pull(fleet: Fleet) -> None:
    assert replicate.memory_view(fleet.client.host, SERVER) is None


def test_stamps_compare_as_this_daemon_writes_them() -> None:
    skewed = datetime(2026, 1, 1, tzinfo=UTC) - timedelta(minutes=10)
    assert replicate._stamp(skewed) == "2025-12-31T23:50:00Z"


def test_the_thread_pulls_at_start_and_on_peer_changed_and_stops_on_close(fleet: Fleet) -> None:
    put(fleet.server.memory, "mem_0000000000f1", "first", "2026-01-01T00:00:00Z")
    puller = fleet.client.puller
    puller.start()

    def wait(done: object) -> None:
        end = time.monotonic() + 10
        while time.monotonic() < end and not done():  # type: ignore[operator]
            time.sleep(0.05)

    wait(lambda: fleet.client.memory.replicable("mem_0000000000f1") is not None)
    assert fleet.client.memory.replicable("mem_0000000000f1") is not None
    put(fleet.server.memory, "mem_0000000000f2", "second", "2026-01-01T00:01:00Z")
    fleet.client.host.publish("peer.changed", peer_id=SERVER)
    wait(lambda: fleet.client.memory.replicable("mem_0000000000f2") is not None)
    assert fleet.client.memory.replicable("mem_0000000000f2") is not None
    puller.close()
    assert puller._thread is not None and not puller._thread.is_alive()


def test_a_look_asked_for_is_taken_at_once_once_and_never_beside_another(
    fleet: Fleet, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Asked many times while a pass runs: one pass follows it, and none runs beside it."""
    import threading

    puller = fleet.client.puller
    running, go, most, passes = threading.Event(), threading.Event(), [0, 0], []
    real = puller.pull

    def slow(*args: str) -> replicate.PassResult:
        most[0] += 1
        most[1] = max(most)
        passes.append(args[0])
        running.set()
        go.wait(10)
        try:
            return real(*args)
        finally:
            most[0] -= 1

    monkeypatch.setattr(puller, "pull", slow)
    puller.start()
    assert running.wait(10)  # the look every start takes
    put(fleet.server.memory, "mem_0000000000f3", "asked for", "2026-01-01T00:02:00Z")
    for _ in range(50):
        puller.look(SERVER)
    puller.look("dev_ffffffffffff")  # one this computer does not pull asks for nothing
    go.set()
    end = time.monotonic() + 10
    while time.monotonic() < end and (len(passes) < 2 or puller._asked or most[0]):
        time.sleep(0.02)
    puller.close()
    assert passes == [SERVER, SERVER] and most[1] == 1 and not puller._asked
    assert fleet.client.memory.replicable("mem_0000000000f3") is not None


def test_a_look_is_asked_for_over_the_wire_with_the_memory_grant(fleet: Fleet) -> None:
    from athena.peer.client import call

    server = fleet.server.host
    assert server.bound is not None
    url = f"http://127.0.0.1:{server.bound[1]}"
    server.registry.admit(
        "dev_dddddddddddd", name="N", kind="pc", grants=["chat"], token="tok-chat-only", expires_days=None
    )
    server.registry.admit(
        "dev_eeeeeeeeeeee", name="M", kind="pc", grants=["memory"], token="tok-memory-ok", expires_days=None
    )
    assert call(url, "POST", "/peer/brain/look", {}, token="tok-chat-only").status == 403
    assert fleet.server.puller._asked == set()
    for _ in range(3):
        assert call(url, "POST", "/peer/brain/look", {}, token="tok-memory-ok").status == 200
    assert fleet.server.puller._asked == {"dev_eeeeeeeeeeee"}
    fleet.server.puller.looks()  # it holds no key for that one: nothing to pull, and nothing waits on
    assert fleet.server.puller._asked == set()
