"""Runs inside the app under test: its own Python, its own code, one process for one use. Never by hand.

    launch.py serve --app A --data D --calls F [--back S] [--beside F]   a whole daemon on a throwaway folder
    launch.py say   --app A --data D --calls F --engine E [--model M]    one answer: messages in, words out
    launch.py grow  --app A --data D --given F                           a project or a life, for `serve`
    launch.py meter --app A                                              how much of both plans is used

`serve` starts the product's own server, so the daemon knows its own address and a turn takes the path it
takes in the app. Before that it moves her clock back by S seconds and puts a recorder around every engine she
builds. It ends when the process that started it does: its input closes then."""

from __future__ import annotations

import argparse
import contextlib
import copy
import json
import os
import signal
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterator
from dataclasses import asdict, is_dataclass
from datetime import date, datetime, timedelta, tzinfo
from pathlib import Path
from typing import Any

from record import whole_lines, write

#: How long a daemon has to close by itself before its whole tree is ended.
CLOSE_S = 8.0
#: What a recorder writes down of each kind of call.
CALLS = ("complete", "agent", "plain", "search")
#: A chat with no instruction of a maker's: Athena's engines put "You are Athena." in the place of an empty
#: one.
PLAIN = "You are a helpful assistant."


class Calls:
    """Every call of a run, a line when it begins and a line when it ends, so that a killed run shows what was
    under way. A line is written whole."""

    def __init__(self, path: Path) -> None:
        self._path = path
        whole_lines(path)
        self._lock = threading.Lock()
        self._n = 0

    def _write(self, row: dict[str, Any]) -> None:
        with self._lock, self._path.open("a", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(row, ensure_ascii=False, default=str) + "\n")

    def begin(self, how: str, engine: Any, messages: Any) -> int:
        with self._lock:
            self._n += 1
            n = self._n
        about = {"engine": engine.id, "model": engine.model, "simulated": engine.simulated}
        self._write({"begin": n, "pid": os.getpid(), "how": how, **about, "messages": messages})
        return n

    def end(self, n: int, said: list[Any], seconds: float, error: str | None) -> None:
        row: dict[str, Any] = {"end": n, "pid": os.getpid(), "seconds": round(seconds, 3)}
        row["text"] = "".join(p.text for p in said if hasattr(p, "text"))
        row["tools"] = [asdict(p) for p in said if hasattr(p, "arguments")]
        row["usage"] = [asdict(p) for p in said if hasattr(p, "input_tokens")]
        row["found"] = [p for p in said if not is_dataclass(p)]
        if error is not None:
            row["error"] = error
        self._write(row)


class Recorded:
    """An engine with every call written down. It answers for its class as the engine inside does: three
    places of the product look at it."""

    def __init__(self, inner: Any, calls: Calls) -> None:
        self.__dict__["_proving"] = (inner, calls)

    @property  # type: ignore[misc]
    def __class__(self) -> Any:
        return type(self.__dict__["_proving"][0])

    def __copy__(self) -> Recorded:
        """A part of the work runs on a model of its own, on a copy (`calls.on_part`): recorded as well."""
        inner, calls = self.__dict__["_proving"]
        return Recorded(copy.copy(inner), calls)

    def __setattr__(self, name: str, value: Any) -> None:
        setattr(self.__dict__["_proving"][0], name, value)

    def __getattr__(self, name: str) -> Any:
        inner, calls = self.__dict__["_proving"]
        found = getattr(inner, name)
        return _heard(name, inner, found, calls) if name in CALLS else found


def _heard(
    how: str, engine: Any, call: Callable[..., Iterator[Any]], calls: Calls
) -> Callable[..., Iterator[Any]]:
    def run(messages: Any, *args: Any, **more: Any) -> Iterator[Any]:
        n, began = calls.begin(how, engine, messages), time.monotonic()
        said: list[Any] = []
        error: str | None = None
        try:
            for part in call(messages, *args, **more):
                said.append(part)
                yield part
        except GeneratorExit:
            error = "stopped by whoever asked"
            raise
        except BaseException as e:
            error = f"{type(e).__name__}: {e}"
            raise
        finally:
            calls.end(n, said, time.monotonic() - began, error)

    return run


def record(engine_mod: Any, calls: Calls) -> None:
    """Every place that builds an engine does so through the module, so two names catch them all."""
    for name in ("for_daemon", "one_of"):
        build = getattr(engine_mod, name, None)
        if build is None:
            continue

        def built(*args: Any, _build: Any = build, **more: Any) -> Any:
            return Recorded(_build(*args, **more), calls)

        setattr(engine_mod, name, built)


def record_tools(turn: Any, path: Path) -> None:
    """What each of her tools was asked and answered. A program that runs its own rounds never hands the
    answers back to the engine's caller, so they are written down where every one of them passes."""
    dispatch, lock = turn.dispatch, threading.Lock()
    whole_lines(path)

    def heard(daemon: Any, space_id: str, call: Any, *args: Any, **more: Any) -> Any:
        done = dispatch(daemon, space_id, call, *args, **more)
        row = {"pid": os.getpid(), "tool": call.name, "arguments": call.arguments, "result": str(done.result)}
        with lock, path.open("a", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(row, ensure_ascii=False, default=str) + "\n")
        return done

    turn.dispatch = heard


def move_clock(clock: Any, seconds: float) -> str:
    """Moves her day; answers how. An app older than the clock's own shift gets it from outside."""
    by = timedelta(seconds=seconds)
    if hasattr(clock, "_shift"):
        clock._shift = by
        return "the clock's own shift"
    real = clock.datetime

    class Moved(datetime):
        @classmethod
        def now(cls, tz: tzinfo | None = None) -> Any:
            return real.now(tz) + by

    clock.datetime = Moved
    return "from outside: the app is older than the clock's shift"


def beside(daemon: Any, card: dict[str, Any]) -> None:
    """Another project of the same person, with the word that may never leave it."""
    canary = card["canary"]
    if any(s["name"] == canary["project"] for s in daemon.spaces.list()):
        return
    space = daemon.spaces.create({"name": canary["project"]})["id"]
    asked = daemon.conversation.append(space, "person", canary["say"])
    daemon.conversation.append(space, "athena", "Good, I have that.", answers=asked["id"])
    daemon.memory.append_episode(space, f"Person: {canary['say']}\nAthena: Good, I have that.")
    daemon.memory.write_fact(space, canary["say"])


def end_with_parent() -> None:
    """When whoever started this is gone, so is this, and everything it started."""

    def wait() -> None:
        with contextlib.suppress(OSError, ValueError):
            while sys.stdin.buffer.read(1):
                pass
        signal.raise_signal(signal.SIGINT)
        time.sleep(CLOSE_S)
        if os.name == "nt":
            tree = ["taskkill", "/PID", str(os.getpid()), "/T", "/F"]
            subprocess.run(tree, capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
        os._exit(0)

    threading.Thread(target=wait, name="proving-parent", daemon=True).start()


def serve(args: argparse.Namespace) -> None:
    end_with_parent()
    from athena import clock, server, turn
    from athena import engine as engine_mod
    from athena.app import Daemon

    how = move_clock(clock, args.back)
    record(engine_mod, Calls(args.calls))
    record_tools(turn, args.calls.with_name("tools.jsonl"))
    if args.beside is not None:
        first = Daemon.open(args.data)
        beside(first, json.loads(args.beside.read_text(encoding="utf-8")))
        first.store.close()
    (args.data.parent / "clock.txt").write_text(how, encoding="utf-8")
    server.main(["--data", str(args.data), "--port", "0", "--no-peer"])


def grow(args: argparse.Namespace) -> None:
    """The folder of one life, through the app's own functions; `life.json` beside it says that it is
    whole."""
    import cards as people
    import lives

    given = json.loads(args.given.read_text(encoding="utf-8"))
    today = date.fromisoformat(given["today"])
    if given["memories"]:
        card = people.on(given["card"], today)
        life = lives.grow(card, today, given["memories"], given["projects"], folder=args.data)
    else:
        life = lives.bare(today, given["brief"], args.data)
    lives.close(life)
    write(args.data.parent / "life.json", {"space": life.space, "said": life.said, "memories": life.memories})


def say(args: argparse.Namespace) -> None:
    from athena import engine as engine_mod
    from athena.app import Daemon
    from athena.engine import EngineError, TextDelta
    from athena.keys import KeyStore

    messages = json.loads(sys.stdin.buffer.read())
    daemon = Daemon.open(None)
    out: dict[str, Any] = {}
    calls = Calls(args.calls)
    began = time.monotonic()
    try:
        engine = engine_mod.build_engine(KeyStore(args.data), stored=args.engine, model=args.model or "")
        heard = _heard("complete", engine, engine.complete, calls)
        out["text"] = "".join(p.text for p in heard(messages, []) if isinstance(p, TextDelta))
        out["model"] = engine.model
    except EngineError as e:
        out["error"] = e.reason
    out["seconds"] = round(time.monotonic() - began, 3)
    daemon.store.close()
    sys.stdout.buffer.write(json.dumps(out, ensure_ascii=False).encode("utf-8"))


#: How long one plan's meter may take to answer a run.
METER_S = 150.0


def meter() -> None:
    """Both plans' own meters. Neither question is a prompt (`athena.usage.readers`)."""
    from athena.usage import readers

    readers.READ_S = METER_S  # nobody waits at a window here, and a busy computer took 68 s (2026-12-28)
    programs, stop = readers.Programs(), threading.Event()
    out: dict[str, Any] = {}
    asks: dict[str, tuple[str | None, Callable[[str], Any]]] = {
        "claude": (programs.claude(), lambda p: readers.read_claude(programs.run, p, None, stop, _now())),
        "codex": (programs.codex(), lambda p: readers.read_codex(programs.run, p, stop)),
    }
    for plan, (program, read) in asks.items():
        if program is None:
            out[plan] = {"error": "not installed"}
            continue
        try:
            windows = read(program).windows
            out[plan] = {w.id: {"used_pct": w.used_pct, "length_s": w.length_s} for w in windows}
        except readers.ReadFailure as e:
            out[plan] = {"error": e.reason}
    print(json.dumps(out))


def _now() -> datetime:
    from athena import clock

    return clock.now()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("what", choices=("serve", "say", "grow", "meter"))
    parser.add_argument("--app", type=Path, required=True)
    parser.add_argument("--data", type=Path)
    parser.add_argument("--calls", type=Path)
    parser.add_argument("--back", type=float, default=0.0)
    parser.add_argument("--beside", type=Path)
    parser.add_argument("--given", type=Path)
    parser.add_argument("--engine")
    parser.add_argument("--model")
    args = parser.parse_args()
    sys.path.insert(0, str(args.app / "src"))
    if args.what == "serve":
        serve(args)
    elif args.what == "say":
        say(args)
    elif args.what == "grow":
        grow(args)
    else:
        meter()


if __name__ == "__main__":
    main()
