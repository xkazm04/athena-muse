"""The plans-and-budgets seam (ADRs 0071, 0072): the real daemon, the real programs, the person's own plans.

    uv run python scripts/usage_seam.py [--port 8871] [--model haiku]

Starts the daemon on a loopback port with a throwaway data folder. Uses the plans a little: one short chat
turn on the Claude plan. Reading the plans costs nothing. Prints shares and states, never an address. Checks:

1. nothing is read before it is asked for: both plans are off or unread, with a reason;
2. a refresh reads the Claude and the ChatGPT plan (each must be signed in here), each week with its reset;
3. the readings are kept, and answered as history;
4. a lower threshold tells once, through the events, and not a second time;
5. an added Claude folder with no sign-in reads as signed out, not as 0%, and cannot be used;
6. removing that account leaves the folder, which was not Athena's, as it was (so no sign-out runs);
7. in a chat, Athena reads the plans and changes one setting, and the setting is changed;
8. local-only stops reading: the plans say so, and a refresh starts nothing.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
TOKEN = "usage-seam"
ASK = (
    "Look at my plans and tell me in one sentence how much of my Claude week is used. Then set the usage "
    "setting notify_budget_pct to 70."
)
results: list[bool] = []


def step(name: str, ok: bool, seen: Any = "") -> None:
    results.append(ok)
    print(f"{'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f"\n     {str(seen)[:1500]}"), flush=True)


def request(port: int, method: str, path: str, body: Any = None) -> urllib.request.Request:
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method=method)
    req.add_header("Authorization", f"Bearer {TOKEN}")
    req.add_header("Content-Type", "application/json")
    return req


def api(port: int, method: str, path: str, body: Any = None) -> Any:
    try:
        with urllib.request.urlopen(request(port, method, path, body), timeout=120) as r:
            return json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return {"status": e.code, **json.loads(e.read() or b"{}")}


def listen(port: int, heard: list[Any]) -> None:
    with (
        contextlib.suppress(OSError),  # the daemon is ended at the end
        urllib.request.urlopen(f"http://127.0.0.1:{port}/events?token={TOKEN}") as stream,
    ):
        for raw in stream:
            if raw.startswith(b"data:"):
                heard.append(json.loads(raw[5:]))


def turn(port: int, text: str) -> list[Any]:
    with urllib.request.urlopen(request(port, "POST", "/run", {"text": text}), timeout=180) as stream:
        return [json.loads(raw) for raw in stream if raw.strip()]


def plans(view: Any) -> dict[str, Any]:
    return {p["source"]: p for p in view["plans"]}


def check(port: int, tmp: Path) -> None:
    own, codex = "plan:claude_code:acc_default", "plan:codex"
    first = plans(api(port, "GET", "/usage"))
    states = {k: (p["state"], bool(p.get("reason"))) for k, p in first.items()}
    step("1 nothing is read by itself", all(s in ("off", "unread") and r for s, r in states.values()), states)

    for engine in ("claude_code", "codex"):
        api(port, "POST", "/usage/settings", {"key": f"watch.{engine}", "value": "on"})
    started = time.monotonic()
    view = plans(api(port, "POST", "/usage/refresh"))
    took = time.monotonic() - started
    weeks = {k: next((w for w in p["windows"] if w["id"] == "week"), {}) for k, p in view.items()}
    for source in (own, codex):
        for w in view[source]["windows"]:
            print(f"     {source} {w['id']}: {w.get('used_pct')}% used, pace {w['pace']}", flush=True)
    good = all(view[s]["state"] == "ok" and {"used_pct", "resets_at"} <= set(weeks[s]) for s in (own, codex))
    step(f"2 both plans are read ({took:.1f} s)", good, {k: p.get("reason") for k, p in view.items()})
    kept = api(port, "GET", f"/usage/history?source={own}&window=week&days=1")
    step("3 the reading is kept", len(kept.get("readings", [])) == 1, kept)

    heard: list[Any] = []
    threading.Thread(target=listen, args=(port, heard), daemon=True).start()
    time.sleep(1.0)
    most = max(weeks[s].get("used_pct", 0) for s in (own, codex))
    api(port, "POST", "/usage/settings", {"key": "hold_at_pct", "value": 50})
    for _ in range(2):
        api(port, "POST", "/usage/refresh")
    time.sleep(1.0)
    told = [e["notice"] for e in heard if e.get("notice", {}).get("kind") == "plan_low"]
    for notice in told:
        print(f"     {notice['words']}", flush=True)
    once = len({n["source"] for n in told}) == len(told)
    if most >= 50:
        step("4 a limit that is reached is told once", bool(told) and once, heard)
    else:
        step("4 (no plan is half used now, so nothing is told)", not told, heard)

    folder = tmp / "another-claude"
    folder.mkdir()
    rows = api(port, "POST", "/usage/accounts", {"label": "Seam", "folder": str(folder)})["accounts"]
    added = next(a for a in rows if a["label"] == "Seam")
    api(port, "POST", "/usage/refresh")
    plan = plans(api(port, "GET", "/usage"))[f"plan:claude_code:{added['id']}"]
    refused = api(port, "POST", f"/usage/accounts/{added['id']}/use")
    step(
        "5 a folder with no sign-in is signed out, has no figure and cannot be used",
        added["state"] == plan["state"] == "signed_out" and not plan["windows"] and refused.get("status"),
        [added["state"], plan["state"], plan["windows"], refused],
    )
    api(port, "DELETE", f"/usage/accounts/{added['id']}")
    left = api(port, "GET", "/usage/accounts")["accounts"]
    step("6 the account is gone and the folder is not", len(left) == 1 and folder.is_dir(), left)

    api(port, "POST", "/settings/engine", {"engine": "claude_code"})
    events = turn(port, ASK)
    tools = {e["name"]: e["label"] for e in events if e["type"] == "tool"}
    print(f"     tools: {tools}", flush=True)
    said = "".join(e["delta"] for e in events if e["type"] == "text")
    print(f"     she said: {said.strip()[:300]}", flush=True)
    now = {s["key"]: s.get("value") for s in api(port, "GET", "/usage/settings")["settings"]}
    did = {"usage_status", "usage_set"} <= set(tools) and now["notify_budget_pct"] == 70
    step("7 in a chat she reads the plans and changes the setting", did, events[-6:])

    api(port, "POST", "/settings/local-only", {"local_only": True})
    before = {k: p.get("last_ok") for k, p in plans(api(port, "GET", "/usage")).items()}
    after = plans(api(port, "POST", "/usage/refresh"))
    still = {k: p.get("last_ok") for k, p in after.items()} == before
    quiet = all(p["state"] == "local_only" for p in after.values())
    step("8 local-only reads nothing", still and quiet, {k: p["state"] for k, p in after.items()})


def stop(child: subprocess.Popen[str]) -> None:
    """Ends the daemon and everything it started."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(child.pid)], capture_output=True)
    else:
        child.kill()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8871)
    parser.add_argument("--model", default="haiku", help="the Claude model of the one chat turn")
    opts = parser.parse_args()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        tmp = Path(folder)
        env = {**os.environ, "ATHENA_TOKEN": TOKEN, "ATHENA_TWIN_POLL": "0", "ATHENA_MODEL": opts.model}
        env["PYTHONPATH"] = str(ROOT / "src")
        env.pop("ATHENA_ENGINE", None)
        data = str(tmp / "data")
        daemon = subprocess.Popen(
            [sys.executable, "-m", "athena.server", "--data", data, "--port", str(opts.port), "--no-peer"],
            cwd=ROOT,
            env=env,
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
            threading.Thread(target=daemon.stdout.read, daemon=True).start()
            check(opts.port, tmp)
        finally:
            stop(daemon)
            daemon.wait(timeout=10)
    print(f"{sum(map(bool, results))}/8")
    return 0 if len(results) == 8 and all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
