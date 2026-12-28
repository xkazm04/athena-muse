"""The data folder and the daemon behind `scripts/lab_try.mjs`, which opens the lab's views to be tried.

    uv run python scripts/lab_try.py seed <data_dir>    three invented designs on the scripted engine: one
                                                        just begun, one of three areas, one of twelve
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

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "tests/fixtures/lab_lighthouse.json"
SENTENCE = (
    "I want to design an idle game about keepers of lighthouses who collect sea creatures. What the player "
    "writes should change how fights go."
)
#: Name, and how many of the fixture's six parts it holds.
DESIGNS = (("Just begun", 0), ("Three areas", 1), ("Lighthouse keepers", 6))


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
    parser.add_argument("what", choices=("seed", "list", "serve"))
    parser.add_argument("data", type=Path)
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--origin", default="")
    parser.add_argument("--scripted", action="store_true")
    args = parser.parse_args(argv)
    if args.what == "serve":
        serve(args.data, args.port, args.origin, args.scripted)
    else:
        print(json.dumps(seed(args.data) if args.what == "seed" else listed(args.data), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
