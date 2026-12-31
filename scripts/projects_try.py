"""An app looks after a project on one signature (ADR 0231), for real and on throwaway data. Not a test.

    uv run python scripts/projects_try.py --repo <git folder> [--claude]

The folder is cloned and only read. One daemon with a data folder of its own; `athena-apps` in processes of
its own, which reach it through the bridge and the operating system's seal. This script plays the person and
signs the card. With `--claude`, Claude Code itself is asked one small thing with these tools and no others (a
little of its plan).

Exit 0 when every step held. The person's own Athena, data and port are not touched.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from both_seam import git
from several_try import Alone


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", required=True)
    parser.add_argument("--claude", action="store_true")
    given = parser.parse_args()
    tmp = Path(tempfile.mkdtemp(prefix="projects-try-"))
    (tmp / "data").mkdir()
    her, held = Alone("her", tmp / "data", 0, 0), []

    def apps(*args: str) -> tuple[int, dict[str, Any]]:
        argv = [sys.executable, "-m", "athena.links.cli", "--data", str(tmp / "data"), *args, "--json"]
        done = subprocess.run(argv, capture_output=True, text=True, timeout=120)
        return done.returncode, json.loads(done.stdout or done.stderr)

    def step(name: str, ok: bool, more: object = "") -> None:
        held.append(ok)
        print(f"{'ok  ' if ok else 'FAIL'} {name} {more if more else ''}", flush=True)

    def call(tool: str, **args: Any) -> dict[str, Any]:
        code, answer = apps("call", tool, json.dumps(args))
        return {"code": code, **answer.get("structuredContent", {}), "text": answer["content"][0]["text"]}

    try:
        clone = tmp / Path(given.repo).name
        git(tmp, "clone", "-q", "--no-hardlinks", given.repo, str(clone))
        her.start()
        code, link = apps("ask")
        step("asked, and it waits", code == 3 and link["state"] == "waiting")
        step("nothing before the signature", call("projects_list")["code"] == 3)
        signed = her.ask("POST", f"/decisions/{link['card_id']}", {"verdict": "approve"})
        step("signed", signed["state"] == "approved")
        added = call("project_add", folder=str(clone))
        step("added", added["code"] == 0)
        print(added["text"])
        space = added["project"]["id"]
        now = call("project_configure", space_id=space, finished_work="goes_in_and_sent", further_goals=True)
        step("finished work goes in and is sent", now["code"] == 0, now["text"].splitlines()[0])
        plan = call(
            "project_plan",
            space_id=space,
            priorities=[{"title": "A try"}],
            goals=[
                {
                    "priority": "A try", "title": "Nothing", "done_when": "It is not started",
                    "status": "proposed",
                }
            ],
        )  # fmt: skip
        step("planned", plan["code"] == 0 and len(plan["project"]["goals"]) == 1)
        step("limits", call("work_settings", settings={"runs_at_once": 3})["settings"]["runs_at_once"] == 3)
        clean = subprocess.run(["git", "status", "--porcelain"], cwd=clone, capture_output=True, text=True)
        step("nothing written into the folder", clean.stdout == "")
        if given.claude:
            config = json.loads(apps("setup")[1]["claude_desktop"])
            (tmp / "mcp.json").write_text(json.dumps(config), encoding="utf-8")
            asked = (
                f"With the tool project_plan add the goal 'Say hello' (done when 'It says hello') to the "
                f"priority 'A try' of the project {space}, with the status proposed. Then answer DONE."
            )
            argv = [shutil.which("claude") or "claude", "-p", asked, "--model", "haiku"]
            argv += [
                "--strict-mcp-config",
                "--mcp-config",
                str(tmp / "mcp.json"),
                "--allowedTools",
                "mcp__athena__project_plan",
            ]
            said = subprocess.run(
                argv, cwd=tmp, capture_output=True, text=True, timeout=240, encoding="utf-8"
            )
            goals = [g["title"] for g in call("project_show", space_id=space)["project"]["goals"]]
            step("Claude Code did it itself", "Say hello" in goals, said.stdout.strip()[:200])
    finally:
        her.end()
        shutil.rmtree(tmp, ignore_errors=True)
    return 0 if held and all(held) else 1


if __name__ == "__main__":
    sys.exit(main())
