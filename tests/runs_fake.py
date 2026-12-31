"""A stand-in for `claude` and `codex` in a run: `python runs_fake.py <spec.json> <the real flags...>`.

It plays a captured stream (`fixtures/runs_*.jsonl`) and does to its folder what the spec says. It never
talks to anyone."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

FIXTURES = Path(__file__).parent / "fixtures"


def main() -> int:
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    args = sys.argv[2:]
    record = Path(spec["record"])
    seen: dict[str, object] = {"argv": args, "cwd": os.getcwd(), "env": sorted(os.environ)}
    seen["git_allows"] = os.environ.get("GIT_ALLOW_PROTOCOL", "")

    def note() -> None:
        with record.open("a", encoding="utf-8") as out:
            out.write(json.dumps(seen) + "\n")

    if args[:1] == ["sandbox"]:  # a check inside Codex's sandbox: what it was asked to run
        script = Path(args[-1])
        if not script.is_file() and "probe.py" in " ".join(args):  # what a real one answered
            print((FIXTURES / spec.get("probe", "runs_box_probe.txt")).read_text(encoding="utf-8"))
            return 0
        seen["command"] = os.environ.get("ATHENA_COMMAND", "")
        note()
        if spec.get("runs"):  # the command itself, for a test of what it comes to; nothing contains it here
            return subprocess.run(args[args.index("--") + 1 :], check=False).returncode
        return int(spec.get("sandbox_exit", 0))

    seen["brief"] = sys.stdin.read()
    if "Another reader went through" in str(seen["brief"]):  # what the one that mends does
        spec = {**spec, **spec.get("mends", {})}
    for words, does in spec.get("told", {}).items():  # what each of several does, by words of its brief
        if words in str(seen["brief"]):
            spec = {**spec, **does}
    if "--settings" in args:
        settings = Path(args[args.index("--settings") + 1])
        seen["settings"] = json.loads(settings.read_text(encoding="utf-8"))
    for name, text in spec.get("files", {}).items():
        Path(name).parent.mkdir(parents=True, exist_ok=True)
        Path(name).write_text(text, encoding="utf-8", newline="\n")
    for name, text in spec.get("add", {}).items():  # work of its own for each run that starts from the last
        with Path(name).open("a", encoding="utf-8", newline="\n") as out:
            out.write(text)
    ran = []
    for command in spec.get("git", []):
        done = subprocess.run(["git", *command], capture_output=True, text=True, check=False)
        ran.append([done.returncode, done.stderr])
    seen["git"] = ran
    note()

    if gate := spec.get("until"):  # it works until the test lets it end
        for _ in range(1200):
            if Path(gate).exists():
                break
            time.sleep(0.05)
    if pids := spec.get("hang"):
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(600)"])
        Path(pids).write_text(json.dumps([os.getpid(), child.pid]), encoding="utf-8")
        time.sleep(600)
    if fixture := spec.get("fixture"):
        for line in (FIXTURES / fixture).read_text(encoding="utf-8").splitlines():
            print(line, flush=True)
    sys.stderr.write(spec.get("stderr", ""))
    if leave := spec.get("leave_behind"):  # a child still holding stdout when the agent has ended
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(600)"])
        Path(leave).write_text(json.dumps([child.pid]), encoding="utf-8")
    return int(spec.get("exit", 0))


if __name__ == "__main__":
    sys.exit(main())
