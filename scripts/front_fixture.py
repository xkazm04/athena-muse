"""Fills a NEW, empty data folder with one project added from a folder, as large as such a project gets in
some weeks, and with a page of its own over that folder's files (ADR 0240, docs/features/project-pages.md).

    uv run python scripts/front_fixture.py <data_dir>                # an invented bakery with some forty runs
        --serve 8790 --origin http://localhost:1435                  # then serves the folder on loopback
        --page <folder>     # a page that lies there as page.html with files.json, over what data.json beside
                            # it holds: its files become a repository, its runs and goals the project's

`node scripts/look.mjs front --life front` opens it, and ATHENA_FRONT_PAGE names a --page for it. While it is
served a page laid in `<data_dir>/front/` (page.html, files.json) takes the place of the one that stands, for
tests. Everything in the bakery is invented and its name says simulated. Nothing runs by itself here."""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import random
import secrets
import subprocess
import sys
from datetime import timedelta
from pathlib import Path
from typing import Any

from athena import clock, server
from athena.app import Daemon
from athena.buildup import adopt
from athena.codes import said
from athena.frontpage import show, store
from athena.openwork import store as roadmaps
from athena.runs.puts_in import PutsInHost
from athena.runs.service import Runs
from athena.runs.store import Run, RunTable
from athena.runs.yours import needs_you

MARK = "(simulated)"
SEED = 20270101
NAME = f"Sourdough trials {MARK}"
WORD = {"branch": "main", "push": False, "since": "2026-12-20T08:00:00Z"}

#: What is worked on in the bakery, each as somebody would write it: some short, some as long as a title may be.
PIECES = (
    "The rye starter is fed by weight and not by spoon",
    "A loaf that did not rise is told apart from one that was baked too early, by its height and by its crumb",
    "The oven's own clock is not trusted: each bake is timed from the moment the door closes until it opens again",
    "Flour from the second mill has a column of its own",
    "Every trial says how warm the room was, also the eleven from last winter that were written down without it",
    "The picture of the crumb is measured the same way twice, and a trial whose two readings differ is baked again",
    "Salt is counted into the baker's percentage",
    "The list of trials reads the day as it was written, whichever way round the day and the month stand in it",
)
REMARK = (
    "The reading of the crumb takes the darkest tenth of the picture for holes, so a loaf with a dark crust is "
    "scored as more open than it is. trials/crumb.py counts the crust in: it cuts the slice at a fixed edge of "
    "40 pixels, and the pictures of the second camera have a crust of 55 to 70. Nine of the 31 trials were taken "
    "with it. The test beside it uses one picture of the first camera and passes either way."
)


def git(root: Path, *args: str) -> str:
    done = subprocess.run(["git", "-C", str(root), *args], capture_output=True, check=True)
    return done.stdout.decode("utf-8").strip()


def repository(root: Path, first: dict[str, str], waiting: dict[str, str]) -> tuple[str, str]:
    """A repository with `first` on its branch and `waiting` on a branch of an agent's; both commits."""
    root.mkdir(parents=True)
    git(root, "init", "-q", "-b", "main")
    for key, value in (
        ("user.name", "nobody"), ("user.email", "nobody@example.invalid"), ("core.autocrlf", "false"),
        ("commit.gpgsign", "false"),
    ):  # fmt: skip
        git(root, "config", key, value)

    def commit(files: dict[str, str], words: str) -> str:
        for path, text in files.items():
            at = root / path
            at.parent.mkdir(parents=True, exist_ok=True)
            at.write_text(text, encoding="utf-8", newline="\n")
        git(root, "add", "-A")
        git(root, "commit", "-q", "--allow-empty", "-m", words)
        return git(root, "rev-parse", "HEAD")

    base = commit(first, "What was there")
    git(root, "switch", "-q", "-c", "athena/newest")
    head = commit(waiting, "What the newest piece holds")
    git(root, "switch", "-q", "main")
    return base, head


def project(daemon: Daemon, root: Path, name: str, priorities: list[str]) -> tuple[str, list[str]]:
    space = adopt.project(daemon, name, root)
    roadmaps.point_at(daemon, space, root)
    roadmaps.agree(daemon, space, {})
    plan = roadmaps.change(
        daemon,
        space,
        {
            "priorities": [{"id": "", "title": title} for title in priorities],
            "agents": ["claude_code"],
            "checks": ["npm test"],
            "autonomy": "picks",
            "containment": "sandbox",
            "open_agents": True,
            "refills": True,
            "mends": True,
        },  # fmt: skip
    )
    roadmaps.keep_word(daemon, space, WORD)
    return space, [p["id"] for p in plan["priorities"]]


def _ago(hours: float) -> str:
    return clock.iso(clock.now() - timedelta(hours=hours))


def run_row(space: str, root: Path, base: str, head: str, run: dict[str, Any]) -> Run:
    body = {
        "agent": "claude_code", "sandboxed": False, "branch": f"athena/{run['id'][-6:]}", "reading": "clean",
        "checks": [{"command": "npm test", "ok": run["status"] != "failed", "tests": True}],
        "changed": {"files": 7, "added": 312, "removed": 48},
        **{k: v for k, v in run.items() if k not in ("id", "status", "started") and v},
    }  # fmt: skip
    place = {
        "repo": git(root, "rev-parse", "--show-toplevel").replace("/", os.sep),
        "base": base,
        "head": head,
    }
    return Run(run["id"], space, run["status"], run["started"], None, body, {**place, "base_branch": "main"})


# --- the bakery --------------------------------------------------------------------------------------------


def _trials(rng: random.Random, n: int) -> str:
    out = io.StringIO()
    table = csv.writer(out, lineterminator="\n")
    table.writerow(["trial", "day", "flour", "water", "hours", "height_mm", "open"])
    for i in range(n):
        height = round(62 + 30 * rng.random() + (8 if i > n // 2 else 0))
        flour = rng.choice(["rye", "spelt", "wheat"])
        table.writerow(
            [i + 1, f"2026-{10 + i // 15:02}-{1 + i % 28:02}", flour, 68 + i % 9, 14 + i % 7, height]
        )
    return out.getvalue()


def bakery(daemon: Daemon, folder: Path) -> str:
    rng = random.Random(SEED)
    first = {
        "README.md": "# Sourdough trials\n",
        "trials/trials.csv": _trials(rng, 31),
        "NEXT.md": "# Next\n",
    }
    recipes = {
        f"recipes/{name.lower()}.json": json.dumps({"name": name, "water": water, "hours": hours, "proven": proven})
        for name, water, hours, proven in (
            ("Rye", 78, 18, True), ("Spelt", 70, 16, True), ("Wheat", 68, 20, False), ("Mixed", 74, 19, False),
        )
    }  # fmt: skip
    base, head = repository(folder / "sourdough", first | recipes, {"trials/trials.csv": _trials(rng, 44)})
    root = folder / "sourdough"
    space, (proof, oven) = project(
        daemon, root, NAME, ["Know why a loaf fails", "One recipe that always works"]
    )
    table, goals, rows = RunTable(daemon.store), [], []
    for n in range(41):
        status = "done" if n < 6 else "failed" if n in (9, 17, 30) else "running" if n == 40 else "review"
        title = PIECES[n % len(PIECES)] + (f", part {n // len(PIECES) + 1}" if n >= len(PIECES) else "")
        goal = {
            "id": f"goal_{n:02}", "priority": proof if n % 5 else oven, "title": title[:120], "status": status,
            "done_when": "A test shows it on the trials of this winter, and fails without the change.",
        }  # fmt: skip
        goals.append(goal)
        run: dict[str, Any] = {
            "id": f"agrun_{n:012x}",
            "goal": goal["id"],
            "title": title[:120],
            "status": status,
        }
        run |= {"started": _ago(84 - 2 * n), "ended": _ago(83.2 - 2 * n) if n < 40 else None}
        if status != "running":
            run["summary"] = f"I changed how the trials are read. {REMARK} " * (1 + n % 6)
        if status == "failed":
            why = said("runs.check_failed", command="npm test")
            run |= {"reason": why.text, "reason_code": why.code}
        if status == "review":
            why = said("runs.merge_order", goal=PIECES[(n - 1) % len(PIECES)])
            if n in (6, 7):
                why = said("runs.waits_tests_gone", files=["tests/test_crumb.py"])
            elif n == 39:
                why = said("runs.waits_objections")
                run |= {"objections": [REMARK, " ".join([REMARK] * 24)[:10_000]], "reading": "open"}
            run |= {"waits": why.text, "waits_code": why.code, "builds_on": [r["id"] for r in rows[-2:]]}
            rows.append(run)
        table.insert(run_row(space, root, base, head, run))
    goals += [
        {"id": f"goal_q{n}", "priority": (proof, oven)[n % 2], "title": title, "status": status,
         "done_when": "It is shown on a trial."}
        for n, (title, status) in enumerate((
            ("A trial without a picture says so in the list", "queued"),
            ("The scale is read straight from its own display", "queued"),
            ("The two cameras agree on one loaf", "proposed"), ("Trials from before October", "dropped"),
        ))
    ]  # fmt: skip
    body = roadmaps._row(daemon, space)
    assert body is not None
    roadmaps._put(daemon, space, body[0], {**body[1], "goals": goals, "simulated": True})
    _cards(daemon, space)
    for words in ("First", "Second"):
        store.put(daemon, space, PAGE.replace("WORDS", words), FILES, by="Claude Code")
    return space


def _cards(daemon: Daemon, space: str) -> None:
    """A merge card for each piece that needs the person: what they sign when they press it."""
    table, road = RunTable(daemon.store), roadmaps.roadmap(daemon, space)
    for run in table.of_space(space):
        if run.status != "review" or not needs_you(run, road, given=True):
            continue
        asks = {"run": run.id, "where": "main", "goal": run.body["title"], "branch": run.body["branch"],
                "agent": run.body["agent"], "sandboxed": False, **run.body["changed"],
                "paths": ["trials/trials.csv"], "checks": run.body["checks"], "summary": run.body.get("summary", "")}  # fmt: skip
        label = said("runs.merge_card", goal=run.body["title"])
        run.body["card"] = daemon.gate.file(space, "run_merge", asks, label)["id"]
        table.save(run)


FILES = {"files": [{"path": "trials/trials.csv"}, {"path": "recipes/*.json"}, {"path": "cellar/today.json", "from": "folder"}]}  # fmt: skip
PAGE = """<!doctype html>
<html lang="en"><head><title>Sourdough trials</title><style>
:root { --ground: #f4efe6; --ink: #2b2620; --quiet: #6d6357; --line: #d8cdbd; --crust: #a4551e; }
@media (prefers-color-scheme: dark) { :root { --ground: #14120f; --ink: #ece4d8; --quiet: #a99d8d; --line: #3a342c; --crust: #e0925a; } }
:root[data-theme="light"] { --ground: #f4efe6; --ink: #2b2620; --quiet: #6d6357; --line: #d8cdbd; --crust: #a4551e; }
:root[data-theme="dark"] { --ground: #14120f; --ink: #ece4d8; --quiet: #a99d8d; --line: #3a342c; --crust: #e0925a; }
* { box-sizing: border-box; } body { margin: 0; background: var(--ground); color: var(--ink); font: 16px/1.5 "Segoe UI", system-ui, sans-serif; }
main { max-width: 1180px; margin: 0 auto; padding: 32px 32px 64px; }
h1 { margin: 0; font-size: 30px; line-height: 1.2; font-weight: 600; text-wrap: balance; } p { margin: 8px 0 0; } .quiet { color: var(--quiet); }
button { font: inherit; color: inherit; background: none; border: 0; border-bottom: 1px solid var(--crust); padding: 2px 0; cursor: pointer; text-align: start; }
ul { list-style: none; margin: 20px 0 0; padding: 0; } li { padding: 10px 0; border-top: 1px solid var(--line); }
svg { display: block; width: 100%; height: 240px; margin-top: 28px; } svg rect { fill: var(--quiet); } svg rect.best { fill: var(--crust); }
</style></head><body><main id="all"></main>
<script>
const data = JSON.parse(document.getElementById("data").textContent);
const el = (name, more = {}, ...kids) => { const e = Object.assign(document.createElement(name), more); e.append(...kids.filter(Boolean)); return e; };
function ask(kind, id) { parent.postMessage({ type: "ask", kind, id }, "*"); }
const trials = data.files["trials/trials.csv"] ?? [], best = trials.reduce((a, b) => (+b.height_mm > +a.height_mm ? b : a), trials[0]);
const mine = data.runs.filter((r) => r.needs_you), box = (x, y, w, h, c) => { const r = document.createElementNS("http://www.w3.org/2000/svg", "rect"); for (const [k, v] of Object.entries({ x, y, width: w, height: h, class: c })) r.setAttribute(k, v); return r; };
const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 1100 240"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "How high each loaf rose, the first trial on the left");
trials.forEach((t, i) => svg.append(box((i * 1100) / trials.length, 240 - 2 * t.height_mm, 1100 / trials.length - 4, 2 * t.height_mm, t === best ? "best" : "")));
document.getElementById("all").append(
  el("h1", {}, best ? `The best loaf so far is trial ${best.trial}: ${best.flour}, ${best.height_mm} mm high` : "No loaf was baked yet"),
  el("p", { className: "quiet" }, `${trials.length} trials${data.commit?.waiting ? ", from the newest finished work, which is not in the project yet" : ""}. WORDS page.`), svg,
  el("ul", { id: "mine" }, ...mine.map((r) => el("li", {}, el("button", { onclick: () => ask("run", r.id) }, r.title), el("p", { className: "quiet" }, r.waits ?? "It waits for your signature.")))),
  el("p", {}, el("button", { id: "work", onclick: () => ask("work") }, `All ${data.runs.length} pieces of work`)),
  el("p", {}, el("button", { id: "goal", onclick: () => ask("goal", data.goals.find((g) => g.status === "queued")?.id) }, "What is baked next")));
</script></body></html>
"""  # noqa: E501


# --- a page that lies in a folder ---------------------------------------------------------------------------


def _as_file(path: str, what: Any) -> str:
    """What a page was given of a file, as the file it came out of."""
    if path.endswith((".md", ".txt")):
        return str(what)
    if path.endswith(".jsonl"):
        return "".join(json.dumps(one, ensure_ascii=False) + "\n" for one in what)
    if path.endswith(".csv"):
        out = io.StringIO()
        table = csv.DictWriter(out, list(what[0]) if what else [], lineterminator="\n")
        table.writeheader()
        table.writerows(what)
        return out.getvalue()
    return json.dumps(what, ensure_ascii=False)


def laid(daemon: Daemon, folder: Path, page: Path) -> str:
    told = json.loads((page / "data.json").read_text(encoding="utf-8"))
    files = {path: _as_file(path, what) for path, what in told["files"].items()}
    base, head = repository(folder / "laid", {"README.md": "# Laid\n"}, files)
    for path, text in files.items():  # and as they lie in the folder, for what git does not keep
        at = folder / "laid" / path
        at.parent.mkdir(parents=True, exist_ok=True)
        at.write_text(text, encoding="utf-8", newline="\n")
    titles = [p["title"] for p in told["priorities"]] or ["All of it"]
    space, ids = project(daemon, folder / "laid", told["project"]["name"], titles)
    home = {p["id"]: i for p, i in zip(told["priorities"], ids, strict=False)}
    goals = [{**g, "priority": home.get(g.get("priority"), ids[0])} for g in told["goals"]]
    by_title = {g["title"]: g["id"] for g in goals}
    for run in told["runs"]:
        code = run.pop("waits_code", None)
        run.pop("needs_you", None)
        why = {"code": code if isinstance(code, str) else "openwork.versions.stuck", "values": {}}
        if run["status"] == "review":
            run["waits_code"] = why
        elif run.get("waits"):
            run |= {"reason": run.pop("waits"), "reason_code": why}
        run["goal"] = run.get("goal") or by_title.get(run["title"], "goal_gone")
        RunTable(daemon.store).insert(run_row(space, folder / "laid", base, head, run))
    row = roadmaps._row(daemon, space)
    assert row is not None
    roadmaps._put(daemon, space, row[0], {**row[1], "goals": goals})
    _put(daemon, space, page)
    return space


def _put(daemon: Daemon, space: str, page: Path) -> None:
    files = json.loads((page / "files.json").read_text(encoding="utf-8"))
    store.put(daemon, space, (page / "page.html").read_text(encoding="utf-8"), files, by="Claude Code")


# --- served --------------------------------------------------------------------------------------------------


def _serve(folder: Path, port: int, origin: str, space: str) -> None:
    from athena.routines.store import TWIN_POLL_ENV

    token = secrets.token_urlsafe(24)
    os.environ |= {
        "ATHENA_TOKEN": token, "ATHENA_ENGINE": "scripted", TWIN_POLL_ENV: "0", server.EXTRA_ORIGINS_ENV: origin,
    }  # fmt: skip
    # the pieces only look like an agent's: nothing starts, and none goes in
    PutsInHost.look = PutsInHost.kick = lambda self: None  # type: ignore[method-assign]
    Runs.start = lambda self: None  # type: ignore[method-assign]
    Runs.tick = lambda self, now=None: None  # type: ignore[method-assign]
    at, taken, given = folder / "front", [0.0], show.ticket

    def ticket(daemon: Daemon, space_id: str, body: Any) -> Any:
        if (at / "page.html").exists() and (stood := (at / "page.html").stat().st_mtime) != taken[0]:
            taken[0] = stood
            _put(daemon, space, at)
        return given(daemon, space_id, body)

    show.ticket = ticket
    print(f"Front: open {origin}/?daemon=http://127.0.0.1:{port}&token={token}", flush=True)
    server.serve(Daemon.open(folder), folder, port)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("data_dir", type=Path, help="a new or an empty folder")
    parser.add_argument("--page", type=Path, default=os.environ.get("ATHENA_FRONT_PAGE") or None)
    parser.add_argument("--serve", type=int, metavar="PORT")
    parser.add_argument("--origin", default="http://localhost:1420", help="the window's origin, for --serve")
    args = parser.parse_args(argv)
    folder: Path = args.data_dir
    if folder.exists() and (not folder.is_dir() or any(folder.iterdir())):
        print("This folder is not empty: the fixture fills only a new one.", file=sys.stderr)
        return 2
    folder.mkdir(parents=True, exist_ok=True)
    daemon = Daemon.open(folder)
    try:
        if args.page:
            name, space = "front", laid(daemon, folder / "of", Path(args.page))
        else:
            name, space = "front", bakery(daemon, folder / "of")
    finally:
        daemon.store.close()
    print(json.dumps({"projects": {name: space}}, ensure_ascii=True), flush=True)
    if args.serve is not None:
        _serve(folder, args.serve, args.origin, space)
    return 0


if __name__ == "__main__":
    sys.exit(main())
