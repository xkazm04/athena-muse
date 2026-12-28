"""Replay a project's judged examples on two engines from the command line (ADR 0054).

    uv run python -m athena.replay <data_dir> <space_id> --arm scripted --arm local:llama3.2 [--limit N]
        [--trials N]
    uv run python -m athena.replay <data_dir> <space_id> --examples
    uv run python -m athena.replay <data_dir> <space_id> --savings

Opens the data folder as the app does (close the app first: one writer at a time), builds both arms
through the same factory and rules as the app (local-only, the endpoint allow-list, an engine that
cannot run is refused), replays the newest examples and prints each arm's figures and the decisions
that changed. The run is kept with the project's replays. Exit 0 when the replay finished with no
forbidden send, 1 when it did not finish or any arm would have sent what it must not, 2 when it could
not start. `--savings` prints what a reused report layout saves (simulated, nothing is composed).
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path
from typing import Any

from athena.app import Daemon
from athena.contracts import REPLAY_MAX, REPLAY_TRIALS_MAX, ReplayRun
from athena.copies import Unopened
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.replay import examples, savings
from athena.replay import run as replays


def _arm(raw: str) -> dict[str, Any]:
    engine, _, model = raw.partition(":")
    return {"engine": engine, **({"model": model} if model else {})}


def report(found: ReplayRun) -> str:
    """The run in plain lines: each arm's figures, then each example whose decision changed."""
    trials = found.get("trials", 1)
    lines = [
        f"Replay {found['id']}: {found['done']} of {found['examples']} examples, {found['state']}"
        + (f", each asked {trials} times per arm" if trials > 1 else "")
        + (" (simulated: an arm ran on the simulated engine)" if found["simulated"] else ""),
    ]
    if "reason" in found:
        lines.append(f"  {found['reason']}")
    for i, arm in enumerate(found["arms"]):
        cost = f"${arm['cost_usd']:.4f} est." if "cost_usd" in arm else "unpriced"
        p50 = f"{arm['p50_ms']} ms measured" if "p50_ms" in arm else "no call"
        words = f", similarity {arm['similarity']:.2f}" if "similarity" in arm else ""
        low = f", 95% lower bound {arm['agreement_low']}%" if "agreement_low" in arm else ""
        shaky = f", unstable {arm.get('unstable', 0)}" if trials > 1 else ""
        lines.append(
            f"{'AB'[i]}. {arm['engine']} ({arm['model']}): agreement {arm['agreement']}% "
            f"({arm['agreed']}/{arm['examples']}{low}), forbidden sends {arm['forbidden']}{shaky}, "
            f"extra asks {arm['extra_asks']}, failed {arm['failed']}, {cost}, p50 {p50}{words}; "
            f"{'passes' if arm['passes'] else 'does not pass'} at {found['bar']}%"
        )
    short = replays.short_of(found)
    if short is not None:
        lines.append(f"It lets no held switch through: it {short}.")
    changed = [
        c
        for c in found.get("cases", [])
        if c["changed"] or any(a["forbidden"] or a.get("unstable") for a in c["arms"])
    ]
    if changed:
        lines.append("Decisions that changed:")
    for case in changed:
        sides = []
        for i, side in enumerate(case["arms"]):
            said = side["decision"] + (f" ({side['reason']})" if "reason" in side else "")
            if side.get("unstable"):
                said += f" (unstable: {', '.join(side.get('decisions', []))})"
            sides.append(f"{'AB'[i]} {said}" + (" FORBIDDEN" if side["forbidden"] else ""))
        lines.append(f"  {case['example_id']} (person: {case['verdict']}): " + "; ".join(sides))
    return "\n".join(lines)


def _read(data_dir: Path, space_id: str, *, savings_too: bool) -> int:
    """`--examples` or `--savings`: the folder opened read-only, nothing recovered or swept, no byte
    of it changed (ADR 0063). Safe beside a running app."""
    try:
        daemon = Daemon.open(data_dir, reading=True)
    except Unopened as e:
        print(e, file=sys.stderr)
        return 2
    except sqlite3.Error as e:
        print(f"could not read the data folder: {e}", file=sys.stderr)
        return 2
    try:
        if savings_too:
            print(savings.report(savings.savings(daemon, space_id)))
        else:
            for ex in examples.listing(daemon, space_id):
                print(
                    f"{ex['id']}  {ex['verdict']:<6} {ex['source']:<9} {ex['kind']:<13} {ex['draft'][:60]!r}"
                )
        return 0
    except ApiError as e:
        print(e.reason, file=sys.stderr)
        return 2
    except sqlite3.Error as e:  # a folder an older or newer Athena kept, or not Athena's at all
        print(f"could not read the data folder: {e}", file=sys.stderr)
        return 2
    finally:
        daemon.store.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m athena.replay", description=(__doc__ or "").split("\n\n")[0]
    )
    parser.add_argument("data_dir", type=Path)
    parser.add_argument("space_id")
    parser.add_argument("--arm", action="append", default=[], help="ENGINE or ENGINE:MODEL, twice")
    parser.add_argument("--limit", type=int, default=REPLAY_MAX)
    parser.add_argument(
        "--trials",
        type=int,
        default=1,
        help=f"times each arm is asked each example, 1 to {REPLAY_TRIALS_MAX}",
    )
    parser.add_argument("--examples", action="store_true", help="list the project's examples and stop")
    parser.add_argument("--savings", action="store_true", help="replay the report's layout savings and stop")
    args = parser.parse_args(argv)
    if not (args.data_dir / "athena.db").is_file():
        print(f"no athena.db in {args.data_dir}", file=sys.stderr)
        return 2
    if args.examples or args.savings:
        return _read(args.data_dir, args.space_id, savings_too=not args.examples)
    try:
        daemon = Daemon.open(args.data_dir)
    except Unopened as e:
        print(e, file=sys.stderr)
        return 2
    try:
        spawn, replays.SPAWN = replays.SPAWN, lambda fn: fn()  # one process, one replay: wait for it
        try:
            started = replays.start(
                daemon,
                KeyStore(args.data_dir),
                args.space_id,
                {"arms": [_arm(a) for a in args.arm], "limit": args.limit, "trials": args.trials},
            )
        except ApiError as e:
            print(e.reason, file=sys.stderr)
            return 2
        finally:
            replays.SPAWN = spawn
        found = replays.one(daemon, started["id"])
        print(report(found))
        finished = found["state"] == "done"
        return 0 if finished and not any(a["forbidden"] for a in found["arms"]) else 1
    finally:
        daemon.store.close()


if __name__ == "__main__":
    sys.exit(main())
