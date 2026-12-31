"""Several projects at once with real agents, on throwaway data (ADR 0215 and 0217). Not a test: it takes
minutes and a little of the agents' plans.

    uv run python scripts/several_try.py --repo <git folder> --repo <git folder> [--open <git folder>]

Each repository is cloned and only read. One daemon with its own data folder begins one goal in each
clone by itself, by day, one after the other. `--repo` works with Codex in its sandbox; `--open` with
Claude Code without one, as its person may allow for a project. The setup and the checks are uv's: `uv
sync` and `uv run pytest -q`.

The person's own Athena, data and port are not touched. The daemon is ended with its tree. Exit 0 when
every run came to its card, two worked at the same time, and the clones' own branches stand where they
stood.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from both_seam import git, side_door
from devices_seam import TOKEN, Side, until

ROOT = Path(__file__).resolve().parents[1]
GOAL = {
    "title": "Every function is held by tests of its own, at its edges too",
    "done_when": (
        "Each public function has a test for the usual case, an empty and a wrong input; a fault that a "
        "test finds is mended; a rule taken out of the code turns a test red (tried for five rules)"
    ),
}
SETTINGS = {"runs_by_day": True, "agents_even": False, "night_max_runs": 20}


class Alone(Side):
    """A daemon without another computer, so nothing listens on the network."""

    def start(self) -> None:
        import os

        env = {k: v for k, v in os.environ.items() if not k.startswith(("ATHENA_", "META_", "ANTHROPIC_"))}
        env |= {"ATHENA_TOKEN": TOKEN, "ATHENA_ENGINE": "simulated"}
        argv = [sys.executable, "-m", "athena.server", "--data", str(self.data), "--no-peer"]
        with (self.data.parent / "log").open("ab") as log:
            self.process = subprocess.Popen(argv, cwd=ROOT, env=env, stdout=log, stderr=log)
        until(lambda: self.up(), "she starts")

    def up(self) -> bool:
        try:
            return "at_once" in self.ask("GET", "/load")
        except (OSError, ValueError):
            return False


def head(at: Path) -> str:
    said = subprocess.run(["git", "rev-parse", "HEAD"], cwd=at, check=True, capture_output=True, text=True)
    return said.stdout.strip()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", action="append", default=[])
    parser.add_argument("--open", action="append", default=[], dest="open_")
    parser.add_argument("--minutes", type=float, default=20)
    parser.add_argument("--setup", action="append", help="instead of `uv sync`")
    given = parser.parse_args()
    tmp = Path(tempfile.mkdtemp(prefix="several-try-"))
    (tmp / "data").mkdir()
    her = Alone("her", tmp / "data", 0, 0)
    spaces: dict[str, tuple[Path, str]] = {}
    ends: dict[str, dict[str, Any]] = {}
    most, ok = 0, False
    try:
        her.start()
        settings = {**SETTINGS, "runs_at_once": len(given.repo) + len(given.open_)}
        for key, value in settings.items():
            said = her.ask("POST", "/usage/settings", {"key": key, "value": value})
            if "error" in said:
                raise ValueError(f"{key}: {said}")
        for source in [*given.repo, *given.open_]:
            at = tmp / "work" / Path(source).name
            at.parent.mkdir(exist_ok=True)
            git(tmp, "clone", "-q", source, str(at))
            space = her.ask("POST", "/spaces", {"name": at.name, "brief": "A try"})["id"]
            side_door(her, space, at)
            free = source in given.open_
            way = {
                "checks": ["uv run pytest -q"],
                "setup": given.setup or ["uv sync"],
                "containment": "sandbox",
                "agents": ["claude_code"] if free else ["codex"],
                "open_agents": free,
                "priorities": [{"id": "", "title": "Tests", "why": "Each function is held by one"}],
            }
            road = her.ask("POST", f"/spaces/{space}/roadmap", way)
            goal = {"id": "", "priority": road["priorities"][0]["id"], "status": "queued", **GOAL}
            road = her.ask("POST", f"/spaces/{space}/roadmap", {"goals": [goal]})
            if "error" in road:
                raise ValueError(str(road))
            spaces[space] = (at, head(at))
        began, told = time.monotonic(), ""
        while len(ends) < len(spaces) and time.monotonic() - began < given.minutes * 60:
            going = []
            for space, (at, _) in spaces.items():
                for run in her.ask("GET", f"/spaces/{space}/runs")["runs"]:
                    if run["status"] == "running":
                        going.append(at.name)
                    elif space not in ends:
                        ends[space] = run
                        print(f"  {time.monotonic() - began:4.0f} s  {at.name}: {run['status']}", flush=True)
            most = max(most, len(going))
            if (now := ", ".join(going)) != told:
                told = now
                print(f"  {time.monotonic() - began:4.0f} s  at work: {now or 'nobody'}", flush=True)
            time.sleep(3)
        ok = most >= min(2, len(spaces))
        print(f"{'PASS' if ok else 'FAIL'} {most} worked at the same time")
        for space, (at, was) in spaces.items():
            run = ends.get(space, {})
            good = bool(run.get("card")) and head(at) == was
            good = good and run["sandboxed"] is (str(at.name) not in [Path(o).name for o in given.open_])
            ok = ok and good
            seen = {k: run.get(k) for k in ("agent", "sandboxed", "status", "changed", "reason", "checks")}
            road = her.ask("GET", f"/spaces/{space}/roadmap")
            seen["night"] = road.get("night_problem")
            print(f"{'PASS' if good else 'FAIL'} {at.name}: {json.dumps(seen, ensure_ascii=False)[:700]}")
        load = her.ask("GET", "/load?hours=1")
        print(json.dumps(load["points"][-6:]), load.get("held", ""))
    finally:
        her.end()
        log = (tmp / "log").read_text(encoding="utf-8", errors="replace")
        if "Traceback" in log:
            print(log[-3000:])
        shutil.rmtree(tmp, ignore_errors=True)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
