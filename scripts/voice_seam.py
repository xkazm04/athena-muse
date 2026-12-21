"""The voice's live seam: a real daemon, the real programs, and no person speaking.

    uv run python scripts/voice_seam.py chatgpt --playwright <node_modules/playwright> --ask <speech.wav>
        --words "<what it says>"
    uv run python scripts/voice_seam.py device --ask <speech.wav>
    uv run python scripts/voice_seam.py lines --playwright <...> --lines <file, one line each>

`chatgpt`: a page in headless Chrome (voice_seam.cjs) opens a session that hears the speech file and one
that reads two lines, one with an amount, on the person's ChatGPT plan; then the daemon is ended and no
program of it may be left. `lines` reads the lines given and reports which were said exactly. `device`:
downloads both sides into the throwaway folder (about 530 MB), hears the speech file, says two lines and
hears each back, then removes the files through the daemon. `--reuse <folder>` keeps the data folder of
`device` between runs.

The daemon gets its own port and a temporary data folder and is ended with its process tree. `chatgpt`
and `lines` use the person's plan: one short voice session each per run (two for `chatgpt`).
"""

from __future__ import annotations

import argparse
import array
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import wave
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from athena.voice import exact  # noqa: E402

TOKEN = "voice-seam"
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
LINES = [
    "Your report is ready, and two cards wait for your signature.",
    "The invoice from Kestrel Print is €412.50, due on Friday.",
]


class Daemon:
    def __init__(self, port: int, data: Path, page_port: int) -> None:
        self.port = port
        env = {**os.environ, "ATHENA_TOKEN": TOKEN, "ATHENA_TWIN_POLL": "0", "PYTHONPATH": str(ROOT / "src")}
        env["ATHENA_EXTRA_ORIGINS"] = f"http://127.0.0.1:{page_port}"
        argv = [sys.executable, "-m", "athena.server", "--data", str(data), "--port", str(port), "--no-peer"]
        group = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
        self.proc = subprocess.Popen(
            argv, cwd=ROOT, env=env, stdout=subprocess.PIPE, text=True, creationflags=group
        )
        assert self.proc.stdout is not None
        if "listening" not in self.proc.stdout.readline():
            raise RuntimeError("the daemon did not start")

    def ask(self, method: str, path: str, body: Any = None, raw: bytes | None = None) -> tuple[int, Any]:
        data = raw if raw is not None else (None if body is None else json.dumps(body).encode())
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, method=method)
        request.add_header("Authorization", f"Bearer {TOKEN}")
        request.add_header("Content-Type", "audio/wav" if raw is not None else "application/json")
        try:
            with urllib.request.urlopen(request, timeout=200) as r:
                status, got, kind = r.status, r.read(), r.headers.get("Content-Type", "")
        except urllib.error.HTTPError as e:
            status, got, kind = e.code, e.read(), e.headers.get("Content-Type", "")
        return status, json.loads(got) if "json" in kind else got

    def children(self) -> list[str]:
        """The names of the processes below the daemon."""
        script = (
            "$all = Get-CimInstance Win32_Process; $ids = @(ROOT); $out = @(); "
            "while ($ids) { $kids = $all | Where-Object { $ids -contains $_.ParentProcessId }; "
            '$out += $kids | ForEach-Object { "$($_.ProcessId) $($_.Name)" }; $ids = $kids.ProcessId }; $out'
        ).replace("ROOT", str(self.proc.pid))
        done = subprocess.run(
            ["powershell", "-NoProfile", "-Command", script], capture_output=True, text=True
        )
        return [line for line in done.stdout.splitlines() if line.strip()]

    def end(self) -> float:
        """Asks the daemon to end the way the app does (Ctrl+Break on Windows), then makes sure."""
        started = time.monotonic()
        self.proc.send_signal(signal.CTRL_BREAK_EVENT if os.name == "nt" else signal.SIGTERM)
        with suppress(subprocess.TimeoutExpired):
            self.proc.wait(timeout=20)
        return time.monotonic() - started

    def kill(self) -> None:
        if self.proc.poll() is None and os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(self.proc.pid)], capture_output=True)
        if self.proc.poll() is None:
            self.proc.kill()


def alive(processes: list[str]) -> list[str]:
    """Which of `<pid> <name>` still run, as the same program."""
    left = []
    for entry in processes:
        pid, _, name = entry.partition(" ")
        done = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True)
        if name.lower()[:20] in done.stdout.lower():
            left.append(entry)
    return left


@contextmanager
def running(options: argparse.Namespace, data: Path) -> Iterator[Daemon]:
    daemon = Daemon(options.port, data, options.port + 1)
    try:
        yield daemon
    finally:
        daemon.kill()


def show(what: str, ok: bool, seen: Any = "") -> bool:
    print(
        ("PASS " if ok else "FAIL ")
        + what
        + (f"  {json.dumps(seen, ensure_ascii=False)}" if seen != "" else "")
    )
    return ok


def page(options: argparse.Namespace, sessions: list[dict[str, Any]], limit_s: int) -> list[dict[str, Any]]:
    config = {
        "playwright": options.playwright,
        "chrome": options.chrome,
        "page_port": options.port + 1,
        "api": f"http://127.0.0.1:{options.port}",
        "token": TOKEN,
        "ask": str(Path(options.ask).resolve()) if options.ask else "",
        "limit_ms": limit_s * 1000,
        "sessions": sessions,
    }
    script = str(ROOT / "scripts" / "voice_seam.cjs")
    done = subprocess.run(["node", script], input=json.dumps(config).encode(), capture_output=True)
    return [json.loads(line) for line in done.stdout.decode().splitlines() if line.startswith("{")]


def chatgpt(options: argparse.Namespace, data: Path) -> bool:
    with running(options, data) as daemon:
        ok = show(
            "chosen", daemon.ask("POST", "/settings/voice", {"hear": "chatgpt", "speak": "chatgpt"})[0] == 200
        )
        status = daemon.ask("GET", "/voice")[1]
        ok &= show(
            "both ready", status["hear"]["state"] == status["speak"]["state"] == "ready", status["hear"]
        )
        hear = {"side": "hear", "spokenMs": spoken_ms(options.ask)}
        started = daemon.children()
        ok &= show("no program before the first session", not [c for c in started if "codex" in c], started)
        for got in page(options, [hear, {"side": "speak", "lines": LINES}], 55):
            if got.get("side") == "hear":
                heard = got.get("heard", [])
                once = len(heard) == 1 and got["ended"] == [""] and got["told_early"] == 0
                ok &= show("heard once, after the person had finished", once, got)
                if options.words:  # which words, not only that there were some
                    ok &= show("every word heard", bool(heard) and exact.same(heard[0], options.words), heard)
            else:
                right = [line.get("exact") for line in got.get("lines", [])]
                ok &= show("both lines said exactly, in order", right == [True, True] and got["order"], got)
        programs = daemon.children()
        ok &= show("one program, warm", len([c for c in programs if "codex.exe" in c]) == 1, programs)
        on = daemon.ask("POST", "/settings/local-only", {"local_only": True})[0]
        refused = daemon.ask("POST", "/voice/session", {"side": "hear", "sdp": "v=0\r\nm=audio 9 x\r\n"})
        ok &= show("local-only refuses a session", on == 200 and refused[0] == 503, refused[1])
        time.sleep(1)
        ok &= show(
            "local-only ended the program", not alive([c for c in programs if "codex" in c or "node" in c])
        )
        took = daemon.end()
        ok &= show("the daemon ended by itself", daemon.proc.poll() is not None, round(took, 1))
    return ok


def spoken_ms(recording: str) -> int:
    """From the first sound of the speech file to its last: when the person would let go of the key."""
    with wave.open(recording) as w:
        hz, samples = w.getframerate() * w.getnchannels(), array.array("h", w.readframes(w.getnframes()))
    step = hz // 100
    loud = [i for i in range(0, len(samples), step) if max(map(abs, samples[i : i + step])) > 655]
    return (loud[-1] - loud[0]) * 1000 // hz


def lines(options: argparse.Namespace, data: Path) -> bool:
    given = [x for x in Path(options.lines).read_text(encoding="utf-8").splitlines() if x.strip()]
    with running(options, data) as daemon:
        daemon.ask("POST", "/settings/voice", {"speak": "chatgpt"})
        for got in page(options, [{"side": "speak", "lines": given}], options.limit):
            print(json.dumps({k: v for k, v in got.items() if k != "lines"}))
            for line in got.get("lines", []):
                print(json.dumps(line, ensure_ascii=False))
        daemon.end()
    return True


def resampled(sound: bytes, hz: int = 16000) -> bytes:
    """A WAV as 16 kHz mono 16-bit, by nearest sample: enough for a test's own speech."""
    with wave.open(io.BytesIO(sound)) as w:
        step, channels = w.getframerate() / hz, w.getnchannels()
        samples = array.array("h", w.readframes(w.getnframes()))[::channels]
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(hz)
        w.writeframes(
            array.array("h", [samples[int(i * step)] for i in range(int(len(samples) / step))]).tobytes()
        )
    return out.getvalue()


def device(options: argparse.Namespace, data: Path) -> bool:
    with running(options, data) as daemon:
        status = daemon.ask("POST", "/settings/voice", {"hear": "on_device", "speak": "on_device"})[1]
        ok = True
        if status["hear"]["state"] != "ready" or status["speak"]["state"] != "ready":
            ok &= show(
                "nothing here yet", status["hear"]["state"] == "absent", [status["hear"], status["speak"]]
            )
            started = time.monotonic()
            for side in ("hear", "speak"):
                daemon.ask("POST", "/voice/install", {"side": side, "size_mb": status[side]["size_mb"]})
            seen: list[int] = []
            while (
                "installing"
                in (status := daemon.ask("GET", "/voice")[1])["hear"]["state"] + status["speak"]["state"]
            ):
                seen.append(status["speak"].get("progress", 100))
                time.sleep(1)
            ok &= show(
                "downloads rose", seen == sorted(seen), [seen[0], seen[-1], round(time.monotonic() - started)]
            )
        ok &= show("both ready", status["hear"]["state"] == status["speak"]["state"] == "ready", status)
        started = time.monotonic()
        got = daemon.ask("POST", "/voice/hear", raw=resampled(Path(options.ask).read_bytes()))
        ok &= show(
            "the speech file",
            got[0] == 200 and got[1]["heard"],
            [got[1], round(time.monotonic() - started, 1)],
        )
        silent = io.BytesIO()
        with wave.open(silent, "wb") as w:
            w.setparams((1, 2, 16000, 0, "NONE", ""))
            w.writeframes(bytes(64000))
        got = daemon.ask("POST", "/voice/hear", raw=silent.getvalue())
        ok &= show("silence", got[1] == {"text": "", "heard": False, "sound": False}, got[1])
        for line in [*LINES, '--sid=26 is what "Zoë" typed, for €1,250']:
            started = time.monotonic()
            code, sound = daemon.ask("POST", "/voice/say", {"text": line})
            said = round(time.monotonic() - started, 1)
            back = daemon.ask("POST", "/voice/hear", raw=resampled(sound))[1] if code == 200 else sound
            ok &= show("said and heard back", code == 200 and back["heard"], [line, back, said])
        left = [p.name for p in (data / "voice" / "tmp").iterdir()]
        ok &= show("no recording left", not left, left)
        if not options.reuse:
            for side in ("hear", "speak"):
                status = daemon.ask("DELETE", f"/voice/install?side={side}")[1]
            left = [p.name for p in (data / "voice").iterdir() if p.name != "tmp"]
            ok &= show(
                "removed", status["hear"]["state"] == status["speak"]["state"] == "absent" and not left, left
            )
        daemon.end()
    return ok


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    parser.add_argument("what", choices=["chatgpt", "device", "lines"])
    parser.add_argument("--port", type=int, default=8862)
    parser.add_argument("--playwright", default="playwright", help="the node package, or its folder")
    parser.add_argument("--chrome", default=CHROME)
    parser.add_argument("--words", help="what the speech file says: with it, `chatgpt` checks every word")
    parser.add_argument("--ask", default="", help="a WAV with someone speaking")
    parser.add_argument("--lines", default="")
    parser.add_argument("--limit", type=int, default=58, help="seconds for `lines`")
    parser.add_argument("--reuse", default="", help="a data folder kept between runs")
    options = parser.parse_args()
    run = {"chatgpt": chatgpt, "device": device, "lines": lines}[options.what]
    if options.reuse:
        return 0 if run(options, Path(options.reuse)) else 1
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        return 0 if run(options, Path(tmp) / "data") else 1


if __name__ == "__main__":
    raise SystemExit(main())
