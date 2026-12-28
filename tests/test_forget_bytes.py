"""ADR 0058: deleted words actually go. After a delete, the undo window and a sweep, the words are in no
byte under the data folder: not in `athena.db` (secure_delete, FTS5 secure-delete), not in its log (a
checkpoint that empties it) and not in a replication conflict kept aside (the file goes with its id).
The sweep runs on the hourly timer and on waking, without a restart."""

from __future__ import annotations

import asyncio
import json
import sqlite3
import threading
from datetime import timedelta
from pathlib import Path

import pytest

from athena import server
from athena.app import Daemon
from athena.contracts import MEMORY_UNDO_S, RecordOrigin
from athena.develop import history, sign, view
from athena.engine import Engine
from athena.memory import Swept
from athena.peer.replicate import CONFLICTS_DIRNAME
from athena.report.forget import forget_source
from athena.routines import host
from athena.store import FTS_SECURE_DELETE, Store
from memory_kit import T0, Clock, holders, later, word
from old_data_kit import old_database

PEER = "dev_bbbbbbbbbbbb"


def conflict(data_dir: Path, mem_id: str, theirs: str) -> list[Path]:
    """What a pull keeps aside for `mem_id` (peer/replicate.py): the peer's copy with its words, and
    a withdrawal of other words; and a temporary file a crash could leave beside them."""
    kept = data_dir / "peer" / CONFLICTS_DIRNAME
    kept.mkdir(parents=True, exist_ok=True)
    row = {"id": mem_id, "kind": "fact", "text": theirs, "created": "2026-12-01T10:00:00Z"}
    files = [
        kept / f"{mem_id}.{PEER}.json",
        kept / f"{mem_id}.withdrawn.{PEER}.json",
        kept / f".{mem_id}.{PEER}.json.0123456789ab.tmp",
    ]
    files[0].write_text(json.dumps(row), encoding="utf-8")
    files[1].write_text(json.dumps({**row, "withdrawn": "deleted", "text": None}), encoding="utf-8")
    files[2].write_text(json.dumps(row), encoding="utf-8")
    return files


@pytest.fixture
def opened(tmp_path: Path) -> Daemon:
    daemon = Daemon.open(tmp_path)
    daemon.memory._now = Clock()
    return daemon


def test_a_deleted_memory_leaves_no_byte_after_its_undo_window_and_a_sweep(
    opened: Daemon, tmp_path: Path
) -> None:
    secret, other = word(), word()
    fact = opened.memory.add("", f"the safe code is {secret}")
    kept = opened.memory.add("", f"the studio code is {other}")
    conflict(tmp_path, fact["id"], f"their copy says {secret}")
    stays = conflict(tmp_path, kept["id"], f"their copy says {other}")
    before = set(holders(tmp_path, secret))
    assert {"athena.db-wal", f"peer/{CONFLICTS_DIRNAME}/{fact['id']}.{PEER}.json"} <= before

    opened.memory.delete("", fact["id"])
    host.sweep(opened)  # inside the undo window: restorable, so nothing goes yet
    assert f"peer/{CONFLICTS_DIRNAME}/{fact['id']}.{PEER}.json" in holders(tmp_path, secret)

    later(opened, timedelta(seconds=MEMORY_UNDO_S + 1))
    swept = host.sweep(opened)
    assert swept.trash == 1
    assert holders(tmp_path, secret) == []
    assert all(p.exists() for p in stays)  # a conflict for a memory still held stays for the person
    assert opened.memory.recall("", "studio code")  # the rest reads as before
    opened.store.close()


def test_a_memory_forgotten_for_good_takes_the_copy_made_before_an_upgrade_with_it(tmp_path: Path) -> None:
    daemon = Daemon.open(old_database(tmp_path / "data"))
    daemon.memory._now = Clock()
    data = tmp_path / "data"
    words = "The tap is behind the shed"
    (fact,) = daemon.store.query("SELECT id, space_id FROM memory WHERE text = ?", (words,))
    daemon.memory.delete(fact["space_id"], fact["id"])
    daemon.memory.sweep()
    assert (data / "copies").is_dir()  # inside the undo window the words are still the person's to take back
    later(daemon, timedelta(seconds=MEMORY_UNDO_S + 1))
    assert daemon.memory.sweep().trash == 1
    assert holders(data, words) == []
    assert not (data / "copies").exists()
    daemon.store.close()


FILE: RecordOrigin = {"kind": "file", "ref": "fil_1"}


def with_a_note(data: Path) -> tuple[Daemon, str, str]:
    """An upgraded data folder with its copy, and a project whose note came from a file."""
    daemon = Daemon.open(old_database(data))
    space = daemon.spaces.create({"name": "Mill"})["id"]
    secret = word()
    daemon.records.put(space, "note", {"title": "Mill", "text": f"it says {secret}"}, "person", origin=FILE)
    (copy,) = (data / "copies").glob("athena-*.db")
    with copy.open("ab") as held:  # as if the note had been there before the upgrade
        held.write(secret.encode())
    return daemon, space, secret


def test_a_forgotten_source_leaves_no_byte_at_once(tmp_path: Path) -> None:
    daemon, space, secret = with_a_note(tmp_path)
    assert "athena.db-wal" in holders(tmp_path, secret) and len(holders(tmp_path, secret)) >= 2
    assert forget_source(daemon, space, {"origin": FILE})["revisions"] == 1
    assert holders(tmp_path, secret) == []
    daemon.store.close()
    assert holders(tmp_path, secret) == []


def test_a_source_forgotten_inside_a_transaction_costs_no_copy_until_it_is_committed(tmp_path: Path) -> None:
    daemon, space, secret = with_a_note(tmp_path)
    before = holders(tmp_path, secret)
    with pytest.raises(RuntimeError), daemon.store.tx():
        forget_source(daemon, space, {"origin": FILE})
        raise RuntimeError("the signature failed")
    assert holders(tmp_path, secret) == before  # the note is back, and the copy never went
    with daemon.store.tx():
        forget_source(daemon, space, {"origin": FILE})
    daemon.store.gone_for_good()
    assert holders(tmp_path, secret) == []
    daemon.store.close()


def test_what_closing_a_project_removes_leaves_no_byte(tmp_path: Path) -> None:
    daemon, space, _secret = with_a_note(tmp_path)
    daemon.spaces.set_phase(space, "delivered")
    copied: RecordOrigin = {"kind": "connector", "ref": "gmail"}
    mail = word()
    daemon.records.put(space, "note", {"title": "Mail", "text": f"it says {mail}"}, "athena", origin=copied)
    rev = view.build(history.gather(daemon, space))["rev"]
    sign.apply(daemon, space, {"path": "close", "rev": rev})
    assert holders(tmp_path, mail) == []
    assert not (tmp_path / "copies").exists()
    daemon.store.close()


def test_an_exchange_past_retention_leaves_no_byte(opened: Daemon, tmp_path: Path) -> None:
    secret = word()
    said = opened.memory.append_episode("", f"Person: the pin?\nAthena: it is {secret}")
    opened.store.run("UPDATE memory SET created = '2026-11-01T00:00:00Z' WHERE id = ?", (said["id"],))
    conflict(tmp_path, said["id"], f"their copy says {secret}")
    opened.settings.set_memory({"episode_days": 7})
    assert host.sweep(opened).episodes == 1
    assert holders(tmp_path, secret) == []
    opened.store.close()


def test_an_erased_project_leaves_no_byte_at_once(opened: Daemon, tmp_path: Path) -> None:
    secret = word()
    space = opened.spaces.create({"name": "Album"})["id"]
    opened.memory.add(space, f"the client's number is {secret}")
    moved = opened.memory.add("", f"core said {secret}")
    opened.memory.move("", moved["id"], space)
    conflict(tmp_path, moved["id"], f"their copy says {secret}")
    opened.conversation.append(space, "person", f"remember {secret}")
    opened.spaces.erase(space)
    assert holders(tmp_path, secret) == []
    opened.store.close()


def test_the_store_turns_on_secure_delete_and_the_index_follows(tmp_path: Path) -> None:
    store = Store(tmp_path / "athena.db")
    assert store.query("PRAGMA secure_delete")[0][0] == 1
    assert sqlite3.sqlite_version_info >= FTS_SECURE_DELETE  # this machine's SQLite, measured
    on = store.query("SELECT v FROM memory_fts_config WHERE k = 'secure-delete'")
    assert on and on[0][0] == 1
    store.close()


def test_an_older_sqlite_keeps_the_index_as_it_was(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sqlite3, "sqlite_version_info", (3, 41, 2))
    store = Store(":memory:")
    assert store.fts
    assert store.query("SELECT v FROM memory_fts_config WHERE k = 'secure-delete'") == []
    assert store.query("PRAGMA secure_delete")[0][0] == 1
    store.close()


def test_a_checkpoint_waits_for_the_transaction_and_an_in_memory_store_has_no_log(tmp_path: Path) -> None:
    store = Store(tmp_path / "athena.db")
    with store.tx():
        assert store.checkpoint() is False  # never inside a transaction
    assert store.checkpoint() is True
    assert (tmp_path / "athena.db-wal").stat().st_size == 0
    store.close()
    assert Store(":memory:").checkpoint() is False


class NoEngine:
    def __call__(self, space_id: str = "") -> Engine:
        raise AssertionError("no routine runs here")


def test_the_hourly_timer_and_the_next_tick_leave_no_byte_without_a_restart(
    opened: Daemon, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    secret = word()
    fact = opened.memory.add("", f"the safe code is {secret}")
    conflict(tmp_path, fact["id"], f"their copy says {secret}")
    opened.memory.delete("", fact["id"])
    later(opened, timedelta(seconds=MEMORY_UNDO_S + 1))
    swept = threading.Event()
    sweep = opened.memory.sweep

    def watched() -> Swept:
        done = sweep()
        swept.set()  # after the sweep's checkpoint, so the files are read once it has finished
        return done

    monkeypatch.setattr(opened.memory, "sweep", watched)

    async def main() -> None:
        task = asyncio.create_task(server.sweep_memory(opened, every_s=0.01))
        await asyncio.to_thread(swept.wait, 10)
        task.cancel()

    asyncio.run(main())
    assert swept.is_set()
    assert holders(tmp_path, secret) == [f"peer/{CONFLICTS_DIRNAME}/{n}" for n in conflict_names(fact["id"])]
    host.Host(opened, NoEngine()).tick()  # the routine host's next tick, thirty seconds at most
    assert holders(tmp_path, secret) == []
    opened.store.close()


def conflict_names(mem_id: str) -> list[str]:
    """The conflict files holding the words (the withdrawal names none), as `holders` sorts them."""
    return sorted([f".{mem_id}.{PEER}.json.0123456789ab.tmp", f"{mem_id}.{PEER}.json"])


def test_waking_sweeps(opened: Daemon, tmp_path: Path) -> None:
    secret = word()
    fact = opened.memory.add("", f"the safe code is {secret}")
    conflict(tmp_path, fact["id"], f"their copy says {secret}")
    opened.memory.delete("", fact["id"])
    later(opened, timedelta(seconds=MEMORY_UNDO_S + 1))
    running = host.Host(opened, NoEngine())
    running.woke(T0, T0 + timedelta(hours=9), "slept")
    assert opened.store.query("SELECT COUNT(*) FROM memory_trash")[0][0] == 0
    assert holders(tmp_path, secret) == []
    opened.store.close()


def test_a_tick_drops_the_conflicts_of_a_memory_held_nowhere(opened: Daemon, tmp_path: Path) -> None:
    secret = word()
    fact = opened.memory.add("", f"the safe code is {secret}")
    files = conflict(tmp_path, fact["id"], f"their copy says {secret}")
    running = host.Host(opened, NoEngine())
    running.tick()
    assert all(p.exists() for p in files)  # still held here
    opened.memory.delete("", fact["id"])
    running.tick()
    assert all(p.exists() for p in files)  # in the trash: restorable, so the conflict stays
    later(opened, timedelta(seconds=MEMORY_UNDO_S + 1))
    opened.memory.sweep()  # the sweep at start, or on the timer, or after a retention change
    running.tick()
    assert not any(p.exists() for p in files)
    opened.store.close()
