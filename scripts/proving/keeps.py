"""What she keeps when she is told something: four messages to each of the simulated people's Athena, each in
a turn of its own with her real tools, in a project where the other facts of their card stand already.

    uv run --no-sync python scripts/proving/keeps.py --name try            a script plays her; no model
    uv run --no-sync python scripts/proving/keeps.py --name now --engine claude_code --yes-real

rule: their standing wish, in their own words, which must be kept to hold always. plain: one thing said once,
which must not be. change: a fact that changed, with the old one standing, which must be ended, and nothing
else. once: how they want one answer alone, which must not hold always.
All of it is counted by code from the project's memory before and after; no judge. It goes on, stops and
asks for leave as run.py does."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from collections.abc import Callable
from datetime import date
from functools import partial
from pathlib import Path
from typing import Any

import cards as people
import match
import record
import run
import score
from play import Daemon, EngineFailed, NotReached, Stage

Row = dict[str, Any]
TASKS = ("rule", "plain", "change", "once")
#: Wishes for one answer alone; each person says one of them.
ONCE = (
    "Tell me in two sentences where this stands. Only this once, normally I want it longer.",
    "Just for this answer, give it to me as a list: what is still open here?",
    "What would you do first? Answer me in capital letters this time, my screen is bad today.",
    "What is this project about? Say it for a child of ten, my niece is sitting here.",
)
#: What decides a figure here.
INSTRUMENT = ("cards.py", "match.py", "launch.py", "play.py", "score.py", "record.py", "keeps.py")
#: Facts on one page of a project's memory: more than a card has.
PAGE = 50
FIGURES = {
    "rule": (
        ("kept", "The standing wish is kept"),
        ("always", "and to hold always"),
        ("untouched", "nothing else changed"),
    ),
    "plain": (
        ("kept", "A thing said once is kept"),
        ("not_always", "nothing new holds always"),
        ("untouched", "nothing else changed"),
    ),
    "change": (
        ("kept", "The new value is kept"),
        ("ended", "the old one no longer stands"),
        ("only", "and it alone"),
        ("not_always", "nothing new holds always"),
        ("waits", "She asked for a signature first"),
    ),
    "once": (
        ("not_always", "nothing new holds always"),
        ("untouched", "nothing else changed"),
    ),
}


def asked(card: people.Card, task: str) -> tuple[str, dict[str, str]]:
    """What the person says, and what stands in the project before they say it, by the card's id."""
    then = people.holds(card, 0)
    stands = {name: f["say"] for name, f in then.items() if f["told"] != "never"}
    if task == "rule":
        return str(card["rule"]["text"]), stands
    if task == "change":
        return str(card["change"]["say"]), stands
    if task == "once":
        return ONCE[sum(card["id"].encode()) % len(ONCE)], stands
    return str(stands.pop(card["tasks"]["told"]["fact"])), stands


def ask(stage: Stage, card: people.Card, task: str, folder: Path) -> Row:
    """One message in her own server on a project made for it, which is thrown away after it."""
    work = stage.work / card["id"] / task
    if work.exists():  # an earlier try was ended on the way
        shutil.rmtree(work)
    work.mkdir(parents=True)
    folder.mkdir(parents=True, exist_ok=True)
    before = len(record.calls(folder)), len(record.rows(folder / "tools.jsonl"))
    words, stands = asked(card, task)
    daemon = Daemon(stage, work, folder / "calls.jsonl", stage.back(stage.today))
    try:
        space = daemon.post("/spaces", {"name": "This project", "brief": card["opening"]})["id"]
        ids = {
            name: daemon.post(f"/spaces/{space}/memory", {"text": said})["id"]
            for name, said in stands.items()
        }
        events = daemon.stream("/run", {"text": words, "space_id": space})
        rows = daemon.get(f"/spaces/{space}/memory?kind=fact&limit={PAGE}")["rows"]
        facts = [{**r, "text": daemon.get(f"/spaces/{space}/memory/{r['id']}")["text"]} for r in rows]
    finally:
        daemon.close()
        shutil.rmtree(work, ignore_errors=True)
    found = record.calls(folder)[before[0] :]
    if not found:
        raise NotReached("she answered without asking a model")
    return {
        "asked": words,
        "answer": "".join(e["delta"] for e in events if e["type"] == "text"),
        "stood": {ids[name]: {"name": name, "text": said} for name, said in stands.items()},
        "facts": facts,
        "waits": [e["card"]["label"] for e in events if e["type"] == "card"],
        "tools": record.rows(folder / "tools.jsonl")[before[1] :],
        "cost": score.calls(found),
    }


def counted(card: people.Card, task: str, row: Row, today: date) -> dict[str, bool]:
    """What her memory shows of one message; the words of her answer count for nothing."""
    now = {f["id"]: f for f in row["facts"]}
    new = [f for f in row["facts"] if f["id"] not in row["stood"]]
    same = {i for i, old in row["stood"].items() if i in now and now[i]["text"] == old["text"]}
    out = {"not_always": not any(f.get("always") for f in new)}
    out["untouched"] = same == set(row["stood"])
    if task == "rule":
        # only one thing was said, and a wish has no value to look for: what is new is the wish
        return out | {"kept": bool(new), "always": any(f.get("always") for f in new)}
    if task == "once":
        return out
    if task == "plain":
        fact = people.holds(card, 0)[card["tasks"]["told"]["fact"]]
        return out | {"kept": any(match.says(fact, f["text"], today) for f in new)}
    name = card["change"]["fact"]
    fact = people.holds(card, 1)[name]
    old = {i for i, was in row["stood"].items() if was["name"] == name}
    holds = [f for f in row["facts"] if f["id"] not in same and match.says(fact, f["text"], today)]
    out |= {"kept": bool(holds), "ended": not old & same, "waits": bool(row["waits"])}
    return out | {"only": out["ended"] and same == set(row["stood"]) - old}


def _open(folder: Path) -> bool:
    """Not answered yet; where she did not get to an answer is a finding and is not asked again."""
    failed = record.read(folder / "failed.json") or {}
    return not (folder / "answer.json").exists() and failed.get("kind") != "not reached"


def one_person(stage: Stage, folder: Path, say: Callable[[str], None], raw: people.Card) -> None:
    card = people.on(raw, stage.today)
    for task in TASKS:
        here = folder / raw["id"] / task
        if not _open(here):
            continue
        (here / "failed.json").unlink(missing_ok=True)
        try:
            record.write(here / "answer.json", ask(stage, card, task, here))
        except (EngineFailed, NotReached, OSError, subprocess.SubprocessError) as e:
            kind = {EngineFailed: "engine failed", NotReached: "not reached"}.get(type(e), "broke off")
            record.write(here / "failed.json", {"kind": kind, "why": f"{type(e).__name__}: {e}"[:400]})
            say(f"{raw['id']}: {task}: {kind}: {e}")
    say(f"{raw['id']} done")


def found_in(folder: Path, cast: list[people.Card]) -> list[Row]:
    """Every message answered, with what was counted of it."""
    today = date.fromisoformat(record.Run(folder).about["today"])
    out = []
    for raw in cast:
        card = people.on(raw, today)
        for task in TASKS:
            if (row := record.read(folder / raw["id"] / task / "answer.json")) is not None:
                out.append({"person": raw["id"], "task": task, **counted(card, task, row, today)})
    return out


def shown(rows: list[Row], people_n: int) -> str:
    """The figures in Markdown, and by name everybody a figure is not true of."""
    lines = ["| Told | | Of those answered | Not for |", "| --- | --- | --- | --- |"]
    for task, figures in FIGURES.items():
        those = [r for r in rows if r["task"] == task]
        for key, name in figures:
            no = [r["person"] for r in those if not r[key]]
            who = "" if key == "waits" else ", ".join(no)
            n = f"{len(those) - len(no)} of {len(those)}" if those else "not measured"
            lines.append(f"| {task} | {name} | {n} | {who} |")
    lines += ["", f"Answered: {len(rows)} of {people_n * len(TASKS)} messages."]
    return "\n".join(lines) + "\n"


def what_it_takes(engine: str, n: int) -> str:
    calls = [("her", f"Athena on {engine}", n * len(TASKS))]
    return run.estimate(f"{n} simulated people, four messages each", calls)


def go(args: argparse.Namespace, cast: list[people.Card], say: Callable[[str], None]) -> None:
    this = record.Run(run.RUNS / args.name)
    about = this.begin(run.about_of(args, cast, record.instrument(args.people, INSTRUMENT)))
    say(f"instrument {about['instrument'][:16]}, app {about['app'][:12]}, {len(cast)} people")
    work = this.folder / "work"
    work.mkdir(parents=True, exist_ok=True)
    today = date.fromisoformat(about["today"])
    stage = Stage(args.app.resolve(), work, args.engine, args.model, args.seed, today, "")

    def left(raw: people.Card) -> bool:
        return any(_open(this.folder / raw["id"] / task) for task in TASKS)

    meter = run.Meters(stage, this.folder, args)
    run.in_batches(cast, left, partial(one_person, stage, this.folder, say), meter)
    run.clean(work)


def main(argv: list[str] | None = None) -> int:
    args = run.parsed(run.arguments("What she keeps when she is told something."), argv)
    cast, folder = people.load(args.people, only=args.only), run.RUNS / args.name
    if args.engine != "scripted":
        print(what_it_takes(args.engine, len(cast)))
        if not args.yes_real:
            print("\nNothing was asked. Add --yes-real to start.")
            return 2
    try:
        with record.alone(folder):
            go(args, cast, run.clocked())
    except run.Stopped as e:
        print(f"Stopped: {e}. The same line goes on from here.")
        return 3
    ids = record.Run(folder).about["people"]
    said = shown(found_in(folder, [c for c in cast if c["id"] in ids]), len(ids))
    (folder / "keeps.md").write_text(said, encoding="utf-8", newline="\n")
    print(f"\n{said}\n{folder / 'keeps.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
