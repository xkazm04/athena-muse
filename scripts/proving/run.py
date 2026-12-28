"""Two days with her and with a plain chat, for all the simulated people, then the judge and the page.

    uv run --no-sync python scripts/proving/run.py --name try            a script plays her; no model
    uv run --no-sync python scripts/proving/run.py --name one --engine claude_code --yes-real
    uv run --no-sync python scripts/proving/run.py --name one --show     the page of a run
    uv run --no-sync python scripts/proving/run.py --name one --mark     the 48 papers, one at a time

Without `--yes-real` a run with a real engine says what it would ask and stops. Both plans' own meters are
read before and after each six people, and the run stops at `--stop-at` percent of a five-hour window or at
`--stop-week` percent of a week. The same line again goes on from what is written down; it may be ended at
any moment."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from functools import partial
from pathlib import Path
from typing import Any

import cards as people
import chat
import judge
import record
import results
import window
from play import HERE, EngineFailed, NotReached, Play, Stage, end_tree, environment, python

ROOT = HERE.parents[1]
RUNS = ROOT / "runs" / "proving"
BATCH = 6
SIDE = 4
STOP_AT = 40.0
STOP_WEEK = 85.0
FIVE_HOURS = 5 * 3600
WEEK = 7 * 86_400
#: What one call takes and costs at list price: assumed, from the figures in docs/features/proving.md.
EACH = {"her": (11.0, 0.058), "chat": (12.0, 0.03), "judge": (30.0, 0.0)}
#: Calls for one person. A scripted run counts 7 of hers; with a model she reads each answer again and
#: arranges her page, and 5 more for that are assumed. The chat's and the judge's are counted.
CALLS = {"her": 12, "chat": 7, "judge": 6}

Row = dict[str, Any]


class Stopped(Exception):
    """The run goes on another time. What is written down stands."""


class Window:
    """page.mjs, held open: her page of a project, from whichever daemon asks."""

    def __init__(self, app: Path, work: Path) -> None:
        argv = ["node", str(HERE / "page.mjs"), "--app", str(app), "--dist", str(work / "window")]
        self._log = (work / "window.log").open("ab")
        self._process = subprocess.Popen(
            [*argv, "--profile", str(work / "profile")],
            cwd=ROOT,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=self._log,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self._lock = threading.Lock()
        self._n = 0
        self._came: dict[int, Row] = {}
        self._news = threading.Condition()
        assert self._process.stdout is not None
        first = self._process.stdout.readline()
        if not first:
            self.close()
            raise SystemExit(
                f"her window did not open:\n{(work / 'window.log').read_text('utf-8', 'replace')[-800:]}"
            )
        self.origin = str(json.loads(first)["ready"])
        threading.Thread(target=self._hear, daemon=True).start()

    def _hear(self) -> None:
        assert self._process.stdout is not None
        for line in self._process.stdout:
            row = json.loads(line)
            with self._news:
                self._came[row["id"]] = row
                self._news.notify_all()
        with self._news:
            self._came[0] = {}  # it is gone: nobody waits for it any longer
            self._news.notify_all()

    def take(self, url: str, token: str, space: str, out: Path) -> list[Row]:
        assert self._process.stdin is not None
        with self._lock:
            self._n += 1
            n = self._n
            asked = {"id": n, "url": url, "token": token, "space": space, "out": str(out)}
            self._process.stdin.write((json.dumps(asked) + "\n").encode())
            self._process.stdin.flush()
        with self._news:
            if not self._news.wait_for(lambda: n in self._came or 0 in self._came, timeout=180):
                raise NotReached("her page did not open")
            row = self._came.get(n) or {"error": "her window went away"}
        if "error" in row:
            raise NotReached(f"her page did not open: {row['error']}")
        return list(row["blocks"])

    def close(self) -> None:
        end_tree(self._process)
        self._log.close()


def read_meters(stage: Stage) -> Row:
    argv = [python(stage.app), "-X", "utf8", str(HERE / "launch.py"), "meter", "--app", str(stage.app)]
    done = subprocess.run(argv, capture_output=True, env=environment(stage), timeout=400)
    try:
        found: Row = json.loads(done.stdout)
        return found
    except ValueError:
        return {"error": done.stderr.decode("utf-8", "replace")[-200:]}


def over(meters: Row, plans: list[str], stop_at: float, stop_week: float = STOP_WEEK) -> str | None:
    """Why the run stops here: a window is used so far, or nobody can say how far. A plan names its five
    hours only while one runs; its week says that it was read."""
    for plan in plans:
        windows = {k: w for k, w in meters.get(plan, {}).items() if isinstance(w, dict)}
        five, week = (
            [w["used_pct"] for w in windows.values() if w["length_s"] == length]
            for length in (FIVE_HOURS, WEEK)
        )
        if not five and not week:
            return f"how much of the {plan} plan is used could not be read"
        for used, of, line in ((five, "five hours", stop_at), (week, "week", stop_week)):
            if used and max(used) >= line:
                return f"{max(used):.0f} % of the {plan} plan's {of} is used; the stop is at {line:.0f} %"
    return None


class Meters:
    """Both plans' meters, read and written down before and after each few people; over the line it stops."""

    def __init__(self, stage: Stage, folder: Path, args: argparse.Namespace) -> None:
        self.stage, self.folder, self.args = stage, folder, args
        self.plans = [] if stage.simulated else plans_of(args.engine, args.judge)

    def __call__(self, when: str) -> None:
        if not self.plans:
            return
        found = read_meters(self.stage)
        record.add(self.folder / "meters.jsonl", {"when": when, "at": time.time(), **found})
        if (
            not self.args.no_meter
            and (why := over(found, self.plans, self.args.stop_at, self.args.stop_week)) is not None
        ):
            raise Stopped(why)


def in_batches(
    cast: list[people.Card],
    left: Callable[[people.Card], bool],
    one: Callable[[people.Card], None],
    meter: Meters,
) -> None:
    """Six people at a time, four of them side by side, and the meters around each six."""
    for i in range(0, len(cast), BATCH):
        six = cast[i : i + BATCH]
        if not any(left(raw) for raw in six):
            continue
        meter(f"before {six[0]['id']}")
        with ThreadPoolExecutor(SIDE) as pool:
            for job in [pool.submit(one, raw) for raw in six]:
                job.result()
        meter(f"after {six[-1]['id']}")


def head_of(app: Path) -> str:
    """The commit under test, and whether its code was changed since."""
    git = partial(subprocess.run, cwd=app, capture_output=True, text=True)
    head = str(git(["git", "rev-parse", "HEAD"]).stdout).strip()
    if git(["git", "status", "--porcelain", "--", "src", "apps/desktop/src"]).stdout.strip():
        head += " with changes"
    return head


def about_of(args: argparse.Namespace, cast: list[people.Card], instrument: str) -> Row:
    return {
        "instrument": instrument,
        "app": head_of(args.app.resolve()),
        "engine": args.engine,
        "model": args.model,
        "judge": args.judge,
        "judge_model": args.judge_model,
        "seed": args.seed,
        "people": [c["id"] for c in cast],
        "simulated": args.engine == "scripted",
        "today": date.today().isoformat(),
    }


def plans_of(*engines: str) -> list[str]:
    named = {"claude_code": "claude", "codex": "codex"}
    return [named[e] for e in dict.fromkeys(engines) if e in named]


def one_person(
    stage: Stage, run: record.Run, raw: people.Card, take: Any, say: Callable[[str], None]
) -> None:
    """Both arms of one person. What goes wrong is written down with where, and the others go on."""
    card = people.on(raw, stage.today - timedelta(days=1))
    given = stage.work / f"{raw['id']}.json"
    record.write(given, raw)
    for arm in record.ARMS:
        folder = run.of(raw["id"], arm)
        failed = folder / "failed.json"
        if all((folder / f"day{day}.json").exists() for day in record.DAYS):
            continue
        if (record.read(failed) or {}).get("kind") == "not reached":
            continue  # where she did not get to is a finding, and asking again would hide it
        failed.unlink(missing_ok=True)
        try:
            if arm == "athena":
                Play(stage, card, given, folder, take).run()
            else:
                chat.play(stage, run.of(raw["id"], "athena"), folder)
            say(f"{raw['id']}: {arm} done")
        except EngineFailed as e:
            record.write(failed, {"kind": "engine failed", "why": str(e)[:400]})
            say(f"{raw['id']}: {arm}: the engine failed: {e}")
        except (OSError, subprocess.SubprocessError) as e:
            record.write(failed, {"kind": "broke off", "why": f"{type(e).__name__}: {e}"[:400]})
            say(f"{raw['id']}: {arm}: broke off, and is taken up when the run goes on: {e}")
        except NotReached as e:
            # the chat waits for her talk: where that is tried again, so is this
            hers = (record.read(run.of(raw["id"], "athena") / "failed.json") or {}).get("kind")
            kind = hers if arm == "chat" and hers in ("engine failed", "broke off") else "not reached"
            record.write(failed, {"kind": kind, "why": str(e)[:400]})
            say(f"{raw['id']}: {arm}: {kind}: {e}")


def read_papers(stage: Stage, run: record.Run, cast: list[people.Card], reader: str, model: str) -> None:
    """The judge over every paper it has not read yet, and over each pair of the marked day."""
    folder = run.folder
    log, calls = folder / "judge.jsonl", folder / "judge" / "calls.jsonl"

    def ask(messages: list[dict[str, str]]) -> str:
        if reader == "scripted":
            return judge.stand_in(messages)
        return str(chat.ask(stage, reader, model, messages, calls)["text"])

    found = {r["key"]: r for r in results.papers(run, cast) if "text" in r}
    done = {(r["key"], r["sha"]) for r in record.rows(log)}
    lock = threading.Lock()

    def keep(key: str, sha: str, read: Callable[[], Row]) -> None:
        if (key, sha) in done:
            return
        row = read()
        with lock:
            record.add(log, {"key": key, "sha": sha, **row})

    jobs: list[tuple[str, str, Callable[[], Row]]] = []
    for raw in cast:
        for r in (r for r in found.values() if r["person"] == raw["id"]):
            jobs.append((r["key"], r["sha"], partial(judge.one, ask, raw, r["text"])))
        hers, chats = (found.get(results.key(raw["id"], arm, results.MARKED)) for arm in record.ARMS)
        if hers is not None and chats is not None:
            sha = results.mark(hers["sha"] + chats["sha"])
            jobs.append(
                (f"{raw['id']}:pair", sha, partial(judge.pair, ask, raw, hers["text"], chats["text"]))
            )
    with ThreadPoolExecutor(SIDE) as pool:
        for job in [pool.submit(keep, *j) for j in jobs]:
            job.result()


def for_lighttrack(run: record.Run, cast: list[people.Card]) -> None:
    """The recorded answers as LightTrack takes them: one case a person, and each arm's answer to it by
    name."""
    found = {r["key"]: r for r in results.papers(run, cast)}
    out = run.folder / "lighttrack"
    answers: dict[str, Row] = {}
    lines = []
    for raw in cast:
        words = f"{raw['opening']}\n\nWhen it is worth having: {raw['worth']}"
        lines.append(json.dumps({"id": raw["id"], "input": words, "expected": "pass"}, ensure_ascii=False))
        for arm in record.ARMS:
            for day in record.DAYS:
                r = found[results.key(raw["id"], arm, day)]
                checks = r.get("checks")
                gate = (
                    "not reached"
                    if checks is None
                    else "fail"
                    if checks["canary"] or checks["old"]
                    else "pass"
                )
                answers.setdefault(f"{arm}-day{day}", {})[raw["id"]] = {"output": r.get("text"), "gate": gate}
    out.mkdir(parents=True, exist_ok=True)
    (out / "cases.jsonl").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    record.write(out / "answers.json", answers)


def what_it_takes(engine: str, reader: str, n: int) -> str:
    names = {"her": f"Athena on {engine}", "chat": f"a plain chat on {engine}", "judge": reader}
    calls = [(who, name, CALLS[who] * n) for who, name in names.items()]
    return estimate(f"{n} simulated people, two days each", calls)


def estimate(what: str, asked: list[tuple[str, str, int]]) -> str:
    """What a real run would ask, before it is asked. `asked`: (who, by what name, how many calls)."""
    lines, seconds = [f"This asks real models. {what}, and all of it is an estimate:"], 0.0
    money = 0.0
    for who, name, calls in asked:
        each_s, each_usd = EACH[who]
        seconds += calls * each_s
        money += calls * each_usd
        lines.append(f"  {name}: about {calls} calls of {each_s:.0f} s")
    lines.append(
        f"  with {SIDE} side by side about {seconds / SIDE / 60:.0f} minutes and ${money:.0f} at list price"
    )
    lines.append(
        "  on a plan nothing is billed: how much of a window it takes is what the first six people show"
    )
    return "\n".join(lines)


def go(args: argparse.Namespace, cast: list[people.Card], say: Callable[[str], None]) -> None:
    run = record.Run(RUNS / args.name)
    app = args.app.resolve()
    about = about_of(args, cast, record.instrument(args.people))
    about = run.begin(about)  # a run that goes on keeps its own day
    say(f"instrument {about['instrument'][:16]}, app {about['app'][:12]}, {len(cast)} people")
    # throwaway, and gone at the end; a run that goes on finds its daemons' data there
    work = run.folder / "work"
    work.mkdir(parents=True, exist_ok=True)
    today = date.fromisoformat(about["today"])
    pages = Window(app, work)
    stage = Stage(app, work, args.engine, args.model, args.seed, today, pages.origin)
    meter = Meters(stage, run.folder, args)

    def left(raw: people.Card) -> bool:
        return not all((run.of(raw["id"], arm) / "day1.json").exists() for arm in record.ARMS)

    try:
        in_batches(cast, left, lambda raw: one_person(stage, run, raw, pages.take, say), meter)
    finally:
        pages.close()
    say("the judge reads")
    read_papers(stage, run, cast, args.judge, args.judge_model)
    meter("after the judge")
    for_lighttrack(run, cast)
    window.write(run.folder, results.results(run.folder, cast), cast)
    clean(work)


def clean(work: Path) -> None:
    """Takes away the throwaway folders of a run that came to its end; only what this run made there."""
    for _ in range(20):  # a browser or a database lets go of its files a moment after it ended
        shutil.rmtree(work, ignore_errors=True)
        if not work.exists():
            return
        time.sleep(0.5)
    print(f"left behind, a program still holds it: {work}")


def arguments(what: str) -> argparse.ArgumentParser:
    """What every run is told: its name, the app under test, who answers and who judges, and when to stop."""
    parser = argparse.ArgumentParser(description=what)
    parser.add_argument("--name", required=True, help="the run's folder in runs/proving")
    parser.add_argument("--app", type=Path, default=ROOT, help="the checkout under test, with its own .venv")
    parser.add_argument("--engine", choices=sorted(judge.VENDORS), default="scripted")
    parser.add_argument("--model", default="")
    parser.add_argument(
        "--judge", choices=sorted(judge.VENDORS), help="codex, or claude_code when she runs on codex"
    )
    parser.add_argument("--judge-model", default="")
    parser.add_argument("--people", type=Path, default=people.PEOPLE, help="a folder of cards")
    parser.add_argument("--only", nargs="*", help="these people alone")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--stop-at", type=float, default=STOP_AT, help="percent of a five-hour window")
    parser.add_argument("--stop-week", type=float, default=STOP_WEEK, help="percent of a week")
    parser.add_argument(
        "--no-meter", action="store_true", help="go on where the plans' meters cannot be read or say stop"
    )
    parser.add_argument("--yes-real", action="store_true", help="ask real models")
    return parser


def parsed(parser: argparse.ArgumentParser, argv: list[str] | None) -> argparse.Namespace:
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,40}", args.name):
        parser.error("a name is small letters, figures and dashes")
    return args


def choose_judge(parser: argparse.ArgumentParser, args: argparse.Namespace) -> None:
    """The judge that was named, or one of another maker than the engine's."""
    if args.judge is None:
        args.judge = {"scripted": "scripted", "codex": "claude_code", "openai_api": "claude_code"}.get(
            args.engine, "codex"
        )
    if (why := judge.refuse(args.engine, args.judge)) is not None:
        parser.error(why)


def clocked() -> Callable[[str], None]:
    """Prints a line with the seconds since the run began."""
    began = time.monotonic()

    def say(line: str) -> None:
        print(f"{time.monotonic() - began:6.0f} s  {line}", flush=True)

    return say


def main(argv: list[str] | None = None) -> int:
    parser = arguments("Two days with her and with a plain chat.")
    parser.add_argument("--show", action="store_true", help="open the page of the run")
    parser.add_argument("--mark", action="store_true", help="open the papers to mark")
    parser.add_argument("--marks", type=Path, help="take in marks copied out of another window")
    args = parsed(parser, argv)
    cast = people.load(args.people, only=args.only)
    if args.show or args.mark or args.marks:
        return window.open_run(RUNS / args.name, cast, "mark" if args.mark else "page", args.marks)
    choose_judge(parser, args)
    if args.engine != "scripted":
        print(what_it_takes(args.engine, args.judge, len(cast)))
        if not args.yes_real:
            print("\nNothing was asked. Add --yes-real to start.")
            return 2
    try:
        with record.alone(RUNS / args.name):
            go(args, cast, clocked())
    except Stopped as e:
        print(f"Stopped: {e}. The same line goes on from here.")
        return 3
    found = results.results(RUNS / args.name, cast)
    print(f"\n{found['verdict']['sentence']}\n{RUNS / args.name / 'pages' / 'page.html'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
