"""The copy of a data folder's database that is made before an upgrade changes it, and the way back to it
(ADR NEXT-up).

`<data>/copies/athena-v<n>-<day>.db` is the database as the older Athena left it, made with SQLite's own
backup: the log beside the file can hold more than the file. One is kept, the newest, until `KEEP_STARTS`
good starts and `KEEP_DAYS` days have passed. It holds every word the database held, so it goes as soon as
words are erased for good (ADR 0058), and one another program holds open is owed (`erased/copies`) until a
start can remove it.

`python -m athena.store restore <data folder>` puts the copy back."""

from __future__ import annotations

import argparse
import contextlib
import json
import logging
import os
import re
import shutil
import sqlite3
import sys
from contextlib import closing
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from athena.codes import Said, said

log = logging.getLogger(__name__)

DATABASE = "athena.db"
FOLDER = "copies"
#: The order to remove the copies, beside those of `athena.leftovers`.
OWED = Path("erased") / FOLDER
KEEP_STARTS = 20
KEEP_DAYS = 30
#: Free space asked for beyond the copy itself: the upgrade writes too, and a full disk stops everything.
ROOM = 64 * 1024 * 1024
#: The row of `meta` that counts the good starts since the copy was made.
COUNT = "copy"
#: What the shell's window reads off the service's last lines: a phrase it words (`src/lib/daemon.ts`).
REFUSED = "athena-refused:"

_NAME = re.compile(r"athena-v(\d+)-(\d{4}-\d{2}-\d{2})\.db")
#: Rows counted in the copy and in the database: what a person would miss first.
_COUNTED = ("spaces", "memory", "turns", "cards", "records", "settings", "ledger")
#: The recall index is made from `memory` and can be made again: a fault in it does not spoil a copy.
_DERIVED = "memory_fts"


class Unopened(Exception):
    """A data folder that is not opened, in words the window has too. Nothing in the folder was changed."""

    def __init__(self, why: Said) -> None:
        super().__init__(why.text)
        self.said = why

    def line(self) -> str:
        """The one line the shell hands the window. ASCII, so that no console's encoding spoils it."""
        return f"{REFUSED} {json.dumps(self.said.code, separators=(',', ':'))}"


def _today() -> date:
    return datetime.now(UTC).date()


def newest(data: Path) -> Path | None:
    """The newest whole copy in a data folder."""
    found = [p for p in (data / FOLDER).glob("athena-v*.db") if _NAME.fullmatch(p.name)]
    return max(found, key=lambda p: (_day(p), p.stat().st_mtime), default=None)


def _day(copy: Path) -> str:
    named = _NAME.fullmatch(copy.name)
    return named[2] if named else ""


def newer(data: Path, version: str) -> Unopened:
    copy = newest(data)
    if copy is None:
        return Unopened(said("data.newer", version=version))
    return Unopened(said("data.newer_copy", version=version, day=_day(copy), copy=copy.name))


def _counts(db: sqlite3.Connection) -> dict[str, int]:
    there = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    return {t: db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in _COUNTED if t in there}


def _write(db: sqlite3.Connection, to: Path) -> None:
    """The whole database into the new file `to`, then read again. ValueError when it does not hold."""
    with closing(sqlite3.connect(to)) as copy:
        db.backup(copy)
        copy.execute("PRAGMA journal_mode=DELETE")  # one file, with no log beside it
    with closing(sqlite3.connect(to)) as copy:
        faults = [r[0] for r in copy.execute("PRAGMA integrity_check") if _DERIVED not in r[0]]
        if faults and faults != ["ok"]:
            raise ValueError("the copy is damaged")
        if _counts(copy) != _counts(db):
            raise ValueError("the copy holds other rows than the data")


def _unlink(path: Path) -> bool:
    try:
        path.unlink(missing_ok=True)
    except OSError as e:
        log.warning("a copy of the data was not removed (%s)", type(e).__name__)
        return False
    return True


def make(db: sqlite3.Connection, data: Path, version: int) -> Path:
    """Copies the open database, whose write lock `db` holds, or raises `Unopened`. An earlier copy stays
    until the upgrade went through (`keep_only`)."""
    file = db.execute("PRAGMA database_list").fetchone()[2]
    folder = data / FOLDER
    path = folder / f"athena-v{version}-{_today().isoformat()}.db"
    part = path.with_name(path.name + ".part")
    size = db.execute("PRAGMA page_count").fetchone()[0] * db.execute("PRAGMA page_size").fetchone()[0]
    try:
        folder.mkdir(exist_ok=True)
        part.unlink(missing_ok=True)
        free = shutil.disk_usage(folder).free
        if free < size + ROOM:
            mb = 1024 * 1024
            raise Unopened(said("data.no_room", need=-(-(size + ROOM) // mb), free=free // mb))
        with closing(sqlite3.connect(file)) as reader:  # SQLite copies none from the one with the lock
            _write(reader, part)
        os.replace(part, path)
    except (OSError, sqlite3.Error, ValueError) as e:
        log.error("no copy of the data could be made: %s", e)
        _unlink(part)
        raise Unopened(said("data.copy_bad")) from e
    return path


def keep_only(copy: Path) -> None:
    """Once the upgrade went through: every earlier copy goes. What a way back replaced stays, since it may
    hold days of work that are nowhere else."""
    for path in copy.parent.glob("athena-v*"):
        if path != copy:
            _unlink(path)


def owe(data: Path | None) -> None:
    """Writes the order to remove the copies: before the words they hold go, so that a stop in between
    leaves none behind."""
    if data is None or not (data / FOLDER).is_dir():
        return
    try:
        (data / OWED).parent.mkdir(exist_ok=True)
        (data / OWED).touch()
    except OSError as e:  # they are still removed now, only not again
        log.warning("the order to remove the copies was not written (%s)", type(e).__name__)


def drop(data: Path | None) -> bool:
    """Removes every copy, and what a way back replaced. True once none is left; until then it is owed."""
    if data is None:
        return True
    owe(data)
    gone = [_unlink(p) for p in (data / FOLDER).glob("athena-*")]
    if not all(gone):
        return False
    with contextlib.suppress(OSError):  # it was never there, or something that is not Athena's lies in it
        (data / FOLDER).rmdir()
    return _unlink(data / OWED)


def count_start(db: sqlite3.Connection, data: Path) -> None:
    """One more good start on the data as it is now. The copy goes after enough of them and enough days."""
    row = db.execute("SELECT value FROM meta WHERE key = ?", (COUNT,)).fetchone()
    try:
        kept = json.loads(row[0])
        starts, since = int(kept["starts"]) + 1, date.fromisoformat(kept["since"])
    except (TypeError, KeyError, ValueError):  # none yet: a copy just made, or data just put back
        starts, since = 1, _today()
    if starts >= KEEP_STARTS and _today() - since >= timedelta(days=KEEP_DAYS):
        drop(data)
        return
    value = json.dumps({"starts": starts, "since": since.isoformat()})
    db.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)", (COUNT, value))


# --- the way back -----------------------------------------------------------------------------------------


def _closed(live: Path) -> bool:
    """Whether no Athena has the database open. Its log is written into it on the way: it is one file then."""
    try:
        with closing(sqlite3.connect(live, timeout=1)) as db:
            return bool(db.execute("PRAGMA journal_mode=DELETE").fetchone()[0] == "delete")
    except sqlite3.OperationalError:
        return False
    except sqlite3.DatabaseError:
        return True  # it does not read any more, which is a reason to go back


def _replaced(data: Path) -> Path:
    """A free name beside the copy for what a way back replaces."""
    n = 1
    while (path := data / FOLDER / f"athena-replaced-{_today().isoformat()}-{n}.db").exists():
        n += 1
    return path


def restore(data: Path, *, yes: bool = False) -> int:
    live, copy = data / DATABASE, newest(data)
    if copy is None:
        print(f"There is no copy in {data / FOLDER}. Nothing was changed.")
        return 1
    print(f"The copy: {copy.name}, the data as it was on {_day(copy)} before it was brought up to date.")
    print("What was said, kept and made since then is not in it. Files of projects are left as they are.")
    if not yes:
        print("Nothing was changed. To put it back, close Athena and add --yes.")
        return 0
    part = live.with_name(live.name + ".part")
    aside = _replaced(data)
    had = live.exists()
    if had and not _closed(live):
        print("Athena has this data open. Close her first. Nothing was changed.")
        return 1
    moved: list[tuple[Path, Path]] = []
    try:
        part.unlink(missing_ok=True)
        with closing(sqlite3.connect(copy)) as db:
            _write(db, part)
        for end in ("", "-wal", "-shm"):  # the last two are left only beside a database that does not read
            here = live.with_name(live.name + end)
            if here.exists():
                os.replace(here, aside.with_name(aside.name + end))
                moved.append((aside.with_name(aside.name + end), here))
        os.replace(part, live)
    except (OSError, sqlite3.Error, ValueError) as e:
        for there, here in moved:
            os.replace(there, here)
        _unlink(part)
        print(f"The copy could not be put back ({e}). The data is as it was.")
        return 1
    print(f"Done. Start the Athena you used on {_day(copy)}; a newer one brings the data up to date again.")
    if had:
        print(f"What it replaced is {aside.name}, in {data / FOLDER}.")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m athena.store", description="The copies of your data.")
    does = parser.add_subparsers(dest="does", required=True)
    back = does.add_parser("restore", help="put back the copy made before the last upgrade")
    back.add_argument("data", type=Path, help="the data folder")
    back.add_argument("--yes", action="store_true", help="do it; without it, only say what would happen")
    args = parser.parse_args(argv)
    if not args.data.is_dir():
        print("There is no such folder.", file=sys.stderr)
        return 2
    return restore(args.data, yes=args.yes)
