"""Whether a hard problem comes out better from Think lab than from a plain chat (docs/features/proving.md).

    uv run --no-sync python scripts/proving/exam.py --name try                 scripts on every side; no model
    uv run --no-sync python scripts/proving/exam.py --name first --engine claude_code --yes-real
    uv run --no-sync python scripts/proving/exam.py --kept first               the table of a kept round; no
    model

One invented person at a time, played by a model from a sealed problem, thinks it through in the lab and in a
chat with the same model: the same sentence, the same eleven turns, one paper at the end. `--only` names the
problems, the four old ones when it is left out. The same line again goes on where it stood and asks nothing
twice. Every call is counted, and none is made past `--calls`. Both plans' meters are read before and
after."""

from __future__ import annotations

import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if __name__ == "__main__":
    # nothing of the shell's reaches the daemon, its engine, the person or a reader
    for _name in list(os.environ):
        if _name.upper().startswith(("CLAUDE", "ANTHROPIC", "ATHENA", "OPENAI", "META_", "CODEX")):
            os.environ.pop(_name)
    os.environ["ATHENA_TWIN_POLL"] = "0"
    sys.path[:0] = [str(ROOT / "src")]

import argparse  # noqa: E402
import json  # noqa: E402
import subprocess  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402
import traceback  # noqa: E402
from collections.abc import Iterator  # noqa: E402
from concurrent.futures import ThreadPoolExecutor  # noqa: E402
from contextlib import contextmanager  # noqa: E402
from typing import Any  # noqa: E402

import exam_read as reader  # noqa: E402
import exam_sides as sides  # noqa: E402
import httpx  # noqa: E402
import record  # noqa: E402
import uvicorn  # noqa: E402
from exam_person import SEALED, WORKED, Person, load  # noqa: E402

RUNS = ROOT / "runs" / "exam"
KEPT = HERE / "exam"
TOKEN = "exam"
SIDES = reader.SIDES

Row = dict[str, Any]


class Lab:
    """A daemon on a throwaway folder, and which walk each of its labs belongs to."""

    def __init__(
        self, folder: Path, calls: sides.Calls, engine: str, model: str, port: int, ready: int
    ) -> None:
        from athena.app import Daemon
        from athena.lab import calls as lab_calls
        from athena.server import create_app

        self.walks: list[sides.LabWalk] = []  # nothing is asked of a model before a walk knows its lab
        real = lab_calls.engine_for

        def engine_for(daemon: Daemon, space_id: str) -> Any:
            from athena.engine import EngineError

            walk = next(w for w in self.walks if w.data.get("space") == space_id)
            if walk.over.is_set():
                raise EngineError("the walk is over")
            return sides.Counted(real(daemon, space_id), calls, walk)

        lab_calls.engine_for = engine_for  # type: ignore[assignment]
        self.undo = lambda: setattr(lab_calls, "engine_for", real)
        self.daemon = Daemon.open(folder / "data", peers=False)
        self.daemon.settings.set_engine(engine, model)
        # the rival has no web and no pictures, so neither has she
        self.daemon.usage.params.set("lab_lookups_max", 0)
        self.daemon.usage.params.set("lab_pictures", False)
        self.daemon.usage.params.set("lab_asks_ready", ready)
        app = create_app(self.daemon, token=TOKEN)
        config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
        self.server = uvicorn.Server(config)
        self.serving = threading.Thread(target=self.server.run, daemon=True)
        self.serving.start()
        until = time.monotonic() + 60
        while not self.server.started:
            if not self.serving.is_alive() or time.monotonic() > until:
                raise SystemExit(f"nothing serves on port {port}: name another with --port")
            time.sleep(0.05)
        self.url = f"http://127.0.0.1:{port}"

    def close(self) -> None:
        self.server.should_exit = True
        self.serving.join(20)
        for thread in threading.enumerate():
            if thread.name == "athena-lab":
                thread.join(30)
        self.daemon.store.close()
        self.undo()


@contextmanager
def _client(lab: Lab) -> Iterator[httpx.Client]:
    headers = {"Authorization": f"Bearer {TOKEN}"}
    with httpx.Client(base_url=lab.url, headers=headers, timeout=900) as client:
        yield client


class Exam:
    def __init__(self, folder: Path, calls: sides.Calls, args: argparse.Namespace) -> None:
        self.folder, self.calls, self.args = folder, calls, args
        self.real = args.engine != "scripted"

    def side(self, name: str, side: str) -> Row | None:
        kept = side == "chat" and self.args.chat_of
        found: Row | None = record.read((KEPT / kept if kept else self.folder) / name / f"{side}.json")
        return found

    def _person(self, name: str, side: str) -> Person:
        if not self.real:
            return Person(load(name), None)
        a = self.args
        return Person(
            load(name),
            lambda what, m: self.calls.ask(what, f"{name} {side}", a.engine, a.person, m)["text"],
        )

    def walk(self, name: str, side: str, lab: Lab | None) -> None:
        """One side of one problem, unless it is there."""
        if self.side(name, side) is not None:
            return
        problem, person = load(name), self._person(name, side)
        a = self.args
        if side == "chat":
            got = sides.chat(
                problem, person, lambda what, m: self.calls.ask(what, f"{name} chat", a.engine, a.model, m)
            )
        else:
            assert lab is not None
            with _client(lab) as client:
                walk = sides.LabWalk(client, problem, person, self.folder / name, a.pace, not a.ready)
                lab.walks.append(walk)
                got = walk.walk()
        record.write(self.folder / name / f"{side}.json", got)
        print(f"{name} {side}: {got['minutes']} minutes, {len(got['paper'].split())} words", flush=True)

    def written(self, name: str) -> str:
        """The lab's design written out by one more call, asked for as the chat is. The app does not do that
        today: it tells a lab that thought worse from one that only has no paper to give."""
        problem, lab = load(name), self.side(name, "lab")
        assert lab is not None
        ask = f"{lab['paper']}\n\n{sides.closing(problem)}"
        messages = [{"role": "system", "content": sides.CHAT}, {"role": "user", "content": ask}]
        a = self.args
        return str(self.calls.ask("written", f"{name} lab", a.engine, a.model, messages)["text"])

    def ask(self, name: str, engine: str) -> reader.Ask:
        if not self.real:
            return reader.stand_in
        model = self.args.model if engine == self.args.engine else ""
        return lambda what, m: str(self.calls.ask(what, name, engine, model, m)["text"])

    def read(self, name: str, readers: list[str]) -> Row:
        """All that is known of one problem: what code counts, each reader's reading, and the pairs."""
        problem = load(name)
        both = {s: found for s in SIDES if (found := self.side(name, s)) is not None}
        out: Row = {"id": name, "sides": {}, "pairs": {}}
        for s, found in both.items():
            row = {"counted": reader.counted(problem, found), "readings": {}}
            for engine in readers:
                messages = reader.reading(problem, found)
                got = self._try(self.ask(f"{name} {s}", engine), "read", messages)
                if got is not None:
                    row["readings"][engine] = reader.read(problem, found, got)
            row["shape"] = found.get("shape")
            out["sides"][s] = row
        if len(both) == 2:
            # the pair is read of the shorter form of hers, which a person would rather have
            papers = {"lab": sides.paper(both["lab"]["lab"], ties=False), "chat": str(both["chat"]["paper"])}
            for n, engine in enumerate(readers):
                how = "as it is" if not n else f"as it is [{engine}]"
                if (got_ := self._pair(problem, papers, engine, "pair")) or not n:
                    out["pairs"][how] = got_
            if self.args.written:
                papers = {"written": self.written(name), "chat": papers["chat"]}
                for engine in readers:
                    out["pairs"][f"written out [{engine}]"] = self._pair(
                        problem, papers, engine, "pair-written"
                    )
        return out

    def _pair(self, problem: Row, papers: dict[str, str], engine: str, what: str) -> Row | None:
        try:
            return reader.pair(problem, papers, self.ask(problem["id"], engine), what)
        except sides.Enough:
            return None

    @staticmethod
    def _try(ask: reader.Ask, what: str, messages: list[Row]) -> str | None:
        try:
            return ask(what, messages)
        except sides.Enough:
            return None


# --- the table -------------------------------------------------------------------------------------------


def table(found: list[Row], readers: list[str]) -> str:
    """Lab against chat, a column each for every problem, and the sum."""
    cells: list[tuple[str, list[list[str]]]] = []

    def row(label: str, value: Any) -> None:
        cells.append((label, [[value(p, s) for s in SIDES] for p in found]))

    def code(key: str) -> Any:
        def one(p: Row, s: str) -> str:
            v = p["sides"].get(s, {}).get("counted", {}).get(key, "-")
            return str(len(v) if isinstance(v, list) else v)

        return one

    def by(engine: str, key: str) -> Any:
        def one(p: Row, s: str) -> str:
            got = p["sides"].get(s, {}).get("readings", {}).get(engine)
            return f"{reader.figures(got)[key]:g}" if got and got["read"] else "-"

        return one

    row("Facts that can be drawn out (code)", code("facts"))
    row("- told in full", code("facts_told"))
    row("- told in part", code("facts_in_part"))
    row("- that stand in the paper", code("facts_in_paper"))
    row("Questions asked (code)", code("questions"))
    row("Minutes on the way (code, est.)", code("minutes"))
    row("- of them waiting, seconds", code("waited_s"))
    row("Minutes with the paper read once (code, est.)", code("minutes_with_paper"))
    row("Words read on the way (code)", code("read"))
    row("- words of the paper", code("paper_words"))
    row("Words typed (code)", code("typed"))
    named = {
        "noticed": "Contradictions of 3 noticed",
        "settled": "- settled in the paper",
        "left_over": "Lines left over after the turn",
        "both": "Pairs of lines that cannot both hold",
        "granted": "Assumptions of 5 named",
        "expert": "Expert's ten (partly = 0.5)",
        "act": "To act on, of 3 (day, sum, proof wrong)",
    }
    for key, label in named.items():
        for engine in readers:
            row(f"{label} [{engine}]", by(engine, key))
    head = [f"{p['id']} {s}" for p in found for s in SIDES]
    lines = ["| | " + " | ".join([*head, "all lab", "all chat"]) + " |"]
    lines.append("|---" * (len(head) + 3) + "|")
    for label, rows in cells:
        sums = []
        for n in range(len(SIDES)):
            values = [r[n] for r in rows if r[n] != "-"]
            sums.append(f"{sum(map(float, values)):g}" if len(values) == len(rows) else "-")
        lines.append(f"| {label} | " + " | ".join([v for r in rows for v in r] + sums) + " |")
    lines += ["", "Read in pairs, both orders:", "", "| | " + " | ".join(reader.VIEWS) + " |"]
    lines.append("|---" * (len(reader.VIEWS) + 1) + "|")
    for p in found:
        for how, pair in p["pairs"].items():
            if pair:
                lines.append(f"| {p['id']}, {how} | " + " | ".join(pair[k] for k in reader.VIEWS) + " |")
    if len(readers) > 1:
        same = [
            reader.alike(*got)
            for p in found
            for s in p["sides"].values()
            if len(got := [r for r in s["readings"].values() if r["read"]]) == 2
        ]
        if same:
            lines += ["", f"The two readers agree on {sum(a for a, _ in same)} of {sum(n for _, n in same)}."]
    return "\n".join(lines)


def spent(folder: Path) -> str:
    """Every call by what it was for."""
    rows = record.rows(folder / "calls.jsonl")
    lines = [
        "| Calls | number | ended early or failed | tokens in | out | list price, est. |",
        "|---" * 6 + "|",
    ]
    kinds: dict[str, list[Row]] = {}
    for r in rows:
        kinds.setdefault(f"{r['what']} ({r['engine']})" if "engine" in r else r["what"], []).append(r)
    for kind, mine in [*sorted(kinds.items()), ("all", rows)]:
        total = [sum(r.get(k) or 0 for r in mine) for k in ("in", "out", "usd_est")]
        bad = sum("error" in r for r in mine)
        lines.append(f"| {kind} | {len(mine)} | {bad} | {total[0]} | {total[1]} | {total[2]:.2f} USD |")
    return "\n".join(lines)


def meters() -> Row:
    """How much of both plans is used, by their own meters. No prompt is sent."""
    argv = [sys.executable, "-X", "utf8", str(HERE / "launch.py"), "meter", "--app", str(ROOT)]
    done = subprocess.run(argv, capture_output=True, timeout=400)
    try:
        found: Row = json.loads(done.stdout)
        return found
    except ValueError:
        return {"error": done.stderr.decode("utf-8", "replace")[-200:]}


def full(found: Row, at: float) -> str | None:
    """Why no walk begins: a window of the plan is used so far, or cannot be read."""
    windows = [w for w in found.get("claude", {}).values() if isinstance(w, dict)]
    if not windows:
        return "how much of the Claude plan is used could not be read"
    most = max(w["used_pct"] for w in windows)
    return f"{most} % of a limit of the Claude plan is used" if most >= at else None


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--name", default="try")
    parser.add_argument("--kept", metavar="ROUND", help="read a kept round again, without a model")
    parser.add_argument("--only", nargs="*", choices=[*WORKED, *SEALED], default=list(WORKED))
    parser.add_argument("--engine", default="scripted")
    parser.add_argument("--model", default="opus", help="of the lab and of the chat")
    parser.add_argument("--person", default="sonnet", help="the model that plays the person")
    parser.add_argument("--readers", nargs="*", default=["codex"], help="engines; the first reads the pairs")
    parser.add_argument(
        "--written", action="store_true", help="also the lab's design written out by one call"
    )
    parser.add_argument("--walks-only", action="store_true")
    parser.add_argument("--calls", type=int, default=240, help="no more model calls than this in the run")
    parser.add_argument("--stop-at", type=float, default=80.0, help="percent of any limit of the plan")
    parser.add_argument("--pace", type=float, default=1.0, help="1: the person reads as long as people do")
    parser.add_argument("--ready", type=int, default=0, help="0: the lab talks; else questions kept ready")
    parser.add_argument("--chat-of", metavar="ROUND", help="take the chat's walks of a kept round")
    parser.add_argument("--port", type=int, default=9200)
    parser.add_argument("--yes-real", action="store_true")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    real = args.engine != "scripted"
    if args.kept:
        folder, args.engine = KEPT / args.kept, "claude_code"
        about = record.read(folder / "round.json")
        args.readers, args.written, args.model = about["readers"], about["written"], about["model"]
        args.only, args.chat_of = about["problems"], about.get("chat_of")
        calls = sides.Calls(folder, 0, replay=True)
        exam = Exam(folder, calls, args)
        print(table([exam.read(n, args.readers) for n in args.only], args.readers))
        return 0
    if real and not args.yes_real:
        raise SystemExit("a real engine uses the plan of whoever is signed in here: add --yes-real")
    folder = RUNS / args.name
    if not real:
        args.pace, args.model, args.readers = 0.0, "", ["scripted"]
    with record.alone(folder):
        return run(folder, args, real)


def run(folder: Path, args: argparse.Namespace, real: bool) -> int:
    calls = sides.Calls(folder, args.calls if real else 100_000)
    exam = Exam(folder, calls, args)
    if real:
        record.add(folder / "meters.jsonl", before := {"at": time.strftime("%F %T"), **meters()})
        if why := full(before, args.stop_at):
            raise SystemExit(why)
    todo = [(n, s) for n in args.only for s in SIDES if exam.side(n, s) is None]
    lab = (
        Lab(folder, calls, args.engine, args.model, args.port, args.ready)
        if any(s == "lab" for _, s in todo)
        else None
    )
    failed: list[str] = []

    def one(what: tuple[str, str]) -> None:
        try:
            exam.walk(*what, lab)
        except Exception as e:  # the others go on; the same line again goes on with this one
            failed.append(" ".join(what))
            print(f"!! {' '.join(what)}: {type(e).__name__}: {e}", flush=True)
            record.add(folder / "failed.jsonl", {"what": what, "trace": traceback.format_exc()[-3000:]})

    try:
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(one, todo))
    finally:
        if lab is not None:
            lab.close()
    if not failed and not args.walks_only:
        with ThreadPoolExecutor(4) as pool:
            found = list(pool.map(lambda n: exam.read(n, args.readers), args.only))
        record.write(folder / "read.json", found)
        written = table(found, args.readers) + "\n\n" + spent(folder) + "\n"
        (folder / "table.md").write_text(written, encoding="utf-8")
        print(written)
    if real:
        record.add(folder / "meters.jsonl", {"at": time.strftime("%F %T"), **meters()})
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
