"""What a run keeps, and how it goes on after it was ended in the middle.

    runs/proving/<name>/run.json      what was asked for, and the instrument's hash
      <person>/<arm>/state.json       each step as it is done, written whole
      <person>/<arm>/calls.jsonl      every call of a model, as it begins and as it ends
      <person>/<arm>/day0.json, day1.json (hers with pictures)   what the person has at the end of a day
      judge.jsonl, marks.json, meters.jsonl, pages/, lighttrack/
      work/                           throwaway folders of the daemons; gone when the run comes to its end

The instrument is everything that decides a figure: the cards, the schedule, the prompts, the checks, the
judge. Its hash stands on the run, and a run made with another one is not gone on with: its figures could not
stand in one table."""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import sys
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import cards as people

HERE = Path(__file__).resolve().parent
ARMS = ("athena", "chat")
REPLACE_TRIES = 60
DAYS = (0, 1)
#: What a run of the two days hangs on; asked.py names its own.
INSTRUMENT = (
    "cards.py",
    "match.py",
    "person.py",
    "launch.py",
    "play.py",
    "chat.py",
    "paper.py",
    "paper.mjs",
    "score.py",
    "judge.py",
    "record.py",
)

Row = dict[str, Any]


def instrument(folder: Path = people.PEOPLE, files: tuple[str, ...] = INSTRUMENT) -> str:
    h = hashlib.sha256(people.digest(folder).encode())
    for name in files:
        h.update(name.encode() + b"\0" + (HERE / name).read_bytes().replace(b"\r\n", b"\n") + b"\0")
    return h.hexdigest()


def write(path: Path, data: Any) -> None:
    """Whole or not at all: a run may be ended at any moment."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    for _ in range(REPLACE_TRIES):
        try:
            return os.replace(tmp, path)
        except PermissionError:  # on Windows while a virus scanner or an open page reads the old one
            time.sleep(0.05)
    os.replace(tmp, path)


def read(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def add(path: Path, row: Row) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    whole_lines(path)
    with path.open("a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


def whole_lines(path: Path) -> None:
    """Ends a line that was cut where a run was ended, so that the next one is not lost with it."""
    if path.exists() and path.stat().st_size:
        with path.open("r+b") as f:
            f.seek(-1, os.SEEK_END)
            if f.read(1) != b"\n":
                f.write(b"\n")


@contextlib.contextmanager
def alone(folder: Path) -> Iterator[None]:
    """One run at a time on a folder. The lock is the system's and goes with the process."""
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "running").open("a+b") as f:
        try:
            if sys.platform == "win32":
                import msvcrt

                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as e:
            raise SystemExit(f"{folder.name} is running already") from e
        yield


def rows(path: Path) -> list[Row]:
    """The lines of a log. The last one may be cut where the run was ended; it is left out."""
    out: list[Row] = []
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                out.append(json.loads(line))
            except ValueError:
                continue
    return out


def calls(folder: Path) -> list[Row]:
    """Each call of a model of one person and arm: begin and end in one row, `error` when it never ended."""
    out: list[Row] = []
    open_: dict[tuple[int, int], Row] = {}  # the last to begin: the system gives a process number out again
    for row in rows(folder / "calls.jsonl"):
        if "begin" in row:
            open_[row["pid"], row["begin"]] = {**row, "error": "never ended"}
            out.append(open_[row["pid"], row["begin"]])
        elif (begun := open_.pop((row["pid"], row["end"]), None)) is not None:
            begun.pop("error", None)
            begun.update(row)
    return out


class State:
    """The steps one person took with one arm. `do` runs a step once: a step that is written down is not taken
    again, which is how a run goes on."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self._path = folder / "state.json"
        self.data: Row = read(self._path) or {"done": {}, "said": []}

    def save(self) -> None:
        write(self._path, self.data)

    def do(self, name: str, step: Any) -> Any:
        if name not in self.data["done"]:
            self.data["done"][name] = step()
            self.save()
        return self.data["done"][name]

    def say(self, day: int, text: str, about: str | None = None) -> None:
        """What the person said, word for word: the other arm hears the same."""
        self.data["said"].append({"day": day, "text": text, **({"about": about} if about else {})})


class Run:
    def __init__(self, folder: Path) -> None:
        self.folder = folder

    def of(self, person: str, arm: str) -> Path:
        return self.folder / person / arm

    def paper(self, person: str, arm: str, day: int) -> Row | None:
        found: Row | None = read(self.of(person, arm) / f"day{day}.json")
        return found

    @property
    def about(self) -> Row:
        found: Row = read(self.folder / "run.json") or {}
        return found

    def begin(self, about: Row) -> Row:
        """Starts the run, or goes on with it when it was made with the same instrument, people and
        engines."""
        had = self.about
        if not had:
            write(self.folder / "run.json", about)
            return about
        for key in ("instrument", "engine", "model", "app", "people", "seed"):
            if had.get(key) != about.get(key):
                raise SystemExit(
                    f"{self.folder.name} was made with another {key}: start a run of another name"
                )
        return had
