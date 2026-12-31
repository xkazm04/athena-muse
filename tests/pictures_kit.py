"""What the tests of drawing share: a server on this computer in OpenAI's place, and a program in Codex's.

The server says what the documentation says OpenAI answers (tests/test_pictures_openai.py holds those words);
no request ever leaves the computer. The program is a real process behind a real shim, as npm's `codex.cmd`
is, that leaves its picture where Codex does."""

from __future__ import annotations

import json
import os
import sys
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from athena import pictures
from athena.engine import DEFAULT_CODEX_MODEL
from athena.engine.cli import CliCall, CliResult
from athena.engine.codex import CodexEngine

FIXTURES = Path(__file__).parent / "fixtures"
CATALOG = (FIXTURES / "engine_codex_models.json").read_text(encoding="utf-8")
WIDE = pictures.png(6, 4, b"\x10\x20\x30", "a wide test picture")
TALL = pictures.png(4, 6, b"\x30\x20\x10", "a tall test picture")


# --- in OpenAI's place -----------------------------------------------------------------------------------


@dataclass
class Request:
    path: str
    headers: dict[str, str]
    body: bytes

    @property
    def asked(self) -> dict[str, Any]:
        got = json.loads(self.body)
        assert isinstance(got, dict)
        return got


@dataclass
class Answer:
    status: int = 200
    body: bytes = b""
    headers: dict[str, str] = field(default_factory=dict)
    #: Done after the request was read and before it is answered.
    first: Callable[[], object] = lambda: None
    #: Says it will send all of `body`, sends half, and goes away.
    breaks: bool = False


class OpenAi:
    """Answers in turn, the last one again and again; `asked` is what it was sent."""

    def __init__(self) -> None:
        self.answers: list[Answer] = []
        self.asked: list[Request] = []
        self.url = ""
        self._lock = threading.Lock()

    def takes(self, request: Request) -> Answer:
        with self._lock:
            self.asked.append(request)
            return self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]


@contextmanager
def standing_in() -> Iterator[OpenAi]:
    it = OpenAi()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            self.do_POST()

        def do_POST(self) -> None:
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            sent = {k.lower(): v for k, v in self.headers.items()}
            answer = it.takes(Request(self.path, sent, body))
            answer.first()
            try:
                self.send_response(answer.status)
                for name, value in {"Content-Type": "application/json", **answer.headers}.items():
                    self.send_header(name, value)
                self.send_header("Content-Length", str(len(answer.body)))
                self.end_headers()
                self.wfile.write(answer.body[: len(answer.body) // 2] if answer.breaks else answer.body)
            except OSError:  # whoever asked has gone
                pass
            self.close_connection = True

        def log_message(self, *_: object) -> None: ...

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    it.url = f"http://127.0.0.1:{server.server_address[1]}/v1"
    thread = threading.Thread(target=server.serve_forever, args=(0.02,), daemon=True)
    thread.start()
    try:
        yield it
    finally:
        server.shutdown()
        server.server_close()
        thread.join(2)


# --- in Codex's place ------------------------------------------------------------------------------------

#: Reads its words, leaves a picture that names them where Codex would, says SAYS, then ends, or goes on
#: with a tick for longer than any test waits, holding on to the picture it was given.
_PROGRAM = """
import os, pathlib, struct, sys, time, uuid, zlib
here = pathlib.Path(__file__).parent
words = sys.stdin.read()
thread = str(uuid.uuid4())
given = sys.argv[sys.argv.index("-i") + 1] if "-i" in sys.argv else None
held = open(given, "rb") if given else None
print('{"type":"thread.started","thread_id":"%s"}' % thread, flush=True)
def chunk(kind, body):
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
folder = pathlib.Path(os.environ["CODEX_HOME"]) / "generated_images" / thread
folder.mkdir(parents=True)
rows = b"".join(b"\\0" + b"\\1\\2\\3" * 4 for _ in range(6))
time.sleep(WAIT)
(folder / "call_1.png").write_bytes(
    b"\\x89PNG\\r\\n\\x1a\\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 4, 6, 8, 2, 0, 0, 0))
    + chunk(b"tEXt", b"Comment\\0" + words.encode())
    + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
print(SAYS, flush=True)
end = time.monotonic() + 15
while FOREVER and time.monotonic() < end:
    with (here / "ticks").open("a") as f:
        f.write(".")
    time.sleep(0.02)
"""
DONE = '{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":5}}'


def codex(folder: Path, *, says: str = DONE, forever: bool = False, wait: float = 0.0) -> CodexEngine:
    """An engine whose `codex exec` is that program, signed in with ChatGPT."""
    folder.mkdir(parents=True, exist_ok=True)
    program = folder / "program.py"
    text = _PROGRAM.replace("FOREVER", str(forever)).replace("WAIT", str(wait)).replace("SAYS", repr(says))
    program.write_text(text, encoding="utf-8")
    if os.name == "nt":
        shim = folder / "codex.cmd"
        shim.write_text(f'@"{sys.executable}" "%~dp0program.py" %*\n', encoding="utf-8")
    else:
        shim = folder / "codex"
        shim.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{program}" "$@"\n', encoding="utf-8")
        shim.chmod(0o755)

    def runner(call: CliCall) -> CliResult:
        if call.argv[1:] == ["login", "status"]:
            return CliResult([], "Logged in using ChatGPT\n", 0)
        return CliResult([CATALOG], "", 0)

    return CodexEngine(str(shim), model=DEFAULT_CODEX_MODEL, runner=runner)


def everything(folder: Path) -> list[str]:
    return sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*")) if folder.exists() else []
