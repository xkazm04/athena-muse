"""The seam of one project on two of a person's own computers: two real Athenas over the real private network.

    uv run python scripts/both_seam.py [--ports 17593,17594] [--repo <a git folder>]

Two daemons as in `devices_seam.py`, connected and then working on one project made from a folder, each with a
clone of its own. Everything goes by the window's own routes, and what a person would see is what is asserted.
`--repo` clones that repository instead of a tiny one; it is only read. The engine is the simulated one.

1. offer: it waits on the other computer, its folder is found there, and the yes brings all of it;
2. words: goals, a note, a memory and a conversation said on one are on the other, and back;
3. at once: the same goal reworded on both while one is ended: the later stands, the earlier is kept;
4. charge: taken over on the other one, and heard here;
5. apart: kept only here, both have their copy.

The person's own data, their Athena and its port are not touched. Both daemons are ended with their trees.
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

from devices_seam import Side, until


def git(at: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=at, check=True, capture_output=True, timeout=120)


def folders(root: Path, repo: str | None) -> tuple[Path, Path]:
    first, second = root / "work" / "game", root / "far" / "game"
    for one in (first, second):
        one.parent.mkdir()
    if repo:
        for one in (first, second):
            git(root, "clone", "-q", "--no-checkout", repo, str(one))
        return first, second
    first.mkdir()
    git(first, "init", "-q", "-b", "main")
    (first / "README.md").write_text("# A small game\n\nIt has one room.\n", encoding="utf-8")
    git(first, "add", "-A")
    git(first, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "The first room")
    git(root, "clone", "-q", str(first), str(second))
    return first, second


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ports", default="17593,17594")
    parser.add_argument("--repo")
    opts = parser.parse_args()
    ports = [int(p) for p in opts.ports.split(",")]
    results: list[bool] = []

    def step(name: str, ok: bool, seen: Any = "") -> None:
        results.append(ok)
        told = "" if ok else "  " + json.dumps(seen, ensure_ascii=False)[:900]
        print(f"{'PASS' if ok else 'FAIL'} {name}{told}", flush=True)

    tmp = Path(tempfile.mkdtemp(prefix="both-seam-"))
    data = [tmp / "desk", tmp / "laptop"]
    for one in data:
        one.mkdir()
    desk, laptop = Side("Desk", data[0], ports[0], ports[1]), Side("Laptop", data[1], ports[1], ports[0])
    both = (desk, laptop)
    try:
        here, there = folders(tmp, opts.repo)
        for side in both:
            side.start()
        desk.ask("POST", "/devices/connect", {"address": desk.devices()["listener"]["address"]})
        laptop.answer()
        desk.answer()
        until(lambda: all(len(s.devices()["peers"]) == 1 for s in both), "they are connected")
        other = desk.devices()["peers"][0]["peer_id"]

        # A project from a folder, without the onboarding, whose questions are another walk's
        space = desk.ask("POST", "/spaces", {"name": "The game", "brief": "One room, then two"})["id"]
        side_door(desk, space, here)
        way = {"checks": ["npm test"], "setup": ["npm ci"], "agents": ["codex"], "containment": "sandbox"}
        priority = {"id": "", "title": "Rooms", "why": "One is not enough"}
        road = desk.ask("POST", f"/spaces/{space}/roadmap", {**way, "priorities": [priority]})
        goal = {
            "id": "",
            "priority": road["priorities"][0]["id"],
            "title": "A second room",
            "done_when": "It opens",
            "status": "proposed",
        }
        road = desk.ask("POST", f"/spaces/{space}/roadmap", {"goals": [goal]})

        def view(side: Side) -> Any:
            return side.ask("GET", f"/spaces/{space}/both")

        def goals(side: Side) -> list[str]:
            return [g["title"] for g in side.ask("GET", f"/spaces/{space}/roadmap").get("goals", [])]

        def in_step() -> bool:
            return all([d["state"] for d in view(s).get("devices", [])] == ["in_step"] for s in both)

        until(lambda: any(o["device"] == other and "reason" not in o for o in view(desk)["others"]), "known")
        began = time.monotonic()
        desk.ask("POST", f"/spaces/{space}/both", {"device": other})
        until(lambda: laptop.ask("GET", "/both/offers")["offers"], "the offer")
        [offer] = laptop.ask("GET", "/both/offers?look=1")["offers"]
        step(f"offer: shown on the other computer after {time.monotonic() - began:.1f} s", True)
        step("offer: every command is there to read", offer["way"]["checks"] == ["npm test"], offer)
        answer = {"device": offer["device"], "path": str(there), "way": offer["digest"]}
        began = time.monotonic()
        taken = laptop.ask("POST", f"/both/offers/{space}/take", answer)
        step("offer: taken", taken.get("on") is True, taken)
        until(in_step, "both are in step")
        step(
            f"offer: all of it is there after {time.monotonic() - began:.1f} s", goals(laptop) == goals(desk)
        )
        mine = laptop.ask("GET", f"/spaces/{space}/roadmap")
        step("offer: its own folder", Path(mine["folder"]) == there.resolve(), mine)

        began = time.monotonic()
        laptop.ask("POST", f"/spaces/{space}/memory", {"text": "The second room is blue"})
        until(lambda: desk.remembers("second room is blue"), "the memory")
        step(f"words: a memory, {time.monotonic() - began:.1f} s", True)
        note = {"kind": "note", "body": {"title": "Doors", "text": "Doors open inwards"}, "key": "doors"}
        kept = desk.ask("POST", f"/spaces/{space}/records", note)
        if "error" in kept:
            raise ValueError(json.dumps(kept))
        until(
            lambda: "Doors open inwards" in json.dumps(laptop.ask("GET", f"/spaces/{space}/records")),
            "a note",
        )
        step("words: a note", True)

        until(in_step, "both are in step")
        laptop.end()
        reword(desk, space, "A second room, with a window")
        time.sleep(3)
        desk_said = goals(desk)
        laptop.start()
        reword(laptop, space, "A second room, with a door")
        until(lambda: goals(desk) == goals(laptop) and in_step(), "they agree")
        texts = [
            [k["text"] + k["title"] for k in s.ask("GET", f"/spaces/{space}/both/kept")["kept"]] for s in both
        ]
        stands = goals(desk)[0]
        step(
            "at once: both show the same goal", len(goals(desk)) == 1, [desk_said, goals(desk), goals(laptop)]
        )
        gave = "window" if "door" in stands else "door"
        caught = all(any(gave in t for t in side) for side in texts)
        came_first = "door" in stands and not any(
            texts
        )  # the laptop had read the desk's before it was reworded
        step(
            "at once: what gave way is kept on both, or was read before",
            caught or came_first,
            [stands, texts],
        )

        laptop.ask("POST", f"/spaces/{space}/both/charge")
        until(lambda: view(desk)["charge"] == other, "who is in charge")
        step("charge: heard on the first one", view(laptop)["charge"] == view(laptop)["here"])

        desk.ask("DELETE", f"/spaces/{space}/both")
        until(lambda: [d["state"] for d in view(laptop)["devices"]] == ["ended"], "the end")
        step("apart: both have their copy", goals(desk) == goals(laptop) == [stands] and not view(desk)["on"])
    except (TimeoutError, OSError, ValueError, KeyError, IndexError, subprocess.SubprocessError) as wrong:
        step(f"{type(wrong).__name__}: {wrong}", False)
    finally:
        for side in both:
            side.end()
        for side in both:
            log = (tmp / f"{side.name}.log").read_text(encoding="utf-8", errors="replace")
            if "Traceback" in log or not all(results):
                print(f"--- {side.name}\n{log[-3000:]}")
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"{sum(results)} of {len(results)}")
    return 0 if results and all(results) else 1


def side_door(side: Side, space: str, folder: Path) -> None:
    """Points a project at its folder in her own file, as the signature of an onboarding does."""
    import sqlite3
    from contextlib import closing

    with closing(sqlite3.connect(side.store(), timeout=10)) as db, db:
        body = json.dumps(
            {"priorities": [], "goals": [], "autonomy": "written", "containment": "none", "agents": [],
             "checks": [], "setup": [], "unsandboxed_agreed": False}
        )  # fmt: skip
        db.execute(
            "INSERT INTO open_projects VALUES (?,?,?,'2026-12-30','2026-12-30')", (space, str(folder), body)
        )
        db.execute("UPDATE spaces SET life = 'open' WHERE id = ?", (space,))


def reword(side: Side, space: str, title: str) -> None:
    road = side.ask("GET", f"/spaces/{space}/roadmap")
    side.ask("POST", f"/spaces/{space}/roadmap", {"goals": [{**road["goals"][0], "title": title}]})


if __name__ == "__main__":
    sys.exit(main())
