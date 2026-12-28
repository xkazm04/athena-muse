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
from pathlib import Path
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from athena import admission, clock
from athena.browser.files import space_dir
from athena.codes import phrase
from athena.contracts import FileItem, FilePart, FileRead, Phrase
from athena.errors import ApiError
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
                    _settle(daemon, space_id, file_id, 0, [phrase("files.unread.ended")])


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
        _settle(daemon, space_id, file_id, 0, [phrase("files.unread.gone")])
        return
    folder = target.with_suffix(".part")
    folder.mkdir(parents=True, exist_ok=True)
    try:
        why = _run(item, source, folder, stop)
        if stop.is_set():
            return  # left out, or the app is closing: it waits
        total, unread = _sorted(folder / "parts.jsonl", target, why)
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    _settle(daemon, space_id, file_id, total, unread)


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


def _sorted(found: Path, target: Path, why: str) -> tuple[int, list[Phrase]]:
    """The parts into their place, and what could not be read as phrases. A line cut off where the reader
    was ended is left out."""
    total, whole = 0, False
    unread: list[Phrase] = []
    fresh = target.with_suffix(".new")
    with fresh.open("w", encoding="utf-8", newline="\n") as out:
        if found.is_file():
            with found.open(encoding="utf-8", errors="replace") as f:
                for line in f:
                    if line.startswith('{"part":') and line.endswith("}\n"):
                        out.write(line[8:-2] + "\n")
                        total += 1
                    elif line.startswith('{"unread":') and line.endswith("}\n"):
                        unread.append(_worded(json.loads(line)["unread"]))
                    elif line.startswith('{"end":'):
                        whole = True
    fresh.replace(target)
    if not whole and why == "timeout":  # one that ended as its time did was read whole
        unread.append(phrase("files.unread.time", seconds=int(SECONDS_MAX)))
    elif not whole:
        unread.append(phrase("files.unread.ended"))
    if not total and not unread:
        unread.append(phrase("files.unread.empty"))
    return total, unread[:UNREAD_MAX]


def _worded(raw: dict[str, Any]) -> Phrase:
    said = phrase(raw["code"], **raw["values"])
    for name in reversed(raw.get("within", [])):
        said = phrase("files.unread.within", name=name, what=said)
    return said


def _settle(daemon: Daemon, space_id: str, file_id: str, total: int, unread: list[Phrase]) -> None:
    reading = "read" if not unread else "partly" if total else "cannot"
    left = daemon.store.run(
        "UPDATE files SET reading = ?, unread = ? WHERE id = ? AND space_id = ?",
        (reading, json.dumps(unread) if unread else None, file_id, space_id),
    )
    if left:
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
    else:
        _kept(daemon, space_id, file_id).unlink(missing_ok=True)  # left out while it was read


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
    return Told(wrap_untrusted("\n".join(lines), "file"), until, total)
