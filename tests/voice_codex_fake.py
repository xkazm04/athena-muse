"""A stand-in for the `codex` program, playing back what the real one answered (fixtures/voice_realtime.json,
captured 2026-12-21). It runs as a real child process behind the same kind of shim npm installs, so the
pipes, the environment and the ending of the process tree are the product's own.

`install` puts it in a folder; `mode` (a file there, read at each step) makes it go wrong in one way. It
writes down what it was asked (`asked`) and the environment and arguments it was started with (`starts`).
Two shapes are not captured, because the real thread has no tool to run: `asks` and `runs` follow the
schema codex generates for its app-server.
"""

from __future__ import annotations

import json
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent


class Fake:
    def __init__(self, folder: Path) -> None:
        import quick  # here, for this file also runs as a program that sees no other

        self.folder = folder
        folder.mkdir()
        (folder / "asked.jsonl").touch()
        run = f'"{quick.PYTHON}" -I -S "{Path(__file__).resolve()}" "{folder}"'
        if os.name == "nt":
            self.program = str(folder / "codex.cmd")
            Path(self.program).write_text(f"@{run} %*\r\n")
        else:
            self.program = str(folder / "codex")
            Path(self.program).write_text(f'#!/bin/sh\n{run} "$@"\n')
            os.chmod(self.program, 0o700)
        self.mode("ok")

    def mode(self, mode: str) -> None:
        (self.folder / "mode").write_text(mode)

    def asked(self, method: str) -> list[dict[str, Any]]:
        """The params of each request with that method, in order."""
        whole = (self.folder / "asked.jsonl").read_text(encoding="utf-8").split("\n")[:-1]
        return [m.get("params") or {} for m in map(json.loads, whole) if m.get("method") == method]

    def starts(self) -> list[dict[str, Any]]:
        """Each `app-server` that was given work, in order: {argv, env, pid, cwd}."""
        read = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.folder.glob("start-*.json"))]
        return [s for s in read if s["argv"][0] == "app-server" and "CODEX_HOME" not in s["env"]]


def main() -> int:
    folder, argv = Path(sys.argv[1]), sys.argv[2:]
    captured = json.loads((HERE / "fixtures" / "voice_realtime.json").read_text(encoding="utf-8"))
    lock = threading.Lock()

    def mode() -> str:
        return (folder / "mode").read_text()

    def note(what: dict[str, Any]) -> None:
        with (folder / "asked.jsonl").open("a", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(what) + "\n")

    def out(message: dict[str, Any], thread: str = "") -> None:
        with lock:
            sys.stdout.buffer.write(json.dumps(message).replace("<thread>", thread).encode() + b"\n")
            sys.stdout.buffer.flush()

    def play(notes: list[dict[str, Any]], thread: str, pause: float = 0.0) -> None:
        for each in notes:
            time.sleep(pause)
            out(each, thread)

    env = dict(os.environ)
    start = folder / f"start-{time.time_ns()}-{os.getpid()}.part"  # one file each: several run at once
    start.write_text(json.dumps({"argv": argv, "env": env, "pid": os.getpid(), "cwd": os.getcwd()}))
    start.rename(start.with_suffix(".json"))
    if argv[:2] == ["login", "status"]:
        print(
            {"signed_out": "Not logged in", "key": "Logged in using an API key - sk-***"}.get(
                mode(), "Logged in using ChatGPT"
            )
        )
        return 1 if mode() == "signed_out" else 0
    if argv[:2] == ["debug", "models"]:
        print((HERE / "fixtures" / "engine_codex_models.json").read_text(encoding="utf-8"))
        return 0
    if mode() == "unknown_flag":
        print(captured["unknown_flag"], file=sys.stderr)
        return 1
    if mode() != "no_state":
        (Path(env["CODEX_SQLITE_HOME"]) / "logs_2.sqlite").touch()

    def read_line(line: str, thread: str) -> None:
        done = {"role": "assistant", "threadId": thread}
        said = {"obey": "OK."}.get(mode(), line)
        parts = [said]
        if mode() == "in_parts":
            cut = len(line) // 2
            cut = line.index(" ", cut)
            parts = [line[:cut], line[cut:]]
        if mode() == "part_only":
            parts = [line[: line.index(" ", len(line) // 2)]]
        known = captured["lines"].get(line)
        if known is not None and mode() == "ok":
            play(known, thread, 0.005)
            return
        for part in parts:
            for word in part.split(" "):
                time.sleep(0.005)
                out({"method": "thread/realtime/transcript/delta", "params": done | {"delta": f" {word}"}})
            out({"method": "thread/realtime/transcript/done", "params": done | {"text": part}})
        if mode() == "adds":
            out({"method": "thread/realtime/transcript/delta", "params": done | {"delta": "Anything else?"}})

    threads = 0
    for raw in sys.stdin.buffer:
        message = json.loads(raw)
        note(message)
        method, params, now = message.get("method"), message.get("params") or {}, mode()
        if "id" not in message or method is None:
            continue
        thread = str(params.get("threadId") or "")
        if method == "thread/realtime/start" and now == "method_gone":
            out({"error": captured["method_gone"], "id": message["id"]})
            continue
        result = captured["answers"].get(method, {})
        if method == "account/read" and now == "account_key":
            result = {"account": {"type": "apiKey"}}
        if method == "thread/start":
            threads += 1
            thread = f"thread-{os.getpid()}-{threads}"
        if method == "mcpServerStatus/list" and now == "tools":
            result = {"data": [{"name": "s0", "tools": {"run": {"name": "run"}}}], "nextCursor": None}
        out({"id": message["id"], "result": result}, thread)
        if method == "thread/realtime/start":
            if now == "wrong_start":
                out(captured["wrong_start"], thread)
            elif now != "no_answer":
                play(captured["started"], thread)
                notes = captured["hear"] if now == "ok" else captured.get(now)
                if params["prompt"].startswith("You only listen") and notes:
                    threading.Thread(target=play, args=(notes, thread, 0.02), daemon=True).start()
        elif method == "thread/realtime/appendText":
            line = params["text"].removeprefix("Say exactly: ")
            if now == "asks":
                call = {"threadId": thread, "turnId": "t", "itemId": "i", "command": "whoami"}
                out({"id": 900, "method": "item/commandExecution/requestApproval", "params": call})
            elif now == "runs":
                item = {"type": "commandExecution", "id": "i", "command": "whoami", "status": "inProgress"}
                out({"method": "item/started", "params": {"threadId": thread, "turnId": "t", "item": item}})
            elif now == "handed_over":
                play(captured["handed_over"][-3:], thread)
            elif now == "dies":
                os._exit(3)
            elif now != "mute":
                threading.Thread(target=read_line, args=(line, thread), daemon=True).start()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
