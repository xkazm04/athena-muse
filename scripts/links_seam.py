"""The connected-apps seam (spark llm-tooling-wiring): two real apps' engines through the bridge.

    uv run python scripts/links_seam.py [--port 8863] [--model haiku] [--only claude|codex]

Starts the daemon on a loopback port with a throwaway data folder and the simulated engine, makes a project,
connects "Seam Claude" and "Seam Codex" through `POST /links`, signs both cards, then runs `claude -p` and
`codex exec` at the same time, each given for that run alone the settings `GET /links/{id}/config` answers.
One model run each. Checks, from the daemon's side and from each program's own record of its tool answers:

1. the settings hold no secret, and start the bridge;
2. it lists the project, and nothing else of it;
3. it asks Athena, whose answer comes back whole, kept as the app's words and not the person's;
4. it proposes a project, which waits as a card that says who asks;
5. the link is revoked while the session is open, and its next call is refused in words;
6. every answer's words are in its structured part, and its model repeats them (a program may give its
   model that part alone);
7. the bridge is gone when the session ends.

The daemon is ended with its process tree. No setting of either program is read or changed, and nothing is
written outside the temporary folder.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import tomllib
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
TOKEN = "links-seam"
QUESTION = "How is the seam doing today?"
PROMPT = (
    "You are testing a connection. Use only the athena tools. Do exactly this, in order, one call at a "
    "time, and nothing else: 1) call projects_list. 2) call ask_athena with the space_id of the project it "
    f"named and the text '{QUESTION}'. 3) call project_propose with name '{{name}}' and purpose 'To test the "
    "connection'. 4) call projects_list again, even if you think you know the answer. Then reply with one "
    "line per call: the tool name and everything its answer said in words, word for word."
)


def free(port: int) -> bool:
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


def api(port: int, method: str, path: str, body: Any = None) -> Any:
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method=method)
    req.add_header("Authorization", f"Bearer {TOKEN}")
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read() or b"null")


def claude_argv(tmp: Path, config: dict[str, str], model: str) -> list[str]:
    path = tmp / "claude.json"
    path.write_text(config["claude_desktop"], encoding="utf-8")
    return [
        shutil.which("claude") or "claude", "-p", "--model", model, "--mcp-config", str(path),
        "--strict-mcp-config", "--setting-sources", "", "--tools", "", "--allowedTools", "mcp__athena__*",
        "--max-turns", "10", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    ]  # fmt: skip


def codex_argv(tmp: Path, config: dict[str, str]) -> list[str]:
    work = tmp / "codex-work"
    work.mkdir()
    server = tomllib.loads(config["chatgpt"])["mcp_servers"]["athena"]
    given = [f"mcp_servers.athena.{k}={json.dumps(v, ensure_ascii=False)}" for k, v in server.items()]
    given.append("mcp_servers.athena.default_tools_approval_mode='approve'")
    return [
        shutil.which("codex") or "codex", "exec", "--ephemeral", "--ignore-user-config", "--ignore-rules",
        "--skip-git-repo-check", "-s", "read-only", "-C", str(work), "--json", "--disable", "shell_tool",
        *(part for g in given for part in ("-c", g)), "-",
    ]  # fmt: skip


def answers(name: str, out: str) -> list[str]:
    """What each tool call answered, in order, from the program's own event lines."""
    found: list[str] = []
    for line in out.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if name == "claude" and event.get("type") == "user":
            content = event["message"]["content"]
            results = [c for c in content if isinstance(c, dict) and c.get("type") == "tool_result"]
            found += [json.dumps(c.get("content"), ensure_ascii=False) for c in results]
        item = event.get("item") or {}
        if name == "codex" and event.get("type") == "item.completed" and item.get("type") == "mcp_tool_call":
            found.append(json.dumps(item.get("result") or item.get("error"), ensure_ascii=False))
    return found


def structured(name: str, answer: str) -> dict[str, Any]:
    """The structured part of a tool's answer as the program kept it: Codex keeps both halves, Claude Code
    the structured one alone, as text."""
    try:
        found = json.loads(answer)
        found = json.loads(found) if name == "claude" else found.get("structured_content")
    except (ValueError, AttributeError):
        return {}
    return found if isinstance(found, dict) else {}


def last_words(name: str, out: str) -> str:
    """What the model said at the end: the proof of what reached it."""
    said = ""
    for line in out.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if name == "claude" and event.get("type") == "result":
            said = str(event.get("result") or "")
        item = event.get("item") or {}
        if name == "codex" and event.get("type") == "item.completed" and item.get("type") == "agent_message":
            said = str(item.get("text") or "")
    return said


def bridges(link_id: str) -> int:
    """How many processes on this computer still run the bridge for this link."""
    if os.name != "nt":
        ran = subprocess.run(["pgrep", "-fc", link_id], capture_output=True, text=True)
        return int(ran.stdout.strip() or 0)
    query = (
        "@(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*link_bridge*"
        + link_id
        + "*' -and $_.Name -like 'python*' }).Count"
    )
    ran = subprocess.run(["powershell", "-NoProfile", "-Command", query], capture_output=True, text=True)
    return int(ran.stdout.strip() or 0)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8863)
    parser.add_argument("--model", default="haiku", help="the model `claude -p` runs")
    parser.add_argument("--only", choices=("claude", "codex"))
    opts = parser.parse_args()
    port: int = opts.port
    if not free(port):
        print(f"port {port} is taken; pass --port")
        return 2
    lock = threading.Lock()
    results: list[bool] = []

    def step(who: str, name: str, ok: bool, seen: Any = "") -> None:
        with lock:
            results.append(ok)
            told = "" if ok else "  " + json.dumps(seen, ensure_ascii=False)[:900]
            print(f"{'PASS' if ok else 'FAIL'} {who}: {name}{told}", flush=True)

    def seam(who: str, tmp: Path, space: str) -> None:
        label = f"Seam {who.capitalize()}"
        tools = ["projects_list", "ask_athena", "project_propose", "card_status"]
        link = api(port, "POST", "/links", {"label": label, "tools": tools, "space_ids": [space]})
        api(port, "POST", f"/decisions/{link['card_id']}", {"verdict": "approve"})
        config = api(port, "GET", f"/links/{link['id']}/config")
        whole = json.dumps(config)
        bare = link["id"] in whole and f"{link['id']}." not in whole and TOKEN not in whole
        step(who, "1 the settings start the bridge and hold no token", bare)
        argv = claude_argv(tmp, config, opts.model) if who == "claude" else codex_argv(tmp, config)
        started = time.monotonic()
        child = subprocess.Popen(
            argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            encoding="utf-8", cwd=tmp,
        )  # fmt: skip
        name = f"{label} project"

        def revoke_once_proposed() -> None:
            while child.poll() is None:
                if any(name in c["label"] for c in api(port, "GET", "/cards")["cards"]):
                    api(port, "DELETE", f"/links/{link['id']}")
                    return
                time.sleep(0.05)

        watcher = threading.Thread(target=revoke_once_proposed, daemon=True)
        watcher.start()
        try:
            out, err = child.communicate(PROMPT.format(name=name), timeout=150)
        except subprocess.TimeoutExpired:
            stop(child)
            out, err = child.communicate()
        took = time.monotonic() - started
        watcher.join(10)
        got = answers(who, out)
        print(f"--- {who} ({took:.0f} s, exit {child.returncode}, {len(got)} tool answers)", flush=True)
        for answer in got:
            print(f"    {answer[:300]}", flush=True)
        if len(got) < 4:
            print(f"--- {who} said ---\n{out[-2500:]}\n{err[-1500:]}", flush=True)
        got += [""] * (4 - len(got))
        only = space in got[0] and "Not theirs" not in got[0]
        step(who, "2 it lists the project it was given, and no other", only, got[0])
        turns = api(port, "GET", f"/conversation?space_id={space}")["turns"]
        mine = [t for t in turns if t.get("app") == label]
        step(
            who,
            "3 her answer came back whole, and the question is kept as the app's",
            [t["role"] for t in mine] == ["app", "athena"]
            and QUESTION in mine[0]["text"]
            and "Simulated" in got[1],
            {"turns": mine, "answer": got[1]},
        )
        filed = api(port, "GET", "/cards")["cards"]
        cards = [c for c in filed if c["action"] == "project_start" and name in c["label"]]
        asks = [c for c in cards if c["label"].startswith(f"{label} asks:") and c["state"] == "waiting"]
        told = len(cards) == len(asks) == 1 and cards[0]["id"] in got[2]
        step(who, "4 the project waits as a card that says who asks", told, cards)
        refused = "not connected to Athena any more" in got[3]
        step(who, "5 revoked while it ran, its next call is refused in words", refused, got[3])
        words = [str(structured(who, a).get("said", "")) for a in got[:3]]
        carried = "Links seam" in words[0] and "Simulated" in words[1] and "once the person signs" in words[2]
        reply = last_words(who, out)
        reached = "once the person signs" in reply and "not connected to Athena any more" in reply
        step(
            who,
            "6 the words are in the structured part, and reached its model",
            carried and reached,
            [words, reply],
        )
        time.sleep(1.0)
        step(who, "7 its bridge left with it", bridges(link["id"]) == 0)

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        tmp = Path(folder)
        env = {**os.environ, "ATHENA_TOKEN": TOKEN, "ATHENA_TWIN_POLL": "0", "ATHENA_ENGINE": "scripted"}
        env["PYTHONPATH"] = str(ROOT / "src")
        daemon = subprocess.Popen(
            [
                sys.executable, "-m", "athena.server", "--data", str(tmp / "data"), "--port", str(port),
                "--no-peer",
            ],
            cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        )  # fmt: skip
        try:
            assert daemon.stdout is not None
            line = daemon.stdout.readline()
            if "listening" not in line:
                print("the daemon did not start:", line)
                return 1
            space = api(port, "POST", "/spaces", {"name": "Links seam"})["id"]
            api(port, "POST", "/spaces", {"name": "Not theirs"})
            who = [opts.only] if opts.only else ["claude", "codex"]
            workers = [threading.Thread(target=seam, args=(w, tmp, space)) for w in who]
            for w in workers:
                w.start()
            for w in workers:
                w.join()
        finally:
            stop(daemon)
            daemon.wait(timeout=10)
    print(f"{sum(results)}/{7 * len(who)}")
    return 0 if all(results) and len(results) == 7 * len(who) else 1


def stop(child: subprocess.Popen[str]) -> None:
    """Ends a program and everything it started."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(child.pid)], capture_output=True)
    else:
        child.kill()


if __name__ == "__main__":
    raise SystemExit(main())
