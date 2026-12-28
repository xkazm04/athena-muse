"""Nobody's data is lost by an upgrade (ADR 0174): a copy first, every step in one transaction, newer data
refused before anything is written, and a way back. The old data is de0b5e6f's own (`old_data_kit`)."""

from __future__ import annotations

import json
import re
import shutil
import sqlite3
from collections.abc import Callable
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from typing import NamedTuple

import pytest

import quick
from athena import copies, server, store
from athena.app import Daemon
from athena.codes import english
from athena.copies import Unopened
from athena.replay.__main__ import main as replay
from athena.store import NAMES, PAGE_TABLES, SCHEMA_VERSION, Store
from old_data_kit import OLD_SQL, old_database, rows
from store_kit import fill

Step = Callable[[sqlite3.Connection], None]


@pytest.fixture
def old(tmp_path: Path) -> Path:
    return old_database(tmp_path / "data")


def with_steps(monkeypatch: pytest.MonkeyPatch, *more: Step) -> None:
    """An Athena that has these steps too."""
    monkeypatch.setattr(store, "STEPS", (*store.STEPS, *more))
    monkeypatch.setattr(store, "SCHEMA_VERSION", len(store.STEPS))


def louder(db: sqlite3.Connection) -> None:
    """Every project's name in capitals."""
    db.execute("UPDATE spaces SET name = upper(name)")


def copied(data: Path) -> list[str]:
    return sorted(p.name for p in (data / "copies").glob("*"))


def held(data: Path) -> dict[str, bytes]:
    """Every file of the folder, byte for byte. A log's index is SQLite's own and says nothing."""
    files = (p for p in data.rglob("*") if p.is_file() and not p.name.endswith("-shm"))
    return {p.relative_to(data).as_posix(): p.read_bytes() for p in files}


def test_old_data_is_brought_up_to_date_and_holds_the_same_with_a_copy_of_it_as_it_was(old: Path) -> None:
    before = rows(old / "athena.db")
    assert {t: len(before[t]) for t in ("spaces", "memory", "turns", "settings", "ledger")} == {
        "spaces": 2,
        "memory": 5,
        "turns": 6,
        "settings": 3,
        "ledger": 3,
    }
    daemon = Daemon.open(old)
    assert {s["name"] for s in daemon.spaces.list()} == {"Garden (simulated)", "Choir (simulated)"}
    assert daemon.settings.locale()["locale"] == "ar" and daemon.settings.look()["theme"] == "dark"
    garden = daemon.active_space()
    assert [m["line"] for m in daemon.memory.recall(garden, "tap shed")] == ["The tap is behind the shed"]
    assert daemon.memory.forgotten(garden)[0]["line"] == "The hose leaks"  # and can still be taken back
    daemon.store.close()

    after = rows(old / "athena.db")
    for table, kept in before.items():
        if table != "meta":
            assert [{c: r[c] for c in was} for r, was in zip(after[table], kept, strict=True)] == kept, table
    (copy,) = copied(old)
    assert re.fullmatch(r"athena-v0-\d{4}-\d\d-\d\d\.db", copy)
    assert rows(old / "copies" / copy) == before  # what de0b5e6f itself opens again: the same tables, no more


def test_an_upgraded_database_has_the_columns_of_a_new_one(old: Path, tmp_path: Path) -> None:
    """A column written only into the `CREATE TABLE` of a table that has shipped reaches no old data."""

    def shape(db: Store) -> dict[str, set[str]]:
        tables = [r[0] for r in db.query("SELECT name FROM sqlite_master WHERE type = 'table'")]
        out = {t: {r["name"] for r in db.query(f"PRAGMA table_info({t})")} for t in tables}
        db.close()
        return out

    upgraded, new = shape(Store(old / "athena.db")), shape(Store(tmp_path / "new.db"))
    assert {t: upgraded[t] for t in new} == new


def test_no_name_is_taken_out_without_a_step() -> None:
    """Data remembers the names of the Athena that used it last. One taken out of the lists alone reads as a
    newer Athena's and locks the person out: a step in `STEPS` that drops it goes with it."""
    was = set(re.findall(r"^CREATE TABLE (\w+)", OLD_SQL.read_text(encoding="utf-8"), re.MULTILINE))
    assert was and (was <= NAMES or SCHEMA_VERSION > 1)


def test_the_copy_holds_what_only_the_log_held(old: Path) -> None:
    writer = sqlite3.connect(old / "athena.db", isolation_level=None)
    writer.execute("PRAGMA wal_autocheckpoint=0")
    writer.execute("INSERT INTO settings(key, value) VALUES ('said', 'last')")
    crashed = old.parent / "crashed"
    crashed.mkdir()
    for name in ("athena.db", "athena.db-wal"):  # as a crash leaves them
        shutil.copyfile(old / name, crashed / name)
    writer.close()
    Store(crashed / "athena.db").close()
    (copy,) = copied(crashed)
    assert {"key": "said", "value": "last"} in rows(crashed / "copies" / copy)["settings"]


def test_a_new_folder_and_a_start_with_nothing_to_do_make_no_copy(tmp_path: Path) -> None:
    for _ in range(2):
        Daemon.open(tmp_path).store.close()
    assert not (tmp_path / "copies").exists()


def test_a_table_or_a_column_that_is_missing_is_added_after_a_copy_with_no_number_changed(old: Path) -> None:
    Store(old / "athena.db").close()
    shutil.rmtree(old / "copies")
    with closing(sqlite3.connect(old / "athena.db")) as db:
        db.execute("DROP TABLE lab_rounds")
        db.execute("ALTER TABLE spaces DROP COLUMN character")
        db.commit()
    found = Store(old / "athena.db")
    assert found.query("SELECT COUNT(*) FROM lab_rounds")[0][0] == 0
    assert [r["character"] for r in found.query("SELECT character FROM spaces")] == [None, None]
    found.close()
    assert [n[:10] for n in copied(old)] == [f"athena-v{SCHEMA_VERSION}-"]


def test_the_tables_of_a_page_of_her_own_reach_older_data_and_are_in_the_next_copy(old: Path) -> None:
    """Wave 1's tables, by name: they came by their lines in `_TABLES` alone."""
    pages = (
        "own_sets",
        "own_kinds",
        "own_values",
        "own_figures",
        "own_lists",
        "pages",
        "page_changes",
        "fills",
        "page_visits",
        "page_runs",
        "page_boxes",
    )
    assert pages == PAGE_TABLES and set(pages) <= NAMES
    Store(old / "athena.db").close()
    with closing(sqlite3.connect(old / "athena.db")) as db:  # an Athena that counts, from before wave 1
        for table in pages:
            db.execute(f"DROP TABLE {table}")
        db.execute("UPDATE meta SET value = ? WHERE key = 'names'", (json.dumps(sorted(NAMES - set(pages))),))
        db.commit()
    added = Store(old / "athena.db")
    (copy,) = copied(old)
    assert copy.startswith("athena-v1-") and not set(pages) & set(rows(old / "copies" / copy))
    for table in pages:
        assert added.query(f"SELECT 1 FROM {table}") == []
        fill(added.db, table, "spc_page")
    added.db.execute("DROP TABLE lab_rounds")  # something is missing again: the next copy
    added.close()
    before = rows(old / "athena.db")
    Store(old / "athena.db").close()
    (copy,) = copied(old)
    held_there, after = rows(old / "copies" / copy), rows(old / "athena.db")
    for table in pages:
        assert len(held_there[table]) == 1 and held_there[table] == before[table] == after[table], table


def test_forgetting_a_source_takes_the_copy_with_it(old: Path) -> None:
    daemon = Daemon.open(old)
    space = daemon.active_space()
    daemon.records.put(
        space, "note", {"title": "Mill", "text": "Closed"}, "person", origin={"kind": "file", "ref": "fil_1"}
    )
    assert daemon.records.forget_source(space, {"kind": "file", "ref": "fil_2"}) == 0
    assert (old / "copies").exists()  # nothing went, so nothing is owed
    assert daemon.records.forget_source(space, {"kind": "file", "ref": "fil_1"}) == 1
    assert not (old / "copies").exists()
    daemon.store.close()


def test_the_steps_run_in_order_once_and_the_newest_copy_is_the_one_kept(
    old: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    Store(old / "athena.db").close()
    ran: list[str] = []

    def second(db: sqlite3.Connection) -> None:
        ran.append("second")
        louder(db)

    def third(db: sqlite3.Connection) -> None:
        ran.append("third")
        db.execute("UPDATE spaces SET name = name || '!'")

    with_steps(monkeypatch, second, third)
    for _ in range(2):
        found = Store(old / "athena.db")
        assert {r["name"] for r in found.query("SELECT name FROM spaces")} == {
            "GARDEN (SIMULATED)!",
            "CHOIR (SIMULATED)!",
        }
        found.close()
    assert ran == ["second", "third"]
    assert [n[:10] for n in copied(old)] == ["athena-v1-"]
    found = Store(":memory:")  # new data has every step behind it
    assert found.query("PRAGMA user_version")[0][0] == 3
    found.close()


def test_a_step_that_breaks_in_the_middle_leaves_the_data_as_it_was(
    old: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    before = rows(old / "athena.db")

    def breaks(db: sqlite3.Connection) -> None:
        """Half of the projects, then nothing."""
        db.execute("UPDATE spaces SET name = 'lost' WHERE hue = 30")
        db.execute("DROP TABLE memory_marks")
        raise RuntimeError("the disk went away")

    with monkeypatch.context() as broken:
        with_steps(broken, louder, breaks)
        with pytest.raises(Unopened) as refused:
            Store(old / "athena.db")
    (copy,) = copied(old)
    assert refused.value.said.code == {"code": "data.step", "values": {"step": 3, "copy": copy}}
    assert "step 3 did not go through" in str(refused.value) and copy in str(refused.value)
    assert rows(old / "athena.db") == before
    Daemon.open(old).store.close()  # and it opens with an Athena whose steps are whole


def test_without_room_for_a_copy_nothing_is_changed(old: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    before = rows(old / "athena.db")

    class Usage(NamedTuple):
        total: int = 0
        used: int = 0
        free: int = 5 * 1024 * 1024

    monkeypatch.setattr(copies.shutil, "disk_usage", lambda _: Usage())
    with pytest.raises(Unopened, match="no room for one: it needs 65 MB, and 5 MB are free"):
        Store(old / "athena.db")
    assert copied(old) == [] and rows(old / "athena.db") == before


def test_a_copy_that_does_not_hold_stops_the_upgrade(old: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    before = rows(old / "athena.db")
    counts = copies._counts
    seen: list[int] = []

    def short(db: sqlite3.Connection) -> dict[str, int]:
        seen.append(1)
        found = counts(db)
        return {**found, "turns": found["turns"] - 1} if len(seen) == 1 else found  # the copy's, read first

    monkeypatch.setattr(copies, "_counts", short)
    with pytest.raises(Unopened) as refused:
        Store(old / "athena.db")
    assert refused.value.said.code["code"] == "data.copy_bad"
    assert copied(old) == [] and rows(old / "athena.db") == before


# --- newer data -------------------------------------------------------------------------------------------


def newer_version(db: sqlite3.Connection) -> None:
    db.execute(f"PRAGMA user_version = {SCHEMA_VERSION + 1}")


def newer_table(db: sqlite3.Connection) -> None:
    """An Athena of the same version with one more table: no number was changed for it."""
    names = json.dumps(sorted({*NAMES, "tomorrow"}))
    db.execute("UPDATE meta SET value = ? WHERE key = 'names'", (names,))


@pytest.mark.parametrize("newer", [newer_version, newer_table])
@pytest.mark.parametrize("copy", [True, False])
def test_data_a_newer_athena_used_is_refused_and_not_one_byte_is_written(
    old: Path, newer: Step, copy: bool, capsys: pytest.CaptureFixture[str]
) -> None:
    Daemon.open(old).store.close()
    if not copy:
        shutil.rmtree(old / "copies")
    with closing(sqlite3.connect(old / "athena.db")) as db:
        newer(db)
        db.commit()
    before = held(old)
    for opened in (Daemon.open, lambda data: Daemon.open(data, reading=True)):
        with pytest.raises(
            Unopened, match=r"last used by a newer Athena \(version \d+\.\d+\)\. Start that"
        ) as e:
            opened(old)
        assert e.value.said.code["code"] == ("data.newer_copy" if copy else "data.newer")
        assert held(old) == before
    capsys.readouterr()
    with pytest.raises(SystemExit) as ended:
        server.main(["--data", str(old), "--no-peer"])
    assert ended.value.code == 3
    line = capsys.readouterr().err.strip()
    assert len(line) < 300  # the shell cuts a line there (daemon.rs, LINE_KEEP)
    assert english(json.loads(line.removeprefix(copies.REFUSED))) == str(e.value)
    assert replay([str(old), "spc_x", "--examples"]) == 2
    assert "newer Athena" in capsys.readouterr().err
    assert held(old) == before


def test_what_only_the_log_says_is_heard_too(old: Path) -> None:
    Store(old / "athena.db").close()
    writer = sqlite3.connect(old / "athena.db", isolation_level=None)
    writer.execute("PRAGMA wal_autocheckpoint=0")
    newer_version(writer)
    before = held(old)
    with pytest.raises(Unopened):
        Store(old / "athena.db")
    assert held(old) == before
    writer.close()


def test_a_table_a_later_step_took_out_is_no_sign_of_a_newer_athena(
    old: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    Store(old / "athena.db").close()
    with closing(sqlite3.connect(old / "athena.db")) as db:
        db.execute("CREATE TABLE yesterday (id TEXT)")
        names = json.dumps(sorted({*NAMES, "yesterday"}))
        db.execute("UPDATE meta SET value = ? WHERE key = 'names'", (names,))
        db.commit()
    with_steps(monkeypatch, forget_yesterday)
    for _ in range(2):
        found = Store(old / "athena.db")
        assert found.query("SELECT 1 FROM sqlite_master WHERE name = 'yesterday'") == []
        found.close()


def forget_yesterday(db: sqlite3.Connection) -> None:
    db.execute("DROP TABLE IF EXISTS yesterday")


# --- how long the copy stays ------------------------------------------------------------------------------


def test_the_copy_goes_after_enough_starts_and_enough_days(
    old: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    today = date(2026, 12, 28)
    monkeypatch.setattr(copies, "_today", lambda: today)
    monkeypatch.setattr(copies, "KEEP_STARTS", 3)

    def start() -> bool:
        Daemon.open(old).store.close()
        return (old / "copies").exists()

    assert [start() for _ in range(5)] == [True] * 5  # enough starts, on one day
    today += timedelta(days=copies.KEEP_DAYS - 1)
    assert start()
    today += timedelta(days=1)
    assert not start()
    assert not start()


def test_days_alone_do_not_take_the_copy(old: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    today = date(2026, 12, 28)
    monkeypatch.setattr(copies, "_today", lambda: today)
    Daemon.open(old).store.close()
    today += timedelta(days=400)
    Daemon.open(old).store.close()
    assert copied(old) == ["athena-v0-2026-12-28.db"]


def test_a_copy_another_program_holds_is_said_to_be_left_and_goes_at_the_next_start(
    old: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon = Daemon.open(old)
    unlink = Path.unlink

    def busy(self: Path, missing_ok: bool = False) -> None:
        if self.parent.name == "copies":
            raise PermissionError("held open")
        unlink(self, missing_ok=missing_ok)

    with monkeypatch.context() as while_held:
        while_held.setattr(Path, "unlink", busy)
        assert daemon.spaces.erase(daemon.active_space())["left"] is True
    daemon.store.close()
    assert len(copied(old)) == 1
    Daemon.open(old).store.close()
    assert not (old / "copies").exists() and not (old / copies.OWED).exists()


# --- the way back -----------------------------------------------------------------------------------------


def test_going_back_says_first_does_it_on_yes_and_keeps_what_it_replaces(
    old: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    was = rows(old / "athena.db")
    daemon = Daemon.open(old)
    daemon.settings.set("since", "then")
    daemon.store.close()
    newest = rows(old / "athena.db")
    (copy,) = copied(old)

    before = held(old)
    assert copies.main(["restore", str(old)]) == 0
    said = capsys.readouterr().out
    assert copy in said and "add --yes" in said and held(old) == before

    assert copies.main(["restore", str(old), "--yes"]) == 0
    assert rows(old / "athena.db") == was
    (replaced,) = [n for n in copied(old) if n != copy]
    assert replaced in capsys.readouterr().out
    assert rows(old / "copies" / replaced) == newest

    Daemon.open(old).store.close()  # a newer Athena brings it up to date again, and keeps what was replaced
    assert replaced in copied(old) and copy in copied(old)


def test_going_back_waits_until_athena_is_closed(old: Path, capsys: pytest.CaptureFixture[str]) -> None:
    daemon = Daemon.open(old)
    names = copied(old)
    assert copies.main(["restore", str(old), "--yes"]) == 1
    assert "Close her first" in capsys.readouterr().out
    assert copied(old) == names and daemon.spaces.list()
    daemon.store.close()


def test_going_back_from_a_database_that_does_not_read(old: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sqlite3, "connect", quick._connect)  # the tests' own leaves such a file open
    was = rows(old / "athena.db")
    Daemon.open(old).store.close()
    (old / "athena.db").write_bytes(b"not a database at all" * 100)
    (old / "athena.db-wal").write_bytes(b"nor its log")  # beside the copy it would be read into it
    assert copies.main(["restore", str(old), "--yes"]) == 0
    assert rows(old / "athena.db") == was


def test_going_back_without_a_copy_changes_nothing(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    Daemon.open(tmp_path).store.close()
    before = held(tmp_path)
    assert copies.main(["restore", str(tmp_path), "--yes"]) == 1
    assert "There is no copy" in capsys.readouterr().out and held(tmp_path) == before
    assert copies.main(["restore", str(tmp_path / "nowhere")]) == 2
