"""The Codex engine's seam: one real chat turn on the person's ChatGPT plan, through the built daemon.

    .venv/Scripts/python.exe scripts/codex_seam.py [--port 8861]

Starts the daemon on a throwaway data folder with nothing chosen, picks Codex the way Settings does, and
asks for two things in a project: keep a fact (runs at once) and set the project's brief (needs a
signature). Checks, from the daemon's side:

1. nothing picked Codex: the engine is Simulated until it is chosen, and Settings lists Codex as ready;
2. the turn called `remember`, and the fact is in memory;
3. the brief became a card, unsigned, and the brief itself is unchanged;
4. the reply says the card waits, so the model read the answer it was given;
5. one ledger row on `codex`, with its tokens and no cost.

One model run. The daemon is ended with its process tree; nothing is written outside the temporary folder.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from typing import Any

from agents_seam import ROOT, TOKEN, api, end_tree, free

ASK = (
    "Remember that the desk lamp in this project is green. Then propose this brief for the project: "
    "'Lamps for small desks.' Tell me in two short sentences what is done and what is not."
)


def turn(port: int, space: str) -> list[dict[str, Any]]:
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}/run", data=json.dumps({"text": ASK, "space_id": space}).encode(), method="POST"
    )
    req.add_header("Authorization", f"Bearer {TOKEN}")
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=300) as r:
        return [json.loads(line) for line in r]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8861)
    port = parser.parse_args().port
    if not free(port):
        print(f"port {port} is taken; pass --port")
        return 2
    passed = 0

    def step(name: str, ok: bool, seen: Any = "") -> None:
        nonlocal passed
        passed += ok
        print(f"PASS {name}" if ok else f"FAIL {name}  {json.dumps(seen)[:600]}", flush=True)

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        env = {k: v for k, v in os.environ.items() if k not in ("ATHENA_ENGINE", "ATHENA_MODEL", "META_API_KEY")}
        daemon = subprocess.Popen(
            [sys.executable, "-m", "athena.server", "--data", str(Path(tmp) / "data"), "--port", str(port), "--no-peer"],
            cwd=ROOT,
            env={**env, "ATHENA_TOKEN": TOKEN, "ATHENA_TWIN_POLL": "0", "PYTHONPATH": str(ROOT / "src")},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        try:
            assert daemon.stdout is not None
            line = daemon.stdout.readline()
            if "listening" not in line:
                print("the daemon did not start:", line)
                return 1
            before = api(port, "GET", "/settings")
            offered = next(e for e in before["engines"] if e["id"] == "codex")
            step("1 Codex is offered and not picked", before["engine"] == "scripted" and offered["readiness"] == "ready", offered)
            api(port, "POST", "/settings/engine", {"engine": "codex"})
            space = api(port, "POST", "/spaces", {"name": "Codex seam"})["id"]
            started = time.monotonic()
            events = turn(port, space)
            reply = "".join(e["delta"] for e in events if e["type"] == "text")
            print(f"--- {time.monotonic() - started:.0f} s ---\n{reply}\n---")
            tools = [e["name"] for e in events if e["type"] == "tool"]
            facts = json.dumps(api(port, "GET", f"/spaces/{space}/memory"))
            step("2 remember ran and the fact is kept", "remember" in tools and "green" in facts, [tools, events[-1]])
            cards = api(port, "GET", "/cards")["cards"]
            brief = next(s for s in api(port, "GET", "/spaces")["spaces"] if s["id"] == space).get("brief", "")
            step("3 the brief is a card, not a change", len(cards) == 1 and not brief, [cards, brief])
            step("4 the reply says it waits", any(w in reply.lower() for w in ("sign", "waiting", "approv")), reply)
            rows = api(port, "GET", "/ledger")["rows"]
            row = rows[0] if rows else {}
            step(
                "5 one ledger row: tokens, no cost",
                len(rows) == 1 and row["engine"] == "codex" and row["input_tokens"] > 0 and row.get("cost_usd") is None,
                rows,
            )
            print({k: row.get(k) for k in ("engine", "model", "input_tokens", "output_tokens", "latency_ms", "ok")})
        finally:
            end_tree(daemon)
    print(f"{passed}/5")
    return 0 if passed == 5 else 1


if __name__ == "__main__":
    raise SystemExit(main())
