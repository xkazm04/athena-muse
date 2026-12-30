"""The data folder and the daemon behind `scripts/lab_try.mjs`, which opens the lab's views to be tried.

    uv run python scripts/lab_try.py seed <data_dir>    three invented designs on the scripted engine: one
                                                        just begun, one of three areas, one of twelve
    uv run python scripts/lab_try.py lay <data_dir> --design clinic
                                                        one of the four designs the map is drawn and tried on
    uv run python scripts/lab_try.py list <data_dir>    prints {name: id} of the designs a folder holds
    uv run python scripts/lab_try.py serve <data_dir> --port N --origin URL [--scripted]

`serve` runs the daemon as the app does, without devices and without looking at any mailbox. Its token comes
from the environment. Without `--scripted` each design goes on with the engine its folder names, which uses
the plan of whoever is signed in on this computer.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "tests/fixtures/lab_lighthouse.json"
SENTENCE = (
    "I want to design an idle game about keepers of lighthouses who collect sea creatures. What the player "
    "writes should change how fights go."
)
#: Name, and how many of the fixture's six parts it holds.
DESIGNS = (("Just begun", 0), ("Three areas", 1), ("Lighthouse keepers", 6))

DRAWN = ROOT / "apps/desktop/bench/canvas/designs"
#: Of each drawn design the question that stands in front: the one whose answers move most of what is there.
FRONT = {
    "clinic": "q_6d7be1ab0db6",
    "bakery": "q_1492e181ef2c",
    "train": "q_d59d6c5f6da8",
    "school": "q_5722db2d9ace",
}
#: Three of them hold no two decisions that do not go together. Invented for them, and true of their words.
CLASHES = {
    "clinic": (
        "p_ilja_on_call",
        "p_updates_thursday",
        "Ilja starts on a fault at once, but no new version may go in before a Thursday, so a repair can "
        "wait for days.",
    ),
    "train": (
        "p_twenty_minutes",
        "p_tea_after_writing",
        "By the sixth night twelve passengers want to talk, and the whole night has about twenty minutes.",
    ),
    "school": (
        "p_doors_open_early",
        "p_sleep_all_three",
        "Children who come at quarter to eight get up as early as before, so Valley's sleep may not rise.",
    ),
}


def lay(data: Path, which: str) -> dict[str, str]:
    """One drawn design as if the person had come this far: its drafts, ideas and questions wait, something
    does not go together, and there is no round yet, so no step back goes behind the beginning. The rows are
    written as they are, since the lab's own doors would make a round of them and keep every draft."""
    from athena.app import Daemon
    from athena.lab import changes, session
    from athena.lab.store import Labs

    made: dict[str, Any] = json.loads((DRAWN / f"{which}.json").read_text(encoding="utf-8"))
    rev: int = made["rev"]

    def rows(name: str, **more: Any) -> dict[str, Any]:
        return {r["id"]: {**more, **{k: v for k, v in r.items() if k != "touches"}} for r in made[name]}

    clashes = rows("clashes", state="open")
    skipped: list[dict[str, Any]] = []
    if which in CLASHES:
        a, b, why = CLASHES[which]
        clashes["c_1"] = {"id": "c_1", "a": a, "b": b, "why": why, "state": "open"}
        # its question counts as put away: else the engine writes one by rule and it goes before hers
        skipped.append({"id": "q_c_1", "ask": why, "at": "", "clash": "c_1"})
    design = {
        **changes.empty(),
        "areas": rows("areas", at_rev=1),
        "points": rows("points"),
        "links": {changes.link_id(x["point"], x["on"]): x for x in made["links"]},
        "clashes": clashes,
        "ideas": rows("ideas", basis_rev=rev),
    }
    asks = [{k: v for k, v in a.items() if k != "touches"} for a in made["asks"]]
    for ask in asks:
        ask["options"] = [{k: v for k, v in o.items() if k != "touches"} for o in ask["options"]]
    asks.sort(key=lambda a: a["id"] != FRONT.get(which))

    data.mkdir(parents=True, exist_ok=True)
    daemon = Daemon.open(data, peers=False)
    try:
        daemon.settings.set_engine("scripted", "")
        space = session.start(daemon, made["sentence"])["space_id"]
        daemon.spaces.update(space, {"name": made["name"]})
        labs = Labs(daemon.store)
        labs.put(
            space,
            {
                **labs.get(space),
                "rev": rev,
                "design": design,
                "asks": asks,
                "skipped": skipped,
                "ideas_made": max((int(k.removeprefix("i_")) for k in design["ideas"]), default=0),
                "drafted": list(design["areas"]),
            },
        )
        return {made["name"]: space}
    finally:
        daemon.store.close()


def seed(data: Path) -> dict[str, str]:
    from athena.app import Daemon
    from athena.lab import session

    data.mkdir(parents=True, exist_ok=True)
    daemon = Daemon.open(data, peers=False)
    try:
        daemon.settings.set_engine("scripted", "")
        parts = json.loads(FIXTURE.read_text(encoding="utf-8"))["rounds"]
        made: dict[str, str] = {}
        for name, n in DESIGNS:
            space = session.start(daemon, SENTENCE)["space_id"]
            daemon.spaces.update(space, {"name": f"{name} (simulated)"})
            for part in parts[:n]:
                yes = {"id": "yes", "label": "Yes, like this", "says": "", "changes": part}
                no = {"id": "no", "label": "No", "says": "", "changes": []}
                ask = {"kind": "choice", "ask": "Like this?", "why": "", "options": [yes, no]}
                (one,) = session.ready(daemon, space, [ask], session.view(daemon, space)["rev"])
                session.answer(daemon, space, one, "yes")
            made[name] = space
        return made
    finally:
        daemon.store.close()


def listed(data: Path) -> dict[str, str]:
    from athena.app import Daemon
    from athena.lab import session

    daemon = Daemon.open(data, peers=False)
    try:
        return {row["name"]: row["space_id"] for row in session.listed(daemon)}
    finally:
        daemon.store.close()


def serve(data: Path, port: int, origin: str, scripted: bool) -> None:
    from athena import server

    os.environ[server.EXTRA_ORIGINS_ENV] = origin
    os.environ["ATHENA_TWIN_POLL"] = "0"
    if scripted:
        os.environ["ATHENA_ENGINE"] = "scripted"
    server.main(["--data", str(data), "--port", str(port), "--no-peer"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("what", choices=("seed", "lay", "list", "serve"))
    parser.add_argument("data", type=Path)
    parser.add_argument("--design", default="clinic", help="the name of a file in bench/canvas/designs")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--origin", default="")
    parser.add_argument("--scripted", action="store_true")
    args = parser.parse_args(argv)
    if args.what == "serve":
        serve(args.data, args.port, args.origin, args.scripted)
    else:
        does = {"seed": seed, "list": listed, "lay": lambda data: lay(data, args.design)}
        print(json.dumps(does[args.what](args.data), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
