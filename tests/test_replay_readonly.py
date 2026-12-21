"""The command line's `--examples` and `--savings` only read (ADR 0063): they open the data folder read-only,
recover nothing, settle nothing, sweep nothing, and leave every byte of it as it was, whether the app is
closed or still has the folder open."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import cast

import pytest

from athena.app import Daemon
from athena.contracts import Draft
from athena.replay import __main__ as cli
from athena.store import Store
from drafts_kit import agreed_draft
from replay_kit import judge, seed
from report_kit import use_sql_records
from test_replay_savings import history


def folder(root: Path) -> dict[str, bytes | None]:
    """Every file and folder under `root`, with its bytes (None for a folder)."""
    return {
        p.relative_to(root).as_posix(): (p.read_bytes() if p.is_file() else None)
        for p in sorted(root.rglob("*"))
    }


def filled(data: Path) -> tuple[str, str]:
    """A data folder a closed app left: a project's examples, a report's history, and a draft job still
    `running` (the next start would stop it, a write). Answers the examples' project and the report's."""
    home = use_sql_records(Daemon.open(data))
    try:
        space_id = home.spaces.create({"name": "Partnerships"})["id"]
        seed(home, space_id)
        report_id = history(home)
        draft = agreed_draft(home)
        running = {"kind": "write", "state": "running", "started": "2026-11-02T10:00:00Z", "events": 1}
        home.drafts.put(cast("Draft", {**home.drafts.get(draft["id"]), "step": "author", "job": running}))
    finally:
        home.store.close()
    return space_id, report_id


def read(data: Path, *argv: str, capsys: pytest.CaptureFixture[str]) -> str:
    assert cli.main([str(data), *argv]) == 0
    return capsys.readouterr().out


def test_examples_and_savings_change_no_byte_of_a_closed_apps_folder(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    data = tmp_path / "data"
    space_id, report_id = filled(data)
    before = folder(data)
    assert "athena.db" in before and "athena.db-wal" not in before  # the app closed cleanly

    assert read(data, space_id, "--examples", capsys=capsys).count("ex_") == 4
    assert "over 6 record changes" in read(data, report_id, "--savings", capsys=capsys)
    assert folder(data) == before  # nothing written, nothing created beside it, the job not stopped

    again = Daemon.open(data)  # the app's own start still recovers the job: only the command line reads
    try:
        assert any(r["job"] and '"stopped"' in r["job"] for r in again.store.query("SELECT job FROM drafts"))
    finally:
        again.store.close()


def test_examples_and_savings_read_through_the_log_of_an_app_still_open(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    data = tmp_path / "data"
    space_id, _ = filled(data)
    live = Daemon.open(data)  # the app, running: its last writes are in the log, not yet in the file
    try:
        more = live.spaces.create({"name": "Later"})["id"]
        for i in range(3):
            judge(live, more, f"later_{i}")
        before = {name: blob for name, blob in folder(data).items() if not name.endswith("-shm")}
        assert before["athena.db-wal"]

        assert read(data, more, "--examples", capsys=capsys).count("ex_") == 3  # what only the log holds
        assert read(data, space_id, "--examples", capsys=capsys).count("ex_") == 4
        after = {name: blob for name, blob in folder(data).items() if not name.endswith("-shm")}
        # the file and the log are as they were; the shared index beside them is memory the app and its
        # readers share, where a reader sets its read mark (one byte of it, measured)
        assert after == before
    finally:
        live.store.close()


def test_a_reading_store_refuses_every_write(tmp_path: Path) -> None:
    data = tmp_path / "data"
    space_id, _ = filled(data)
    reading = Daemon.open(data, reading=True)
    try:
        with pytest.raises(sqlite3.OperationalError, match="readonly"):
            reading.store.run("DELETE FROM examples WHERE space_id = ?", (space_id,))
        assert len(reading.store.query("SELECT id FROM examples")) == 4
    finally:
        reading.store.close()
    assert not (data / "athena.db-wal").exists()


def test_a_folder_that_cannot_be_read_answers_plainly(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    data = tmp_path / "data"
    data.mkdir()
    (data / "athena.db").write_bytes(b"not a database, " * 64)
    assert cli.main([str(data), "spc_any", "--examples"]) == 2
    said = capsys.readouterr().err
    assert said.startswith("could not read the data folder") and "Traceback" not in said
    assert (data / "athena.db").read_bytes() == b"not a database, " * 64


def test_a_store_opened_to_read_knows_whether_recall_has_its_index(tmp_path: Path) -> None:
    kept = Store(tmp_path / "athena.db")
    fts = kept.fts
    kept.close()
    found = Store.reading(tmp_path / "athena.db")
    try:
        assert found.fts == fts
    finally:
        found.close()
