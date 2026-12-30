"""The seam of Athena renewing herself: the real service, the real helper and real tries, on a folder, an
address and data of their own.

    uv run python scripts/renewal_seam.py [--port 17651] [--only light,whole,broken,killed] [--keep]

A copy of this checkout as it stands, uncommitted work included, becomes "the origin", and a clone of that
is the folder she runs from. The app is a stand-in (`APP`), committed there in the place of the launcher:
it starts the service with `uv run`, stands aside and ends on the word of a renewal as the shell does
(`daemon.rs`, whose own tests hold it to that), and opens no window. So the shell itself is not walked
here: a real one would build for minutes, take the person's keys and put its window in front of them.

light    a change of Python alone, with an agent at work: only the service starts again, the work goes on
whole    a change of the packages: the app ends too, and comes back hidden as it was
broken   a version that passes its try and does not stand in the folder: back, with the data of before
killed   the helper ended in the middle of moving the folder: the next start finishes

Each does its own try, which installs and builds everything: some minutes each. Nothing of the person's own
Athena is touched, and nothing is sent anywhere but to a folder.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from contextlib import closing
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
FLAGS = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0

#: The launcher and the shell in one: what `app.mjs` and `daemon.rs` do for a renewal, and nothing else.
APP = r"""
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unfinished, working } from "../../../scripts/renew.mjs";
const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const data = process.env.SEAM_DATA;
const folder = join(data, "renewal");
const hidden = process.argv.includes("--background");
mkdirSync(folder, { recursive: true });
const say = (what) => appendFileSync(join(data, "app.seen"), JSON.stringify({ what, pid: process.pid, hidden, at: Date.now() }) + "\n");
const order = unfinished(folder, repo);
if (order && process.env.RENEW_ORDER !== order.id && !/starting$/.test(order.step)) {
  if (!working(folder)) spawn(process.execPath, [join(folder, "renew.mjs"), folder], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  say("left to the helper");
  process.exit(0);
}
writeFileSync(join(folder, "app.json"), JSON.stringify({ pid: process.pid, at: Date.now() }));
const asked = () => {
  const file = join(folder, "hold");
  const stat = statSync(file, { throwIfNoEntry: false });
  return stat && Date.now() - stat.mtimeMs < 60000 ? readFileSync(file, "utf8").trim() : "";
};
let child = null;
let wait = 0;
const env = { ...process.env, ATHENA_RENEWS: String(process.pid) };
delete env.VIRTUAL_ENV;
say("app");
setInterval(() => {
  const word = asked();
  if (word === "quit" || existsSync(join(data, "end"))) {
    if (word === "quit") writeFileSync(join(folder, "window"), hidden || existsSync(join(data, "tray")) ? "hidden" : "shown");
    if (child) spawnSync(process.platform === "win32" ? "taskkill" : "kill", process.platform === "win32" ? ["/PID", String(child.pid), "/T", "/F"] : ["-9", String(child.pid)], { windowsHide: true });
    say(word ? "asked to end" : "ended");
    process.exit(0);
  }
  if (child || word || Date.now() < wait) return;
  rmSync(join(data, "daemon.json"), { force: true });
  say("service");
  child = spawn("uv", ["run", "--project", repo, "athena-daemon", "--data", data, "--port", process.env.SEAM_PORT, "--no-peer"], { env, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  child.stderr.on("data", (b) => appendFileSync(join(data, "service.log"), b));
  child.on("exit", () => ((child = null), (wait = Date.now() + 1000)));
}, 200);
"""

#: An agent: the first time it does half its work and hangs, then it ends as a real one does.
AGENT = """
import json, pathlib, sys, time
at = pathlib.Path(__file__).parent
if "acceptEdits" not in sys.argv:  # what of the plan is used: nobody knows
    sys.exit(1)
sys.stdin.read()
first = not (at / "began").exists()
(at / "began").write_text("x")
pathlib.Path("HALF.md" if first else "REST.md").write_text("done\\n")
if first:
    time.sleep(3600)
print((at / "stream.jsonl").read_text(encoding="utf-8"))
"""


def git(at: Path, *args: str) -> str:
    who = ["-c", "user.name=seam", "-c", "user.email=seam@example.invalid", "-c", "core.longpaths=true"]
    done = subprocess.run(
        ["git", *who, *args], cwd=at, capture_output=True, text=True, encoding="utf-8", creationflags=FLAGS
    )
    if done.returncode != 0:
        raise RuntimeError(f"git {args[0]}: {done.stderr.strip()[:500]}")
    return done.stdout.strip()


def tool(at: Path, *args: str) -> None:
    env = {k: v for k, v in os.environ.items() if k.upper() != "VIRTUAL_ENV"}
    done = subprocess.run(
        [shutil.which(args[0]) or args[0], *args[1:]],
        cwd=at, env={**env, "CI": "true"}, capture_output=True, text=True, encoding="utf-8", errors="replace",
        creationflags=FLAGS,
    )  # fmt: skip
    if done.returncode != 0:
        raise RuntimeError(f"{' '.join(args)}: {(done.stderr or done.stdout)[-1500:]}")


def until[T](done: Callable[[], T], what: str, seconds: float) -> T:
    end = time.monotonic() + seconds
    while True:
        try:
            if found := done():
                return found
        except (OSError, ValueError, KeyError):  # she is away, or a file is being written
            pass
        if time.monotonic() > end:
            raise TimeoutError(what)
        time.sleep(0.25)


class Seam:
    def __init__(self, root: Path, port: int) -> None:
        self.origin, self.far, self.here = root / "origin.git", root / "far", root / "here"
        self.data, self.port, self.root = root / "data", port, root
        self.results: list[bool] = []
        self.agent = root / "agent"

    def step(self, name: str, ok: bool, seen: Any = "") -> None:
        self.results.append(ok)
        told = "" if ok else "  " + json.dumps(seen, ensure_ascii=False, default=str)[:900]
        print(f"{'PASS' if ok else 'FAIL'} {name}{told}", flush=True)

    # --- the three folders ----------------------------------------------------------------------------

    def make(self) -> None:
        git(self.root, "clone", "-q", "--no-hardlinks", str(ROOT), str(self.far))
        git(self.far, "checkout", "-q", "-B", "main", git(ROOT, "rev-parse", "HEAD"))
        mine = git(ROOT, "ls-files", "-z", "--modified", "--others", "--deleted", "--exclude-standard")
        for name in {n for n in mine.split("\0") if n}:
            (self.far / name).unlink(missing_ok=True)
            if (ROOT / name).is_file():
                (self.far / name).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / name, self.far / name)
        (self.far / "apps/desktop/scripts/app.mjs").write_text(APP, encoding="utf-8")
        git(self.far, "add", "-A")
        git(self.far, "commit", "-qm", "as it stands, with a stand-in for the app")
        git(self.root, "init", "-q", "--bare", "-b", "main", str(self.origin))
        git(self.far, "remote", "set-url", "origin", str(self.origin))
        git(self.far, "push", "-q", "origin", "main")
        git(self.root, "clone", "-q", str(self.origin), str(self.here))
        tool(self.here, "uv", "sync", "--frozen")
        tool(self.here, "pnpm", "install", "--frozen-lockfile")
        self.data.mkdir()
        self.agent.mkdir()
        (self.agent / "agent.py").write_text(AGENT, encoding="utf-8")
        shutil.copyfile(ROOT / "tests/fixtures/runs_claude.jsonl", self.agent / "stream.jsonl")
        (self.agent / "claude.cmd").write_text(
            f'@"{sys.executable}" "%~dp0agent.py" %*\r\n', encoding="utf-8"
        )
        (self.agent / "claude").write_text(
            f'#!/bin/sh\nexec "{sys.executable}" "$(dirname "$0")/agent.py" "$@"\n',
            encoding="utf-8",
            newline="\n",
        )
        (self.agent / "claude").chmod(0o755)

    def version(self, title: str, files: dict[str, Callable[[str], str]]) -> str:
        for name, change in files.items():
            path = self.far / name
            path.write_text(
                change(path.read_text(encoding="utf-8") if path.exists() else ""), encoding="utf-8"
            )
        git(self.far, "add", "-A")
        git(self.far, "commit", "-qm", title)
        git(self.far, "push", "-q", "origin", "main")
        return git(self.far, "rev-parse", "HEAD")

    @property
    def head(self) -> str:
        return git(self.here, "rev-parse", "HEAD")

    # --- her ------------------------------------------------------------------------------------------

    def open(self) -> None:
        env = {
            k: v
            for k, v in os.environ.items()
            if not k.upper().startswith(("ATHENA_", "VIRTUAL_ENV", "META_"))
        }
        env.update(
            PATH=str(self.agent) + os.pathsep + env.get("PATH", ""),
            SEAM_DATA=str(self.data), SEAM_PORT=str(self.port), ATHENA_ENGINE="simulated", ATHENA_TWIN_POLL="30",
        )  # fmt: skip
        app = self.here / "apps/desktop/scripts/app.mjs"
        with (self.root / "app.log").open("ab") as log:
            subprocess.Popen(["node", str(app)], env=env, stdout=log, stderr=log, creationflags=FLAGS)

    def ask(self, method: str, path: str, body: Any = None) -> Any:
        at = json.loads((self.data / "daemon.json").read_text(encoding="utf-8"))
        asked = urllib.request.Request(
            f"http://127.0.0.1:{at['port']}{path}", method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Authorization": f"Bearer {at['token']}", "Content-Type": "application/json"},
        )  # fmt: skip
        try:
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(
                asked, timeout=30
            ) as answer:
                return json.load(answer)
        except urllib.error.HTTPError as e:
            return json.loads(e.read())

    def up(self, commit: str, seconds: float = 120) -> dict[str, Any]:
        def there() -> Any:
            view = self.ask("GET", "/renewal")
            return view if view["version"] == commit[:8] and view["state"] != "switching" else None

        return until(there, f"she runs as {commit[:8]}", seconds)

    def agree(self) -> None:
        self.ask("POST", "/renewal", {"on": True, "origin": self.ask("GET", "/renewal")["origin"]})

    def seen(self, what: str) -> list[dict[str, Any]]:
        lines = (self.data / "app.seen").read_text(encoding="utf-8").splitlines()
        return [x for x in map(json.loads, lines) if x["what"] == what]

    def listen(self) -> None:
        at = json.loads((self.data / "daemon.json").read_text(encoding="utf-8"))
        url = f"http://127.0.0.1:{at['port']}/events?token={at['token']}"
        with contextlib.suppress(OSError), urllib.request.urlopen(url, timeout=3600) as told:
            while told.read(1):
                pass

    def close(self) -> None:
        if not self.data.is_dir():
            return
        (self.data / "end").touch()
        time.sleep(3)
        lock = self.data / "renewal" / "lock"
        if lock.exists():  # ours by its place: the folder is this run's own
            end(int(json.loads(lock.read_text(encoding="utf-8"))["pid"]))

    # --- a project with work --------------------------------------------------------------------------

    def works(self) -> str:
        """A project whose agent has done half of a goal and is at it."""
        folder = self.root / "project"
        folder.mkdir()
        git(folder, "init", "-q", "-b", "main")
        (folder / "README.md").write_text("# Small\n", encoding="utf-8")
        git(folder, "add", "-A")
        git(folder, "commit", "-qm", "first")
        space = str(self.ask("POST", "/spaces", {"name": "Small", "brief": "x"})["id"])
        goal = {"id": "g1", "priority": "p1", "title": "Two files", "done_when": "both", "status": "queued"}
        body = {
            "priorities": [{"id": "p1", "title": "One", "why": "x"}], "goals": [goal], "autonomy": "written",
            "containment": "none", "agents": ["claude_code"], "checks": [], "setup": [], "unsandboxed_agreed": True,
        }  # fmt: skip
        with closing(sqlite3.connect(self.data / "athena.db", timeout=20)) as db, db:
            row = (space, str(folder), json.dumps(body), "2026-12-30", "2026-12-30")
            db.execute("INSERT INTO open_projects VALUES (?,?,?,?,?)", row)
            db.execute("UPDATE spaces SET life = 'open' WHERE id = ?", (space,))
        began = self.ask("POST", f"/spaces/{space}/runs", {"goal": "g1"})
        if "run" not in began:
            raise RuntimeError(json.dumps(began))
        until(lambda: (self.agent / "began").exists(), "the agent works", 60)
        return space

    def runs(self, space: str) -> list[dict[str, Any]]:
        return list(self.ask("GET", f"/spaces/{space}/runs")["runs"])


def end(pid: int) -> None:
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/PID", str(pid), "/F"], capture_output=True, creationflags=FLAGS)
    else:
        subprocess.run(["kill", "-9", str(pid)], capture_output=True)


#: Where the tables of the data begin.
TABLES = '_TABLES = """'
NOTE = "src/athena/renewal/__init__.py"


def light(seam: Seam) -> None:
    space = seam.works()
    # the wait is a setting of the person's: here she waits for nothing
    seam.ask("POST", "/usage/settings", {"key": "update_wait_min", "value": 0})
    before, apps = seam.head, len(seam.seen("app"))
    listening = threading.Thread(target=seam.listen, daemon=True)  # as a window does, without an end
    listening.start()
    to = seam.version("A light one", {NOTE: lambda t: t + "\n# light\n"})
    (seam.here / "notes.txt").write_text("mine\n", encoding="utf-8")
    seam.ask("POST", "/renewal", {"now": True})
    began = time.monotonic()
    until(lambda: (seam.data / "renewal" / "order.json").exists(), "it was tried", 1500)
    print(f"     tried in {time.monotonic() - began:.0f} s", flush=True)
    began = time.monotonic()
    view = seam.up(to)
    print(f"     switched in {time.monotonic() - began:.0f} s", flush=True)
    seam.step("light: the newer version runs", seam.head == to and view["was"] == before[:8], view)
    seam.step("light: the app stayed", len(seam.seen("app")) == apps and not seam.seen("asked to end"))
    seam.step("light: what was mine is there", (seam.here / "notes.txt").read_text() == "mine\n")
    ended = until(
        lambda: r if len(r := seam.runs(space)) > 1 and r[0]["status"] != "running" else None, "the work", 120
    )
    first, last = ended[-1], ended[0]
    seam.step("light: the work was stopped and kept", first["reason_code"]["code"] == "runs.renewed", ended)
    went = (
        last["status"] == "review" and last.get("continues") == first["id"] and last["changed"]["files"] == 2
    )
    seam.step("light: it went on once, on what was done", went and len(ended) == 2, ended)
    asleep = seam.ask("GET", "/status")["asleep"]
    seam.step("light: nobody is told that something was missed", asleep == [], asleep)


def whole(seam: Seam) -> None:
    (seam.data / "tray").touch()
    apps = seam.seen("app")
    to = seam.version(
        "A change of the packages", {"apps/desktop/package.json": lambda t: t.replace('"0.1.0"', '"0.1.1"')}
    )
    seam.ask("POST", "/renewal", {"now": True})
    until(lambda: (seam.data / "renewal" / "order.json").exists(), "it was tried", 1500)
    began = time.monotonic()
    seam.up(to, 400)
    print(f"     switched in {time.monotonic() - began:.0f} s", flush=True)
    now = seam.seen("app")
    seam.step(
        "whole: the newer version runs in a new app", seam.head == to and len(now) == len(apps) + 1, now
    )
    seam.step("whole: hidden as it was", now[-1]["hidden"] is True, now)


def broken(seam: Seam) -> None:
    """It stands when it is tried and not in the folder: it looks where it lies. It has a newer version of the
    data too, which the version from before would refuse."""
    before = seam.head
    falls = (
        '    if (Path(__file__).parents[2] / ".git").is_dir():\n'
        '        raise SystemExit("it does not stand here")\n'
    )
    begins = '    token = os.environ.get("ATHENA_TOKEN")'
    seam.ask("POST", "/spaces", {"name": "Said before", "brief": "x"})
    seam.version(
        "One that does not stand",
        {
            "src/athena/server.py": lambda t: t.replace(begins, falls + begins, 1),
            "src/athena/store.py": lambda t: t.replace(
                TABLES, f"{TABLES}\nCREATE TABLE IF NOT EXISTS seam(x TEXT);", 1
            ),
        },
    )
    seam.ask("POST", "/renewal", {"now": True})
    until(lambda: (seam.data / "renewal" / "order.json").exists(), "it was tried", 1500)
    began = time.monotonic()

    def back() -> Any:
        view = seam.ask("GET", "/renewal")
        return view if view["state"] == "failed" else None

    view = until(back, "she went back", 900)
    print(f"     back in {time.monotonic() - began:.0f} s", flush=True)
    seam.step("broken: the one from before runs", seam.head == before and view["version"] == before[:8], view)
    seam.step("broken: it says why", view["reason_code"]["code"] == "renewal.back_data", view)
    names = [s["name"] for s in seam.ask("GET", "/spaces")["spaces"]]
    seam.step("broken: what was said is there", "Said before" in names, names)
    seam.ask("POST", "/renewal", {"now": True})
    time.sleep(8)
    seam.step("broken: it is not tried again", seam.ask("GET", "/renewal")["state"] == "failed")


def killed(seam: Seam) -> None:
    to = seam.version("The helper dies", {
        "src/athena/server.py": lambda t: t.replace("raise SystemExit(\"it does not stand here\")", "pass"),
        "apps/desktop/package.json": lambda t: t.replace('"0.1.1"', '"0.1.2"'),
    })  # fmt: skip
    seam.ask("POST", "/renewal", {"now": True})
    order = seam.data / "renewal" / "order.json"
    until(lambda: json.loads(order.read_text(encoding="utf-8"))["step"] == "packages", "it moves", 1500)
    end(int(json.loads((seam.data / "renewal" / "lock").read_text(encoding="utf-8"))["pid"]))
    time.sleep(5)
    seam.step("killed: nobody is up", json.loads(order.read_text(encoding="utf-8")).get("ended") is None)
    seam.open()
    seam.up(to, 400)
    seam.step("killed: the next start finishes it", seam.head == to)
    seam.step("killed: it was left to the helper", len(seam.seen("left to the helper")) == 1)


WALKS = {"light": light, "whole": whole, "broken": broken, "killed": killed}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=17651)
    parser.add_argument("--only", default=",".join(WALKS))
    parser.add_argument("--keep", action="store_true", help="leave the folder, for a look at its logs")
    opts = parser.parse_args()
    root = Path(tempfile.mkdtemp(prefix="renewal-seam-"))
    seam = Seam(root, opts.port)
    try:
        seam.make()
        seam.open()
        seam.up(seam.head)
        seam.agree()
        for name in opts.only.split(","):
            WALKS[name](seam)
    except (TimeoutError, OSError, ValueError, KeyError, IndexError, RuntimeError) as wrong:
        seam.step(f"{type(wrong).__name__}: {wrong}", False)
    finally:
        seam.close()
        if not seam.results or not all(seam.results) or opts.keep:
            print(f"the logs are in {root}")
            for name in ("renewal/renew.log", "renewal/try.log", "service.log", "renewal/app.log"):
                if (seam.data / name).exists():
                    print(
                        f"--- {name}\n{(seam.data / name).read_text(encoding='utf-8', errors='replace')[-2500:]}"
                    )
        else:
            for _ in range(10):
                shutil.rmtree(f"\\\\?\\{root}" if sys.platform == "win32" else root, ignore_errors=True)
                if not root.exists():
                    break
                time.sleep(1)
    print(f"{sum(seam.results)} of {len(seam.results)}")
    return 0 if seam.results and all(seam.results) else 1


if __name__ == "__main__":
    sys.exit(main())
