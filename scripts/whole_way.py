"""The daemon of `scripts/whole_way.mjs`: the app's own service on a throwaway folder, on a day that is
told to it, with every call to a model written down and counted.

    uv run python scripts/whole_way.py <data_dir> --at 2026-12-14T18:30 --engine kept --calls <file> --day 0

`--engine claude_code` asks that model for real, on the plan of whoever is signed in here, at most
`--most` calls over all that stand in the counting file. `--engine kept` asks nobody: each call is
answered with what was written down for the same day, the same part of the app and the same turn of
it, so that a walk can be gone again after something was mended. Only the clock of the records is
set (`clock.now`), never the computer's."""

from __future__ import annotations

import argparse
import copy
import json
import os
import secrets
import threading
import time
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from athena import calls as model_calls
from athena import clock, server
from athena import engine as engine_mod
from athena.app import Daemon
from athena.engine import EngineError, TextDelta, Usage
from athena.standing import night

#: Who asks, while a call is under way: the part of the app and what the call is for.
_about = threading.local()


def label(messages: list[dict[str, Any]]) -> str:
    """What a call is: the surface it stands on in the ledger, or the first line of what the model is told."""
    said: str | None = getattr(_about, "what", None)
    return said or "turn: " + str(messages[0]["content"]).strip().splitlines()[0][:80]


class Book:
    """The calls of one walk (`file`, a line each) and of all of them together (`count`)."""

    def __init__(self, file: Path, count: Path, most: int, day: int) -> None:
        self.file, self.count, self.most, self.day = file, count, most, day
        self._lock = threading.Lock()

    def begin(self, what: str) -> None:
        with self._lock:
            so_far = len(self.count.read_text(encoding="utf-8").splitlines()) if self.count.exists() else 0
            if so_far >= self.most:
                raise EngineError(f"This walk may ask {self.most} times, and it has")
            with self.count.open("a", encoding="utf-8", newline="\n") as f:
                f.write(json.dumps({"day": self.day, "what": what, "file": self.file.name}) + "\n")

    def end(self, row: dict[str, Any]) -> None:
        with self._lock, self.file.open("a", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps({"day": self.day, **row}, ensure_ascii=False) + "\n")


class Heard:
    """An engine as it is, with what it was asked and answered written down."""

    def __init__(self, inner: Any, book: Book) -> None:
        self.__dict__["_way"] = (inner, book)

    @property  # type: ignore[misc]
    def __class__(self) -> Any:
        return type(self.__dict__["_way"][0])

    def __copy__(self) -> Heard:
        inner, book = self.__dict__["_way"]
        return Heard(copy.copy(inner), book)

    def __setattr__(self, name: str, value: Any) -> None:
        setattr(self.__dict__["_way"][0], name, value)

    def __getattr__(self, name: str) -> Any:
        inner, book = self.__dict__["_way"]
        found = getattr(inner, name)
        if name not in ("complete", "agent", "plain", "search"):
            return found

        def run(messages: Any, *args: Any, **more: Any) -> Iterator[Any]:
            what, began, parts = label(messages), time.monotonic(), list[str]()
            book.begin(what)
            row: dict[str, Any] = {"what": what, "model": inner.model}
            try:
                for part in found(messages, *args, **more):
                    if isinstance(part, TextDelta):
                        parts.append(part.text)
                    if isinstance(part, Usage):
                        row["cost_usd"] = part.cost_usd
                    yield part
            except EngineError as e:
                row["error"] = e.reason
                raise
            finally:
                told = [m["content"] for m in messages]
                asked = {"system": str(told[0])[:200], "told": told[1:]}
                row |= {"seconds": round(time.monotonic() - began, 1), "text": "".join(parts), "asked": asked}
                book.end(row)

        return run


class Kept:
    """Answers what was written down on an earlier walk, and nothing else."""

    simulated = False
    cost_estimated = True
    id = "claude_code"
    model = "kept"

    def __init__(self, rows: list[dict[str, Any]], book: Book) -> None:
        self.rows, self.book = rows, book

    def complete(self, messages: list[dict[str, Any]], _tools: Any) -> Iterator[Any]:
        what = label(messages)
        with self.book._lock:
            at = next((i for i, r in enumerate(self.rows) if r["what"] == what and "error" not in r), None)
            row = None if at is None else self.rows.pop(at)
        if row is None:
            raise EngineError(f"nobody kept an answer for {what}")
        self.book.end({"what": what, "model": "kept", "seconds": 0, "text": row["text"]})
        time.sleep(min(row["seconds"] / 20, 4.0))  # what is seen while she works is seen here too
        yield TextDelta(row["text"])
        yield Usage(1000, 200, 0.0)


def listen(make: Any) -> None:
    """Every engine the service builds is `make` of it."""
    measured = model_calls.call_measured

    def named(daemon: Any, engine: Any, space: Any, messages: Any, surface: Any = "design", tag: Any = None,
              budget: Any = None) -> Any:  # fmt: skip
        _about.what = f"{surface}:{tag}" if tag else str(surface)
        try:
            return measured(daemon, engine, space, messages, surface, tag, budget)
        finally:
            _about.what = None

    model_calls.call_measured = named
    for name in ("for_daemon", "one_of"):
        build = getattr(engine_mod, name)
        setattr(engine_mod, name, lambda *a, _build=build, **k: make(_build, a, k))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("data_dir", type=Path)
    parser.add_argument(
        "--at", required=True, help="the day and hour it is there, in this computer's own zone"
    )
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--origin", default="http://localhost:1600")
    parser.add_argument("--engine", choices=("scripted", "kept", "claude_code"), default="scripted")
    parser.add_argument(
        "--calls", type=Path, required=True, help="what is asked and answered is written here"
    )
    parser.add_argument("--kept", type=Path, help="the calls of an earlier walk, for `--engine kept`")
    parser.add_argument("--count", type=Path, help="where the calls of all walks are counted")
    parser.add_argument("--most", type=int, default=0)
    parser.add_argument("--day", type=int, default=0)
    args = parser.parse_args()

    by = datetime.fromisoformat(args.at).astimezone(UTC) - datetime.now(UTC)
    clock.now = lambda: datetime.now(UTC) + by
    night.projects = lambda _daemon: 1  # a hidden app with nothing to do would end itself
    token = secrets.token_urlsafe(24)
    engine = "scripted" if args.engine == "scripted" else "claude_code"
    os.environ.update({"ATHENA_TOKEN": token, "ATHENA_ENGINE": engine, server.EXTRA_ORIGINS_ENV: args.origin})
    os.environ["ATHENA_TWIN_POLL"] = "0"
    book = Book(args.calls, args.count or args.calls.with_suffix(".count"), args.most, args.day)
    if args.engine == "claude_code":
        listen(lambda build, a, k: Heard(build(*a, **k), book))
    if args.engine == "kept":
        rows = [json.loads(x) for x in args.kept.read_text(encoding="utf-8").splitlines()]
        kept = Kept([r for r in rows if r["day"] == args.day], book)
        listen(lambda _build, _a, _k: kept)
    daemon = Daemon.open(args.data_dir, peers=False)
    print(json.dumps({"token": token}), flush=True)
    server.serve(daemon, args.data_dir, args.port)


if __name__ == "__main__":
    main()
