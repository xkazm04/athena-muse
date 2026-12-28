"""The daemon's side of reading a file: one at a time, in a program of its own (ADR NEXT-in).

What was read lies beside the file's bytes, `files/read/<file id>.jsonl`, a line for each part, and goes with
them. The row of the file says how far it came. A file that waited when the app closed is read when it opens.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import re
import shutil
import sqlite3
import sys
import threading
from collections import deque
from collections.abc import Iterator
from pathlib import Path
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from athena import admission, clock
from athena import engine as engine_mod
from athena.browser.files import space_dir
from athena.codes import phrase
from athena.contracts import FileItem, FilePart, FileRead, Phrase
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.intake import look
from athena.intake.compare import Days, DaysSeen
from athena.intake.parts import PART_MAX
from athena.keys import KeyStore
from athena.runs.process import Program, watched

if TYPE_CHECKING:
    from athena.app import Daemon

#: How long one file may take, and how much memory. A PDF of 100 pages takes about a second of the first
#: (docs/features/files.md).
SECONDS_MAX = 120.0
MEMORY_MAX = 1 << 30
#: How many parts one look at a file answers.
SHOWN_MAX = 500
#: How many sentences about the unread are kept; a mail of a hundred damaged files says it once for each.
UNREAD_MAX = 12

_WORKER = Path(__file__).with_name("worker.py")
_CELL = re.compile(r"(.*s\d+!)[A-Z]{1,3}(\d+)\Z")

log = logging.getLogger(__name__)


#: What a call is told of days with slashes, after the fence: it is Athena's word and not the file's.
_DAYS_SAID = {
    "ask": "\nDays with slashes in this file can be read in two ways. Copy them as printed, and ask.",
    "day_first": "\nDays with slashes in this file have the day first.",
    "month_first": "\nDays with slashes in this file have the month first.",
}


class Told(NamedTuple):
    """The words of a file for a call to a model: fenced, each line after its place in the file."""

    words: str
    until: int  # the part to go on from
    total: int


class Desk:
    """What is being read now, and what waits its turn."""

    def __init__(self) -> None:
        self._waiting: deque[tuple[str, str]] = deque()
        self._lock = threading.Lock()
        self._now: tuple[str, threading.Event] | None = None
        self._thread: threading.Thread | None = None
        self._closing = False

    def start(self, daemon: Daemon) -> None:
        """Reads what still waited when the app closed."""
        self._closing = False
        rows = daemon.store.query("SELECT id, space_id FROM files WHERE reading = 'waiting' ORDER BY rowid")
        for row in rows:
            self.add(daemon, row["space_id"], row["id"])

    def shutdown(self) -> None:
        with self._lock:
            self._closing = True
            self._waiting.clear()
            thread = self._thread
            if self._now is not None:
                self._now[1].set()
        if thread is not None:
            thread.join(15)

    def add(self, daemon: Daemon, space_id: str, file_id: str) -> None:
        with self._lock:
            if self._closing or (space_id, file_id) in self._waiting:
                return
            self._waiting.append((space_id, file_id))
            if self._thread is None:
                self._thread = threading.Thread(target=self._work, args=(daemon,), name="intake", daemon=True)
                self._thread.start()

    def stop(self, file_id: str) -> None:
        """Ends the reading of one file, or takes it out of the line."""
        with self._lock:
            self._waiting = deque(w for w in self._waiting if w[1] != file_id)
            if self._now is not None and self._now[0] == file_id:
                self._now[1].set()

    def _work(self, daemon: Daemon) -> None:
        while True:
            with self._lock:
                if not self._waiting:
                    self._thread = self._now = None
                    return
                space_id, file_id = self._waiting.popleft()
                stop = threading.Event()
                self._now = (file_id, stop)
            try:
                _read(daemon, space_id, file_id, stop)
            except sqlite3.ProgrammingError:  # the daemon closed: the file waits for the next start
                return
            except Exception:  # one file never keeps the others from being read
                log.exception("intake: %s could not be read", file_id)
                with contextlib.suppress(sqlite3.Error):
                    _settle(daemon, space_id, file_id, _Made(0, [phrase("files.unread.ended")]))


def begin(daemon: Daemon, space_id: str, item: FileItem) -> FileItem:
    """Puts a file in the line and answers it at once. One read already is answered as it was read."""
    if item.get("reading") == "read" and _kept(daemon, space_id, item["id"]).is_file():
        return item
    admission.must_read(daemon, space_id, admission.Source("file", item["id"], item["name"]))
    daemon.store.run(
        "UPDATE files SET reading = 'waiting', unread = NULL WHERE id = ? AND space_id = ?",
        (item["id"], space_id),
    )
    daemon.intake.add(daemon, space_id, item["id"])
    return {**item, "reading": "waiting"}


def _kept(daemon: Daemon, space_id: str, file_id: str) -> Path:
    root = space_dir(daemon.data_dir, space_id)
    if root is None:
        raise ApiError("bad_request", "files need a project and a data folder")
    return root / "read" / f"{file_id}.jsonl"


def _env(folder: Path) -> dict[str, str]:
    """No key and no address of Athena's: only what a program needs to start."""
    kept = {k: os.environ[k] for k in ("SYSTEMROOT", "PATH", "LANG", "LC_ALL") if k in os.environ}
    return {**kept, "TEMP": str(folder), "TMP": str(folder), "TMPDIR": str(folder)}


def _read(daemon: Daemon, space_id: str, file_id: str, stop: threading.Event) -> None:
    try:
        item = daemon.files.get(space_id, file_id)
    except ApiError:
        return  # left out while it waited
    if admission.may_read(daemon, space_id, admission.Source("file", file_id, item["name"])) is not None:
        return  # the project was closed since: it waits there
    source, target = daemon.files.path(item), _kept(daemon, space_id, file_id)
    if not source.is_file():
        _settle(daemon, space_id, file_id, _Made(0, [phrase("files.unread.gone")]))
        return
    folder = target.with_suffix(".part")
    folder.mkdir(parents=True, exist_ok=True)
    try:
        why = _run(item, source, folder, stop)
        if stop.is_set():
            return  # left out, or the app is closing: it waits
        made = _sorted(folder / "parts.jsonl", target, why, _Looking(daemon, space_id, folder, stop))
        if stop.is_set():
            return
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    _settle(daemon, space_id, file_id, made)


def _run(item: FileItem, source: Path, folder: Path, stop: threading.Event) -> str:
    """Runs the reader over one file; answers what ended it, "" when it ended by itself."""
    asked = {"path": str(source), "name": item["name"], "folder": str(folder), "memory": MEMORY_MAX}
    program = Program(
        [sys.executable, "-I", str(_WORKER)],
        cwd=folder,
        env=_env(folder),
        stdin=json.dumps(asked),
        errors=folder / "said",
        output=False,
        memory=MEMORY_MAX,
    )
    with watched(program, stop, clock.awake_s() + SECONDS_MAX) as watch:
        code = program.wait()
    if watch.why is None and code != 0:
        said = (folder / "said").read_bytes()[-2000:].decode("utf-8", "replace")
        log.warning("intake: the reader of %s ended with %s: %s", item["id"], code, said)
    return watch.why or ""


class _Made(NamedTuple):
    """What came of reading one file."""

    total: int
    unread: list[Phrase]
    ask: str = ""
    days: Days | None = None


class _Looking:
    """The pictures of one file, looked at in the order they stand in it. The first that cannot be ends the
    looking: the next would fail the same way."""

    def __init__(self, daemon: Daemon, space_id: str, folder: Path, stop: threading.Event) -> None:
        self._daemon, self._space, self._folder, self._stop = daemon, space_id, folder, stop
        self._engine: Engine | None = None
        self.count = 0  # how many the file has, known before the first is looked at
        self.ask = ""
        self._ended: Phrase | None = None
        self._smudged = self._differs = 0

    def lines(self, found: dict[str, Any]) -> Iterator[FilePart]:
        if self._ended is not None or self._stop.is_set():
            return
        try:
            if self._engine is None:
                self._engine = look.ready(self._daemon, self._space, self.count)
            picture = (self._folder / found["name"]).read_bytes()
            seen = look.look(self._daemon, self._engine, self._space, picture, found["mime"], self._stop)
        except look.NotLooked as e:
            self._ended, self.ask = e.why, e.ask
            return
        except EngineError as e:
            self._ended = look.failed(e)
            return
        for n, line in enumerate(seen.lines):
            self._smudged += look.SMUDGE in line
            part: dict[str, Any] = {"at": f"{found['at']}{n + 1}", "place": {**found["place"], "line": n + 1}}
            part["text"] = line[:PART_MAX]
            if n in seen.other:
                self._differs += 1
                part["other"] = seen.other[n][:PART_MAX]
            yield cast("FilePart", part)

    def said(self) -> list[Phrase]:
        out = [self._ended] if self._ended is not None else []
        if self._smudged:
            out.append(phrase("files.unread.smudged", n=self._smudged))
        if self._differs:
            out.append(phrase("files.unread.differs", n=self._differs))
        return out


def _found(path: Path) -> Iterator[tuple[str, Any, str]]:
    """What the reader wrote: the kind, the value, and the value as it was written. A line cut off where the
    reader was ended is left out."""
    if not path.is_file():
        return
    with path.open(encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.endswith("}\n"):
                kind, _, value = line[2:-2].partition('":')
                yield kind, json.loads(value), value


def _sorted(found: Path, target: Path, why: str, looking: _Looking) -> _Made:
    """The parts into their place, the pictures looked at where they stand, and what could not be read as
    phrases."""
    total, whole = 0, False
    unread: list[Phrase] = []
    days = DaysSeen()
    looking.count = sum(1 for kind, _, _ in _found(found) if kind == "picture")
    fresh = target.with_suffix(".new")
    with fresh.open("w", encoding="utf-8", newline="\n") as out:
        for kind, value, line in _found(found):
            if kind == "part":
                out.write(line + "\n")
                days.look(value["text"])
                total += 1
            elif kind == "unread":
                unread.append(_worded(value))
            elif kind == "picture":
                for part in looking.lines(value):
                    out.write(json.dumps(part, ensure_ascii=False, separators=(",", ":")) + "\n")
                    days.look(part["text"])
                    total += 1
            elif kind == "end":
                whole = True
    fresh.replace(target)
    unread = [*looking.said(), *unread]
    if not whole and why == "timeout":  # one that ended as its time did was read whole
        unread.append(phrase("files.unread.time", seconds=int(SECONDS_MAX)))
    elif not whole:
        unread.append(phrase("files.unread.ended"))
    if not total and not unread:
        unread.append(phrase("files.unread.empty"))
    return _Made(total, unread[:UNREAD_MAX], looking.ask, days.found())


def _worded(raw: dict[str, Any]) -> Phrase:
    said = phrase(raw["code"], **raw["values"])
    for name in reversed(raw.get("within", [])):
        said = phrase("files.unread.within", name=name, what=said)
    return said


def _settle(daemon: Daemon, space_id: str, file_id: str, made: _Made) -> None:
    reading = "read" if not made.unread else "partly" if made.total else "cannot"
    unread = json.dumps(made.unread) if made.unread else None
    days = json.dumps(made.days._asdict()) if made.days is not None else None
    left = daemon.store.run(
        # what the person said of its days outlives another reading
        "UPDATE files SET reading = ?, unread = ?, ask = ?, days = CASE WHEN ? IS NULL OR days IS NULL "
        "THEN ? ELSE days END WHERE id = ? AND space_id = ?",
        (reading, unread, made.ask or None, days, days, file_id, space_id),
    )
    if left:
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
    else:
        _kept(daemon, space_id, file_id).unlink(missing_ok=True)  # left out while it was read


def agreed(daemon: Daemon, space_id: str) -> None:
    """They agreed that an engine looks at pictures here: the files that waited for it are read again."""
    waited = ("files.unread.asks", "files.unread.no_eyes", "reads.gone")
    for item in daemon.files.list(space_id):
        if any(p["code"] in waited for p in item.get("unread_code", [])):
            begin(daemon, space_id, item)


def ask_again(daemon: Daemon, space_id: str, item: FileItem) -> None:
    """The person wants its pictures looked at after they had taken that back: the card is filed anew."""
    if any(p["code"] == "reads.gone" for p in item.get("unread_code", [])):
        engine = engine_mod.for_daemon(daemon, KeyStore(daemon.data_dir), space_id=space_id)
        admission.ask(daemon, space_id, look.source(engine.id))


def leave_out(daemon: Daemon, space_id: str, file_id: str) -> FileItem:
    """Takes a file back at the person's word: its reading ends, every line made from it goes, then what was
    read of it and its bytes. The lines go first, so that none is left naming a file that is not there."""
    daemon.files.get(space_id, file_id)
    daemon.intake.stop(file_id)
    daemon.records.forget_source(space_id, {"kind": "file", "ref": file_id})
    item = daemon.files.remove(space_id, file_id)
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return item


def order_days(daemon: Daemon, space_id: str, file_id: str, order: str) -> FileItem:
    """The person says how a file writes its days: the day first, or the month."""
    item = daemon.files.get(space_id, file_id)
    if order not in ("day_first", "month_first") or "days" not in item:
        raise ApiError("bad_request", "send day_first or month_first for a file with such a day")
    days = {**item["days"], "order": order}
    daemon.store.run("UPDATE files SET days = ? WHERE id = ?", (json.dumps(days), file_id))
    return daemon.files.get(space_id, file_id)


# --- what was read -----------------------------------------------------------------------------------


def _slice(path: Path, start: int, limit: int) -> tuple[list[FilePart], int]:
    """Parts from `start` on, and how many there are."""
    parts: list[FilePart] = []
    total = 0
    with path.open("rb") as f:
        for total, line in enumerate(f, 1):
            if start < total <= start + limit:
                parts.append(cast("FilePart", json.loads(line)))
    return parts, total


def _place(path: Path, at: str) -> int | None:
    """Which part `at` names. A cell is found in its line of the table."""
    cell = _CELL.match(at)
    wanted = [at, *([cell.group(1) + cell.group(2)] if cell else [])]
    heads = [f'{{"at":{json.dumps(w, ensure_ascii=False)},'.encode() for w in wanted]
    with path.open("rb") as f:
        for n, line in enumerate(f):
            if any(line.startswith(h) for h in heads):
                return n
    return None


def parts(
    daemon: Daemon, space_id: str, file_id: str, *, at: str = "", start: int = 0, limit: int = SHOWN_MAX
) -> FileRead:
    """What was read of a file, from `start` on, or around the place `at`. ApiError unknown_ref for a file
    that is not here; no parts while it waits."""
    item = daemon.files.get(space_id, file_id)
    out: FileRead = {"file": item, "parts": [], "start": 0, "total": 0}
    path = _kept(daemon, space_id, file_id)
    if not path.is_file():
        return out
    limit = max(1, min(limit, SHOWN_MAX))
    if at:
        found = _place(path, at)
        if found is None:
            raise ApiError("unknown_ref", "there is no such place in this file")
        out["found"] = found
        start = max(0, found - limit // 4)
    out["start"] = max(0, start)
    out["parts"], out["total"] = _slice(path, out["start"], limit)
    return out


def told(daemon: Daemon, space_id: str, file_id: str, *, start: int = 0, chars: int = 24_000) -> Told:
    """The words of a file as a call to a model is given them: inside a fence, each line after the name of
    its place, so that what a model takes from one can say where it stood. The name of the file is the
    writer's too, and stands inside. Words of a file never go to a model by another way."""
    from athena.connectors._fence import wrap_untrusted

    admission.must_read(daemon, space_id, admission.Source("file", file_id))
    item = daemon.files.get(space_id, file_id)
    found, total = _slice(_kept(daemon, space_id, file_id), start, SHOWN_MAX * 10)
    lines, size, until = [f"file: {item['name']}"], 0, start
    for part in found:
        line = f"[{part['at']}] {part['text']}"
        if size and size + len(line) > chars:
            break
        lines.append(line)
        size += len(line)
        until += 1
    said = _DAYS_SAID[item["days"]["order"]] if "days" in item else ""
    return Told(wrap_untrusted("\n".join(lines), "file") + said, until, total)
