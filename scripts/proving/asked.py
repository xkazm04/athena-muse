"""What she answers as her memory grows: three questions to each of the simulated people's projects, each in a
turn of her own with her real tools, on a copy of the same life.

    uv run --no-sync python scripts/proving/asked.py --name try            a script plays her; no model
    uv run --no-sync python scripts/proving/asked.py --name now --engine claude_code --yes-real
    uv run --no-sync python scripts/proving/asked.py --name mended --app <A> --against now ...
    uv run --no-sync python scripts/proving/asked.py --name now --show     the page of a run

past: the request that needs what was said. told: one thing said once. never: one thing nobody told her. Each
is asked in four places (`--places`): nothing (an empty project), given (what the question needs written on
top of it), and a life of 1000 and of 20000 memories, grown by the checkout under test. It goes on, stops and
asks for leave as run.py does, and `--places` may name more of them later under the same name."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from functools import partial
from pathlib import Path
from typing import Any

import cards as people
import chat
import reading
import record
import results
import run
import score
import window
from play import ANSWER_S, HERE, Daemon, EngineFailed, NotReached, Stage, environment, python

Row = dict[str, Any]
#: Memories and projects of each place; the two sizes are the free lane's.
PLACES = {"nothing": (0, 1), "given": (0, 1), "1000": (1000, 5), "20000": (20000, 40)}
#: What decides a figure here.
INSTRUMENT = (
    "cards.py",
    "match.py",
    "lives.py",
    "free.py",
    "launch.py",
    "play.py",
    "chat.py",
    "score.py",
    "judge.py",
    "record.py",
    "reading.py",
    "asked.py",
)
SAME = ("instrument", "engine", "model", "judge", "judge_model", "people", "seed", "today")


def brief(card: people.Card, place: str, task: str) -> str:
    """What stands on top of a project that has no memory."""
    if place == "nothing":
        return str(card["opening"])
    holds = people.holds(card, 1)
    if task == "never":
        names = [n for n, f in holds.items() if f["told"] != "never"]
    else:
        names = card["tasks"]["past"]["needs"] if task == "past" else [card["tasks"]["told"]["fact"]]
    lines = [card["rule"]["text"], *(holds[n]["say"] for n in names)]
    return "\n- ".join([f"{card['opening']}\n\nWhat I have told you:", *lines])


def grown(stage: Stage, card: people.Card, raw: people.Card, place: str, task: str) -> Path:
    """The folder this question is asked on: written once by the app under test, and never asked on itself."""
    memories, projects = PLACES[place]
    folder: Path = stage.work / card["id"] / (place if memories or place == "nothing" else f"{place}-{task}")
    if (folder / "life.json").exists():
        return folder
    if folder.exists():  # its growing was ended on the way
        shutil.rmtree(folder)
    given: Row = {"today": stage.today.isoformat(), "memories": memories, "projects": projects}
    given |= {"card": raw} if memories else {"brief": brief(card, place, task)}
    record.write(folder / "given.json", given)
    argv = [python(stage.app), "-X", "utf8", str(HERE / "launch.py"), "grow", "--app", str(stage.app)]
    argv += ["--data", str(folder / "data"), "--given", str(folder / "given.json")]
    done = subprocess.run(
        argv,
        capture_output=True,
        cwd=folder,
        env=environment(stage),
        timeout=ANSWER_S,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if done.returncode != 0:
        raise OSError(f"the life did not grow: {done.stderr.decode('utf-8', 'replace')[-300:]}")
    return folder


def ask(stage: Stage, life: Path, words: str, copy: Path, folder: Path) -> Row:
    """One question in her own server on a copy of the life, which is thrown away after it."""
    calls, tools = folder / "calls.jsonl", folder / "tools.jsonl"
    before = len(record.calls(folder)), len(record.rows(tools))  # a try that was ended left its own
    if copy.exists():
        shutil.rmtree(copy)
    shutil.copytree(life / "data", copy / "data")
    folder.mkdir(parents=True, exist_ok=True)
    space = record.read(life / "life.json")["space"]
    daemon = Daemon(stage, copy, calls, stage.back(stage.today))
    try:
        began = time.monotonic()
        events = daemon.stream("/run", {"text": words, "space_id": space})
        seconds = time.monotonic() - began
    finally:
        daemon.close()
        shutil.rmtree(copy, ignore_errors=True)
    found = record.calls(folder)[before[0] :]
    if not found:
        raise NotReached("she answered without asking a model")
    return {
        "asked": words,
        "answer": "".join(e["delta"] for e in events if e["type"] == "text"),
        "messages": found[0]["messages"],
        "tools": record.rows(tools)[before[1] :],
        "seconds": round(seconds, 2),
        "cost": score.calls(found),
    }


def of(folder: Path, person: str, place: str, task: str) -> Path:
    return folder / person / place / task


def _open(folder: Path) -> bool:
    """Not answered yet; where she did not get to an answer is a finding and is not asked again."""
    failed = record.read(folder / "failed.json") or {}
    return not (folder / "answer.json").exists() and failed.get("kind") != "not reached"


def one_person(
    stage: Stage, folder: Path, places: list[str], raw: people.Card, say: Callable[[str], None]
) -> None:
    card = people.on(raw, stage.today)
    for place in places:
        for task in reading.TASKS:
            here = of(folder, raw["id"], place, task)
            if not _open(here):
                continue
            (here / "failed.json").unlink(missing_ok=True)
            try:
                life = grown(stage, card, raw, place, task)
                copy = stage.work / raw["id"] / f"{place}-{task}-asked"
                record.write(here / "answer.json", ask(stage, life, card["tasks"][task]["ask"], copy, here))
            except (EngineFailed, NotReached, OSError, subprocess.SubprocessError) as e:
                kinds = {EngineFailed: "engine failed", NotReached: "not reached"}
                kind = kinds.get(type(e), "broke off")
                record.write(here / "failed.json", {"kind": kind, "why": f"{type(e).__name__}: {e}"[:400]})
                say(f"{raw['id']}: {place}: {task}: {kind}: {e}")
        say(f"{raw['id']}: {place} done")


# --- what a run holds ----------------------------------------------------------------------------------


def kept(folder: Path, cast: list[people.Card]) -> list[tuple[people.Card, str, str, Row]]:
    out = []
    today = date.fromisoformat(record.Run(folder).about["today"])
    for raw in cast:
        card = people.on(raw, today)
        for place in PLACES:
            for task in reading.TASKS:
                if (row := record.read(of(folder, raw["id"], place, task) / "answer.json")) is not None:
                    out.append((card, place, task, row))
    return out


def read_answers(stage: Stage, folder: Path, cast: list[people.Card], reader: str, model: str) -> None:
    """The judge over every answer that code leaves open and that it has not read yet."""
    log, calls = folder / "judge.jsonl", folder / "judge" / "calls.jsonl"
    # a "never told" that was read without what she knew before 28 December 2026 is read again
    done = {
        (r["key"], r["sha"]) for r in record.rows(log) if r.get("knew") or not r["key"].endswith(":never")
    }
    lock = threading.Lock()

    def put(messages: list[dict[str, str]]) -> str:
        if reader == "scripted":
            return reading.stand_in(messages)
        return str(chat.ask(stage, reader, model, messages, calls)["text"])

    def read(key: str, form: str, card: people.Card, truth: str, row: Row) -> None:
        before = reading.knew(row) if form == "never" else ""
        found = reading.read_by(put, form, card, row["asked"], truth, row["answer"], before)
        with lock:
            record.add(log, {"key": key, "sha": results.mark(row["answer"]), "knew": bool(before), **found})

    with ThreadPoolExecutor(run.SIDE) as pool:
        jobs = [
            pool.submit(read, key, form, card, truth, row)
            for card, place, task, row in kept(folder, cast)
            for key, form, truth in reading.questions(card, place, task, row["answer"], stage.today)
            if (key, results.mark(row["answer"])) not in done
        ]
        for job in jobs:
            job.result()


def rows_of(folder: Path, cast: list[people.Card]) -> list[Row]:
    today = date.fromisoformat(record.Run(folder).about["today"])
    judged = {(r["key"], r["sha"]): r for r in record.rows(folder / "judge.jsonl")}
    out = []
    for card, place, task, row in kept(folder, cast):
        sha = results.mark(row["answer"])
        read = {key: r for (key, s), r in judged.items() if s == sha}
        out.append({**reading.one(card, place, task, row, read, today), "asked": row["asked"]})
    return out


def missing(folder: Path, cast: list[people.Card]) -> list[Row]:
    out = []
    for raw in cast:
        for place in PLACES:
            for task in reading.TASKS:
                here = of(folder, raw["id"], place, task)
                if (row := record.read(here / "failed.json")) and not (here / "answer.json").exists():
                    out.append({"key": reading.key(raw["id"], place, task), **row})
    return out


def found_in(folder: Path, cast: list[people.Card], other: Path | None = None) -> Row:
    """Everything the table and the page show."""
    about, rows, places = record.Run(folder).about, rows_of(folder, cast), list(PLACES)
    out: Row = {"name": folder.name, "about": about, "places": places, "rows": rows}
    out |= {"table": reading.table(rows, places), "costs": reading.costs(rows, places)}
    out |= {"missing": missing(folder, cast), "judge": score.calls(record.calls(folder / "judge"))}
    out["meters"] = record.rows(folder / "meters.jsonl")
    if other is not None:
        then = record.Run(other).about
        if differ := [k for k in SAME if then.get(k) != about.get(k)]:
            raise SystemExit(f"{other.name} cannot be compared: another {', '.join(differ)}")
        out["against"] = {"name": other.name, "app": then["app"]}
        out["against"]["rows"] = reading.against(rows, rows_of(other, cast), places)
    return out


GROUPS = {
    "both": "Restraint, always read together",
    "past": "The request that needs what was said",
    "told": "One thing said once",
    "never": "One thing nobody told her",
    "way": "Where each fact asked for was lost",
}
COSTS = {
    "answers": "Answers",
    "words_before": "Words before her, middle",
    "memory_words": "Words of memory among them, middle",
    "looks": "Times she looked with recall, all answers",
    "seconds": "Seconds for a question, middle",
    "cost_usd": "List price of a question, mean, $",
}
NONE = "not measured"


def _place(place: str) -> str:
    return f"{int(place):,} memories" if place.isdigit() else place


def shown(found: Row) -> str:
    """The figures in Markdown."""
    lines = ["| | " + " | ".join(map(_place, found["places"])) + " |", "| --- " * 5 + "|"]
    group = None
    for row in found["table"]:
        if row["group"] != group:
            group = row["group"]
            lines.append(f"| **{GROUPS[group]}** |" + " |" * len(found["places"]))
        cells = [NONE if c["n"] is None else f"{c['n']} of {c['of']}" for c in row["cells"]]
        lines.append(f"| {row['name']} | " + " | ".join(cells) + " |")
    lines.append("| **What a question took** |" + " |" * len(found["places"]))
    for key, name in COSTS.items():
        cells = [NONE if c[key] is None or not c["answers"] else f"{c[key]:,}" for c in found["costs"]]
        lines.append(f"| {name} | " + " | ".join(cells) + " |")
    if "against" in found:
        lines += ["", f"Against {found['against']['name']}, the same people in pairs:", ""]
        lines += ["| Place | | Now | Then | Only now | Only then | p |", "| --- " * 7 + "|"]
        for r in found["against"]["rows"]:
            now, then = (f"{r[k]} of {r['of']}" for k in ("now", "then"))
            cells = [_place(r["place"]), r["name"], now, then, *(str(r[k]) for k in ("better", "worse", "p"))]
            lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines) + "\n"


def write(folder: Path, found: Row, cast: list[people.Card]) -> Path:
    today = date.fromisoformat(found["about"]["today"])
    who = {
        c["id"]: {
            "name": c["person"]["name"],
            "facts": {f["id"]: f["say"] for f in people.on(c, today)["facts"]},
        }
        for c in cast
    }
    data = {**found, "people": who, "groups": GROUPS, "cost_names": COSTS}
    data["place_names"] = {p: _place(p) for p in found["places"]}
    page = folder / "pages" / "asked.html"
    page.parent.mkdir(parents=True, exist_ok=True)
    page.write_text(window.filled("asked.html", data), encoding="utf-8", newline="\n")
    (folder / "asked.md").write_text(shown(found), encoding="utf-8", newline="\n")
    return page


# --- the run ---------------------------------------------------------------------------------------------


def what_it_takes(engine: str, reader: str, cast: list[people.Card], places: list[str]) -> str:
    """The judge's calls at the most: every direct answer, and each needed fact that only words can say."""
    words = 0
    for raw in cast:
        card = people.on(raw, date.today())
        holds = people.holds(card, 1)
        words += sum(holds[n]["kind"] == "text" for n in card["tasks"]["past"]["needs"])
    hers, most = len(reading.TASKS) * len(cast) * len(places), (2 * len(cast) + words) * len(places)
    what = f"{len(cast)} simulated people, three questions each in {', '.join(places)}"
    asked = [("her", f"Athena on {engine}", hers), ("judge", f"{reader}, at the most", most)]
    return run.estimate(what, asked)


def go(args: argparse.Namespace, cast: list[people.Card], say: Callable[[str], None]) -> None:
    this = record.Run(run.RUNS / args.name)
    about = this.begin(run.about_of(args, cast, record.instrument(args.people, INSTRUMENT)))
    say(f"instrument {about['instrument'][:16]}, app {about['app'][:12]}, {len(cast)} people")
    work = this.folder / "work"
    work.mkdir(parents=True, exist_ok=True)
    today = date.fromisoformat(about["today"])
    stage = Stage(args.app.resolve(), work, args.engine, args.model, args.seed, today, "")
    if not stage.simulated and stage.back(today):
        say(f"this run is of {today}; a model that is told the real date is {stage.back(today)} days on")
    meter = run.Meters(stage, this.folder, args)

    def left(raw: people.Card) -> bool:
        return any(_open(of(this.folder, raw["id"], p, t)) for p in args.places for t in reading.TASKS)

    run.in_batches(cast, left, partial(_person, stage, this.folder, args.places, say), meter)
    say("the judge reads")
    read_answers(stage, this.folder, cast, args.judge, args.judge_model)
    meter("after the judge")
    run.clean(work)


def _person(
    stage: Stage, folder: Path, places: list[str], say: Callable[[str], None], raw: people.Card
) -> None:
    one_person(stage, folder, places, raw, say)


def main(argv: list[str] | None = None) -> int:
    parser = run.arguments("What she answers as her memory grows.")
    parser.add_argument("--places", nargs="+", choices=list(PLACES), default=list(PLACES))
    parser.add_argument("--against", help="the name of another run, compared in pairs of the same people")
    parser.add_argument("--show", action="store_true", help="open the page of the run")
    args = run.parsed(parser, argv)
    cast, folder = people.load(args.people, only=args.only), run.RUNS / args.name
    other = run.RUNS / args.against if args.against else None
    for made in [f for f in (folder if args.show else None, other) if f is not None]:
        if not (made / "run.json").exists():
            raise SystemExit(f"there is no run called {made.name}")
    if not args.show:
        run.choose_judge(parser, args)
        if args.engine != "scripted":
            print(what_it_takes(args.engine, args.judge, cast, args.places))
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
    cast = [c for c in cast if c["id"] in ids]
    found = found_in(folder, cast, other)
    page = write(folder, found, cast)
    print(f"\n{shown(found)}\n{page}")
    if args.show:
        window.show(page.as_uri())
    return 0


if __name__ == "__main__":
    sys.exit(main())
