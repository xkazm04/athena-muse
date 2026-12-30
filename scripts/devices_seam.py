"""The seam of connecting two of a person's own computers: two real Athenas and the real private network.

    uv run python scripts/devices_seam.py [--ports 17591,17592] [--only connect,both,restart,decline]

Starts two daemons, each a process of its own on a throwaway data folder with the simulated engine, both on
this computer's own Tailscale address. So the client is the real one, asked whose computer calls; the sockets,
the listener and the `athena-devices` command line are the real ones; and one computer plays both. What only
two computers can show (the firewall, a computer that sleeps, two clocks) is not shown here.

1. connect: one asks through the command line, each person approves once, both hold each other's key; then the
   check, whose lines are read one by one;
2. both: both ask at the same time, and still each approves once;
3. restart: the other Athena is ended while its card waits and started again: the card is there again;
4. decline: the one that asked hears it, and is not shown again at once.

Two runs may go side by side, each with ports of its own.

The person's own data, their Athena and its port are not touched. Both daemons are ended with their trees.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from contextlib import closing
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
TOKEN = "devices-seam"
WAIT_S = 40.0
#: One process: a daemon that looks for the other Athena on the other's port, as two on one computer must.
CHILD = """
import sys
from athena.peer.connect import Connecting
from athena.server import main
was = Connecting.__init__
def init(self, host):
    was(self, host)
    self.port = int(sys.argv[1])
Connecting.__init__ = init
main(sys.argv[2:])
"""
#: What the check is expected to say between two Athenas with nothing in them.
EXPECTED = {
    "hello_out": "works", "hello_back": "works", "build": "works", "memory": "works",
    "message": "not_ready", "apps": "not_ready", "work": "not_ready",
}  # fmt: skip


class Side:
    def __init__(self, name: str, data: Path, port: int, other: int) -> None:
        self.name, self.data, self.port, self.other = name, data, port, other
        self.process: subprocess.Popen[bytes] | None = None

    def start(self) -> None:
        (self.data / "daemon.json").unlink(missing_ok=True)
        env = {k: v for k, v in os.environ.items() if not k.startswith(("ATHENA_", "META_", "ANTHROPIC_"))}
        env |= {"ATHENA_TOKEN": TOKEN, "ATHENA_ENGINE": "simulated"}
        argv = [sys.executable, "-c", CHILD, str(self.other), "--data", str(self.data)]
        with (self.data.parent / f"{self.name}.log").open("ab") as log:
            self.process = subprocess.Popen(
                [*argv, "--peer-port", str(self.port)], cwd=ROOT, env=env, stdout=log, stderr=log
            )
        until(lambda: self.up(), "she starts")
        self.ask("PUT", "/devices/self", {"name": self.name})
        until(lambda: self.devices()["listener"]["up"], "she listens on the private network")

    def up(self) -> bool:
        try:
            return self.ask("GET", "/devices")["ok"] is True
        except (OSError, ValueError, KeyError):
            return False

    def end(self) -> None:
        if self.process is None or self.process.poll() is not None:
            return
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(self.process.pid)], capture_output=True)
        else:
            self.process.kill()
        self.process.wait(10)

    def ask(self, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        hand = json.loads((self.data / "daemon.json").read_text(encoding="utf-8"))
        data = None if body is None else json.dumps(body).encode()
        headers = {"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"}
        url = f"http://127.0.0.1:{hand['port']}{path}"
        request = urllib.request.Request(url, data, headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=30) as answer:
                return json.load(answer)
        except urllib.error.HTTPError as refused:
            return json.load(refused)

    def devices(self) -> dict[str, Any]:
        found: dict[str, Any] = self.ask("GET", "/devices")
        return found

    def command(self, *args: str) -> tuple[int, str]:
        """`athena-devices`, as the skill runs it."""
        argv = [sys.executable, "-m", "athena.peer.cli", "--data", str(self.data), *args]
        ran = subprocess.run(argv, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=300)
        return ran.returncode, (ran.stdout + ran.stderr).strip()

    def state(self) -> str:
        return str(self.devices().get("connect", {}).get("state", "none"))

    def remembers(self, words: str) -> bool:
        """Whether a memory of hers holds these words, read from her own file."""
        with closing(sqlite3.connect(f"{self.store().as_uri()}?mode=ro", uri=True)) as db:
            texts = [str(row[0]) for row in db.execute("SELECT text FROM memory")]
        return any(words in text for text in texts)

    def store(self) -> Path:
        return next(p for p in self.data.glob("*.db"))

    def answer(self, choice: str = "approve") -> dict[str, Any]:
        """What the person does in the window, by the window's own route."""
        waiting = until(lambda: self.devices()["pending"], f"a request on {self.name}")
        card: dict[str, Any] = waiting[0]
        self.ask("POST", f"/devices/pending/{card['pairing_id']}", {"choice": choice})
        return {**card, "cards": len(waiting)}


def until(look: Callable[[], Any], what: str) -> Any:
    ends = time.monotonic() + WAIT_S
    while not (found := look()):
        if time.monotonic() > ends:
            raise TimeoutError(what)
        time.sleep(0.2)
    return found


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ports", default="17591,17592")
    parser.add_argument("--only", default="connect,both,restart,decline")
    opts = parser.parse_args()
    ports = [int(p) for p in opts.ports.split(",")]
    results: list[bool] = []

    def step(name: str, ok: bool, seen: Any = "") -> None:
        results.append(ok)
        told = "" if ok else "  " + json.dumps(seen, ensure_ascii=False)[:900]
        print(f"{'PASS' if ok else 'FAIL'} {name}{told}", flush=True)

    with tempfile.TemporaryDirectory(prefix="devices-seam-", ignore_cleanup_errors=True) as tmp:
        folders = [Path(tmp) / "desk", Path(tmp) / "laptop"]
        for folder in folders:
            folder.mkdir()
        desk = Side("Desk", folders[0], ports[0], ports[1])
        laptop = Side("Laptop", folders[1], ports[1], ports[0])
        both = (desk, laptop)
        try:
            for side in both:
                side.start()
            address = desk.devices()["listener"]["address"]

            def connected() -> bool:
                return all(
                    len(s.devices()["peers"]) == 1 and s.devices()["peers"][0]["presence"] == "online"
                    for s in both
                )

            def apart() -> None:
                for side in both:
                    side.ask("DELETE", "/devices/connect")
                    for row in side.devices()["pending"]:
                        side.ask("POST", f"/devices/pending/{row['pairing_id']}", {"choice": "decline"})
                    for row in side.devices()["peers"]:
                        side.ask("DELETE", f"/devices/{row['peer_id']}")

            def connect() -> None:
                began = time.monotonic()
                code, words = desk.command("connect", "--to", address)
                step("connect: the command asks and says it waits", code == 3, [code, words])
                card = laptop.answer()
                seen = [card[k] for k in ("knock", "pair_back", "requested_grants")]
                right = seen == [True, False, ["chat", "approve", "memory", "apps", "work"]]
                step("connect: the other shows who asks and for what", right and card["name"] == "Desk", card)
                until(lambda: desk.state() == "waiting_here", "this side's own request")
                step("connect: this side's approval is asked for", desk.answer()["pair_back"] is True)
                code, words = desk.command("wait", "--seconds", "30")
                step("connect: the command hears that it stands", code == 0, [code, words])
                until(connected, "both see each other")
                step(f"connect: both see each other, {time.monotonic() - began:.1f} s with nobody slow", True)
                began = time.monotonic()
                code, words = desk.command("check", "--json")
                lines = {line["what"]: line["state"] for line in json.loads(words)["lines"]}
                took = time.monotonic() - began
                step(f"check: each line says what is so, {took:.1f} s", lines == EXPECTED, words)
                marked = [s.name for s in both if s.remembers("connection check")]
                step("check: nothing of it stays in either memory", not marked, marked)

            def at_once() -> None:
                for side in both:
                    side.ask("POST", "/devices/connect", {"address": address})
                cards = [side.answer() for side in both]
                until(connected, "both see each other")
                time.sleep(3)
                more = [len(s.devices()["pending"]) for s in both]
                right = [c["cards"] for c in cards] == [1, 1] and more == [0, 0]
                step("both: one approval on each, and no card more", right, [cards, more])

            def restart() -> None:
                desk.ask("POST", "/devices/connect", {"address": address})
                until(lambda: laptop.devices()["pending"], "the request")
                laptop.end()
                laptop.start()
                laptop.answer()
                until(lambda: desk.state() == "waiting_here", "this side's own request")
                desk.answer()
                until(connected, "both see each other")
                step("restart: the request came again by itself", True)

            def decline() -> None:
                desk.ask("POST", "/devices/connect", {"address": address})
                laptop.answer("decline")
                until(lambda: desk.state() == "declined", "the no")
                desk.ask("POST", "/devices/connect", {"address": address})
                until(lambda: desk.state() == "declined", "the no again")
                step("decline: heard, and not shown again", not laptop.devices()["pending"])

            parts = {"connect": connect, "both": at_once, "restart": restart, "decline": decline}
            for name in opts.only.split(","):
                try:
                    parts[name]()
                except (TimeoutError, OSError, ValueError, KeyError, subprocess.SubprocessError) as wrong:
                    states = [[s.state(), len(s.devices()["pending"])] for s in both if s.up()]
                    step(f"{name}: {type(wrong).__name__}", False, [str(wrong), states])
                apart()
        finally:
            for side in both:
                side.end()
            for side in both:
                log = (side.data.parent / f"{side.name}.log").read_text(encoding="utf-8", errors="replace")
                if "Traceback" in log or not all(results):
                    print(f"--- {side.name}\n{log[-3000:]}")
    print(f"{sum(results)} of {len(results)}")
    return 0 if results and all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
