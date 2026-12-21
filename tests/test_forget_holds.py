"""ADR 0058: forget holds. A deletion marker is never lost to an edit that changed nothing, and a core
fact moved into a project and erased with it cannot be offered back to core by a paired device. Each
case here failed before the fix (see the ADR)."""

from __future__ import annotations

from athena.app import Daemon
from athena.memory import LOCAL, memory_sha

PEER = "dev_bbbbbbbbbbbb"


def marks(daemon: Daemon, mem_id: str) -> list[dict[str, str]]:
    return [dict(r) for r in daemon.store.query("SELECT * FROM memory_marks WHERE id = ?", (mem_id,))]


def offered(daemon: Daemon, mem_id: str, text: str) -> str:
    """A paired device offers its copy of a core fact (`receive`, as a pull files it)."""
    row = {"id": mem_id, "kind": "fact", "text": text, "created": "2026-12-01T10:00:00Z"}
    return daemon.memory.receive(row, peer_id=PEER)


def test_an_edit_to_the_same_words_changes_nothing(daemon: Daemon) -> None:
    fact = daemon.memory.add("", "Ada takes her coffee black")
    same = daemon.memory.edit("", fact["id"], "  Ada takes her coffee black ")  # trimmed: the same words
    assert "edited" not in same  # not stamped: it is still the row a paired device holds
    assert daemon.memory.replicable(fact["id"]) is not None
    assert marks(daemon, fact["id"]) == []


def test_a_delete_after_an_edit_to_the_same_words_still_reaches_paired_devices(daemon: Daemon) -> None:
    control = daemon.memory.add("", "the studio is on the third floor")
    daemon.memory.delete("", control["id"])
    assert len(marks(daemon, control["id"])) == 1

    fact = daemon.memory.add("", "Ada takes her coffee black")
    daemon.memory.edit("", fact["id"], "Ada takes her coffee black")
    daemon.memory.delete("", fact["id"])
    got = marks(daemon, fact["id"])
    assert len(got) == 1 and got[0]["why"] == "deleted"
    assert got[0]["sha256"] == memory_sha("Ada takes her coffee black")


def test_a_row_stamped_edited_without_a_marker_is_marked_when_deleted(daemon: Daemon) -> None:
    # A database written before the fix: an edit to the same words stamped `edited` and marked nothing.
    fact = daemon.memory.add("", "the invoice goes to Lumen")
    daemon.store.run("UPDATE memory SET edited = '2026-12-01T10:00:00Z' WHERE id = ?", (fact["id"],))
    daemon.memory.delete("", fact["id"])
    got = marks(daemon, fact["id"])
    assert len(got) == 1 and got[0]["sha256"] == memory_sha("the invoice goes to Lumen")


def test_a_real_correction_then_a_delete_keeps_the_one_marker_for_the_old_words(daemon: Daemon) -> None:
    fact = daemon.memory.add("", "Ada takes her coffee black")
    daemon.memory.edit("", fact["id"], "Ada takes her coffee with milk")
    daemon.memory.delete("", fact["id"])
    got = marks(daemon, fact["id"])
    assert len(got) == 1 and got[0]["why"] == "corrected"  # the words a paired device holds
    assert got[0]["sha256"] == memory_sha("Ada takes her coffee black")


def test_a_core_fact_moved_into_a_project_and_erased_is_not_offered_back(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    assert offered(daemon, "mem_0000000000f1", "the client's home address") == "added"
    daemon.memory.move("", "mem_0000000000f1", space)
    assert daemon.store.query("SELECT 1 FROM memory_marks") == []  # a move leaves the remote copy alone
    daemon.spaces.erase(space)
    assert offered(daemon, "mem_0000000000f1", "the client's home address") == LOCAL
    assert daemon.store.query("SELECT 1 FROM memory WHERE id = 'mem_0000000000f1'") == []


def test_a_moved_fact_deleted_in_its_project_and_erased_before_the_sweep_is_not_offered_back(
    daemon: Daemon,
) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    assert offered(daemon, "mem_0000000000f2", "a private number") == "added"
    daemon.memory.move("", "mem_0000000000f2", space)
    daemon.memory.delete(space, "mem_0000000000f2")  # in the project's trash
    daemon.spaces.erase(space)
    assert offered(daemon, "mem_0000000000f2", "a private number") == LOCAL


def test_erasing_keeps_ids_only_and_no_project(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    fact = daemon.memory.add(space, "the master goes out on Friday")
    said = daemon.memory.append_episode(space, "Person: when?\nAthena: Friday")
    daemon.spaces.erase(space)
    gone = [dict(r) for r in daemon.store.query("SELECT * FROM memory_gone")]
    assert [g["id"] for g in gone] == [fact["id"]]  # a fact may have come from core; an exchange never did
    assert set(gone[0]) == {"id", "gone"}  # no words, no project
    assert said["id"] not in {g["id"] for g in gone}
