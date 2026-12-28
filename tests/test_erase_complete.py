"""ADR 0058: completeness guards. Erasing a project leaves its id in no row of any table: a table with a
`space_id` is emptied of the project's rows, or keeps them under no project for a reason named here.
And every table is either carried by an export or kept out of it by name. A table added later must
take a side in both, or these fail."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

from athena.app import Daemon
from athena.export import _MACHINERY, KEPT_OUT, TABLES
from athena.ledger import Ledger
from athena.retention import ERASE
from athena.store import ERASED_SPACE
from memory_kit import holders, word
from old_data_kit import old_database

#: A table whose rows outlive the project they were filed in, and why. Erasing still takes the project's
#: id off each row (ADR 0058); every other table with a `space_id` loses the project's rows.
KEPT_ON_ERASE: dict[str, str] = {
    "ledger": "what each model call cost stays true on the costs page, under no project, no tag or error",
}


def tables(db: sqlite3.Connection) -> list[str]:
    rows = db.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").fetchall()
    return [str(r[0]) for r in rows if not _MACHINERY.match(str(r[0]))]


def columns(db: sqlite3.Connection, table: str) -> list[sqlite3.Row]:
    return db.execute(f"PRAGMA table_info({table})").fetchall()


def with_space(db: sqlite3.Connection) -> list[str]:
    return [t for t in tables(db) if any(c["name"] == "space_id" for c in columns(db, table=t))]


def fill(db: sqlite3.Connection, table: str, space_id: str) -> None:
    """One row in `table` filed in `space_id`, every required column given a value of its type."""
    names: list[str] = []
    values: list[Any] = []
    for c in columns(db, table):
        if c["name"] == "space_id":
            names.append("space_id")
            values.append(space_id)
            continue
        kind = str(c["type"]).upper()
        if (c["notnull"] and c["dflt_value"] is None) or (c["pk"] and "INT" not in kind):
            names.append(c["name"])
            values.append(0 if "INT" in kind else 0.0 if "REAL" in kind else f"{c['name']}-{space_id}")
    marks = ",".join("?" * len(values))
    db.execute(f"INSERT INTO {table}({','.join(names)}) VALUES ({marks})", values)


def test_erasing_a_project_leaves_its_id_in_no_table(daemon: Daemon) -> None:
    gone = daemon.spaces.create({"name": "Erased"})["id"]
    stays = daemon.spaces.create({"name": "Kept"})["id"]
    db = daemon.store.db
    filed = with_space(db)
    assert "memory" in filed and "ledger" in filed  # the list is read from the schema, not written here
    for table in filed:
        for space in (gone, stays):
            fill(db, table, space)
    before = {t: db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in filed}

    daemon.spaces.erase(gone)

    for table in filed:
        held = db.execute(f"SELECT COUNT(*) FROM {table} WHERE space_id = ?", (gone,)).fetchone()[0]
        assert held == 0, (
            f"{table} still holds the erased project's rows: erase them, or name it in KEPT_ON_ERASE"
        )
        kept = db.execute(f"SELECT COUNT(*) FROM {table} WHERE space_id = ?", (stays,)).fetchone()[0]
        assert kept == 1, f"erasing one project took {table} rows of another"
        after = db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        assert after == before[table] - (0 if table in KEPT_ON_ERASE else 1), table


def test_erasing_a_project_takes_the_copy_made_before_an_upgrade_with_it(tmp_path: Path) -> None:
    """ADR NEXT-up: the copy holds the project as it was, and what a way back replaced holds it too."""
    data = old_database(tmp_path / "data")
    secret = word()
    db = sqlite3.connect(data / "athena.db")
    db.execute("UPDATE memory SET text = text || ? WHERE kind = 'fact'", (secret,))
    db.commit()
    db.close()
    daemon = Daemon.open(data)
    (data / "copies" / "athena-replaced-2026-12-28-1.db").write_text(secret, encoding="utf-8")
    assert any(h.startswith("copies/athena-v0-") for h in holders(data, secret))
    for space in daemon.spaces.list():
        assert "left" not in daemon.spaces.erase(space["id"])
        assert not (data / "copies").exists()  # at the first of them
    assert holders(data, secret) == []
    daemon.store.close()


def test_the_ledger_keeps_the_cost_under_no_project(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Album"})["id"]
    ledger = Ledger(daemon.store)
    ledger.record(
        surface="report",
        space_id=space,
        engine="muse",
        model="m",
        latency_ms=900,
        ok=False,
        input_tokens=1200,
        output_tokens=300,
        cost_usd=0.0042,
        cost_estimated=True,
        error="the engine stopped: the album's brief was too long",
        tag="layout:asked:0123456789abcdef",
    )
    total = ledger.page(10)["totals"]
    daemon.spaces.erase(space)
    after = ledger.page(10)
    assert after["totals"] == total  # what was spent stays true
    row = after["rows"][0]
    assert row["space_id"] == ERASED_SPACE  # under no project, and not core's
    assert "error" not in row and "tag" not in row  # nothing said about the project
    assert (row["input_tokens"], row["output_tokens"], row["cost_usd"]) == (1200, 300, 0.0042)
    assert ledger.page(10, space)["rows"] == []


def test_the_retention_statement_says_what_erasing_keeps() -> None:
    assert "costs" in ERASE and "ids" in ERASE


def test_every_table_is_carried_by_an_export_or_kept_out_by_name(daemon: Daemon) -> None:
    unnamed = [
        t for t in tables(daemon.store.db) if t not in TABLES and t not in KEPT_OUT and t != "settings"
    ]
    assert unnamed == [], "name each table in export.TABLES or export.KEPT_OUT, with why"
    assert set(KEPT_ON_ERASE) <= set(TABLES)  # what outlives a project leaves with the person's data
