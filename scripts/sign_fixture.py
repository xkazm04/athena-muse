# ruff: noqa: E501 (its words stand in lines as an agent writes them)
"""Fills a NEW, empty data folder with what waits for a signature at the lengths agents really write, to look at the
window where the person signs (ADR 0237): a report of some four thousand letters with a table, a list and code; a
reader's remarks of six thousand; work built on seventeen pieces; and an app's tool given a long text.

    uv run python scripts/sign_fixture.py <data_dir> --serve 8790 --origin http://localhost:1435

`node scripts/look.mjs '#projects/{sign}' --life sign --press .lm-sigcard` opens the first of them, and each
`--press '.lm-sgn-others button:last-of-type'` after it the next. Everything in it is invented, its name
says simulated, and nothing runs by itself here."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import front_fixture as front

from athena.app import Daemon
from athena.codes import said
from athena.openwork import store as roadmaps
from athena.runs.store import RunTable

NAME = f"Sourdough trials {front.MARK}"
GOAL = "A loaf that did not rise is told apart from one that was baked too early, by its height and by its crumb together"

REPORT = """\
A trial now says **why** its loaf failed: it did not rise, or it was baked too early. Both are read from the height and
the crumb together, and a trial where the two disagree says so and is not counted.

## What changed

- `trials/crumb.py` measures the crumb inside the crust. The edge was fixed at 40 pixels, and the second camera's
  pictures have a crust of 55 to 70, so nine of 31 trials were scored too open.
- `trials/why.py` is new. It takes a trial and answers `rose`, `flat`, `early` or `unsure`, with the two figures it
  was told by.
- `trials/table.py` has a column **why**. Rows from before October have no picture and say `unsure`.

## How the 31 trials read now

| Trial | Flour | Height (mm) | Open crumb (%) | Before | Now | Why |
| --- | --- | ---: | ---: | --- | --- | --- |
| 4 | rye | 48 | 11 | rose | flat | the starter was 9 hours old, and the room was at 17 degrees |
| 7 | spelt | 71 | 9 | rose | early | the crumb is closed in the middle third |
| 12 | wheat | 83 | 31 | rose | rose | |
| 15 | rye | 52 | 29 | flat | unsure | the height says flat, the crumb does not |
| 21 | mixed | 66 | 8 | rose | early | the oven's clock began before the door was closed |
| 28 | rye | 77 | 27 | rose | rose | |

The other 25 read as they did before.

## How it decides

1. Under 55 mm a loaf is `flat`, whatever its crumb.
2. From 55 mm on, a crumb under 12 percent open is `early`.
3. When the two are less than three points from their line, it is `unsure`.

```python
def why(trial: Trial) -> Why:
    if trial.height_mm < FLAT_MM:
        return "unsure" if trial.open_pct > EARLY_PCT + NEAR else "flat"
    if trial.open_pct < EARLY_PCT:
        return "unsure" if EARLY_PCT - trial.open_pct < NEAR else "early"
    return "rose"  # a loaf that rose and is open enough: this is the only one a recipe is ever taken from, whatever else stands in its row
```

## What I checked

- `npm test`: 148 passed, 11 of them new. Each new one fails without the change.
- `npm run measure -- trials/pictures` on all 31 pictures, twice: the two readings differ by 0.4 points at most.
- I opened the table at 390 and at 1440 pixels. The new column wraps under the flour on the narrow one.

## What is left

- [ ] The pictures of trial 15 are out of focus. Somebody has to bake it again, or take it out.
- [ ] `FLAT_MM` was chosen on rye. Spelt has only six trials, which is too few to choose it for.
- The report of the camera's maker says how the edge can be found: [their note](https://example.invalid/notes/edge).
  I did not use it, because it needs a package this project does not have.

> Trial 7 was the recipe the October list was built on. It reads `early` now, so the list should be looked at.

Nothing else was touched. The old figures stay in `trials/before.csv`, so that the two can be read beside each other
for as long as somebody wants to. I did not change how a trial is written down, how the pictures are named, or
which trials count: those are decisions of whoever bakes. One thing I noticed beside the goal and left alone: the
scale writes grams with a comma on the older display, and `trials/scale.py` reads `1,204` as one gram. It is not used
by anything that is counted today, but the next goal that weighs the starter will meet it.

### For whoever goes on from here

- The three numbers that decide stand together at the top of `trials/why.py`: `FLAT_MM`, `EARLY_PCT` and `NEAR`.
- A new camera needs one line in `trials/cameras.json`: its name, and how wide a crust its pictures have. Without
  that line its trials say `unsure`, and the run ends with the name that is missing.
- `npm run measure` writes nothing. `npm run measure -- --keep` writes the readings into the table, and asks first when a
  row that stands there reads differently.

The pictures were not changed, moved or made smaller, and nothing was sent anywhere."""

POINT = """\
**{n}. {title}**

`trials/{file}.py` {what} A picture of the first camera passes either way, because its crust is 38 to 41 pixels, so
the test beside it cannot see this. Nine of the 31 trials were taken with the second one.

- To see it: `npm run measure -- trials/pictures/{file}.png`, which prints **{figure} %** and should print about 9 %.
- It matters because the October list takes its recipe from the best trial, and the best one is scored wrong.
"""
POINTS = (
    ("The crust is counted as crumb", "crumb", "cuts the slice at a fixed edge of 40 pixels.", 31),
    ("A trial without a picture is called flat", "why", "answers `flat` where there is nothing to read.", 0),
    (
        "The two readings are not compared",
        "table",
        "keeps the second and drops the first without a word.",
        22,
    ),
    ("Midnight is read as noon", "oven", "takes `12:00` for the start when the bake went over midnight.", 17),
    ("The mixed flours have no line of their own", "flour", "scores them as wheat.", 26),
    ("An old row loses its note", "before", "writes seven columns and the old rows have eight.", 14),
    ("The edge is read from the picture's name", "camera", "knows two names, and there are three.", 28),
    ("A figure of zero is left out", "draw", "asks whether there is a figure, and zero is none.", 0),
    ("The table is sorted as text", "order", "puts trial 10 before trial 2.", 12),
    ("The starter's age is rounded up", "starter", "calls 8.2 hours nine.", 9),
    (
        "A picture on its side is measured on its side",
        "turn",
        "does not read which way up the camera was held.",
        24,
    ),
    (
        "The unit is not in the head of the column",
        "head",
        "writes `height`, and the older rows are in inches.",
        19,
    ),
)
REMARKS = "The change is sound in its idea, but these have to be settled first.\n\n" + "\n".join(
    POINT.format(n=i, title=title, file=file, what=what, figure=figure)
    for i, (title, file, what, figure) in enumerate(POINTS, 1)
)

ISSUE = """\
## The crumb is scored too open on pictures of the second camera

`trials/crumb.py` cuts the slice at a fixed edge of 40 pixels.

| Camera | Crust (px) | Scored | Should be |
| --- | ---: | ---: | ---: |
| first | 38 to 41 | 9 % | 9 % |
| second | 55 to 70 | 31 % | 9 % |

**To see it**

1. Take any picture of the second camera.
2. Run `npm run measure -- trials/pictures/07.png`.

```
open crumb: 31.2 %
```
"""


def _under() -> list[dict[str, str]]:
    """Seventeen pieces, each title as long as one may be."""
    end = "and a test shows it on the trials of this winter, the eleven without a picture among them as well, so that it holds"
    return [
        {
            "run": f"agrun_{n:012x}",
            "goal": f"{front.PIECES[n % len(front.PIECES)]}, part {n + 1}, {end}"[: roadmaps.TITLE_MAX],
        }
        for n in range(17)
    ]


def fill(daemon: Daemon, folder: Path) -> str:
    root = folder / "sourdough"
    readme = {"README.md": "# Sourdough trials\n"}
    base, head = front.repository(root, readme, {"trials/why.py": "FLAT_MM = 55\n"})
    space, (priority, *_) = front.project(daemon, root, NAME, ["Know why a loaf fails"])
    brief = {
        "command": "npm run brief",
        "further_arguments": True,
        "when": "before you change a file, with its path",
    }
    size = {"command": "node tools/size.mjs", "further_arguments": False}
    roadmaps.change(daemon, space, {"may_run": [brief, size]})
    table, goals = RunTable(daemon.store), []
    checks = [
        {"command": c, "ok": True, "tests": tests}
        for c, tests in (
            ("npm run lint", False),
            ("npm test", True),
            ("npm run measure -- trials/pictures --twice", True),
        )
    ]
    pieces: tuple[tuple[str, dict[str, Any], dict[str, Any]], ...] = (
        (GOAL, {"summary": REPORT, "checks": checks}, {}),
        (
            "The picture of the crumb is measured the same way twice, and a trial whose two readings differ is baked again",
            {"summary": REPORT, "checks": checks[1:2], "reading": "open", "objections": [REMARKS]},
            {},
        ),
        (
            front.PIECES[3],
            {
                "summary": "I gave the flour of the second mill a column of its own.\n\n- `trials/table.py`\n- its test",
                "checks": checks[1:2],
            },
            {"builds_on": _under()},
        ),
    )
    for n, (title, body, more) in enumerate(pieces):
        title = title[: roadmaps.TITLE_MAX]
        goal = {
            "id": f"goal_{n:02}",
            "priority": priority,
            "title": title,
            "status": "review",
            "done_when": "A test shows it.",
        }
        goals.append(goal)
        why = (
            said("runs.waits_objections")
            if "objections" in body
            else said("runs.waits_tests_gone", files=["tests/test_crumb.py"])
        )
        row = {
            "id": f"agrun_s{n:011x}",
            "goal": goal["id"],
            "title": title,
            "status": "review",
            "started": front._ago(9 - n),
            "ended": front._ago(8.2 - n),
            "waits": why.text,
            "waits_code": why.code,
        }
        run = front.run_row(space, root, base, head, row | {k: v for k, v in body.items() if k != "checks"})
        run.body["checks"] = body["checks"]
        table.insert(run)
        asks = {
            "run": run.id,
            "where": "main",
            "goal": title,
            "branch": run.body["branch"],
            "agent": "claude_code",
            "sandboxed": False,
            **run.body["changed"],
            "paths": ["trials/crumb.py", "trials/table.py", "trials/why.py"],
            "reading": "clean",
            **body,
            **more,
        }
        run.body["card"] = daemon.gate.file(space, "run_merge", asks, said("runs.merge_card", goal=title))[
            "id"
        ]
        table.save(run)
    body_ = roadmaps._row(daemon, space)
    assert body_ is not None
    roadmaps._put(daemon, space, body_[0], {**body_[1], "goals": goals, "simulated": True})
    daemon.gate.file(
        space,
        "app_act",
        {
            "app_id": "app_none",
            "tool": "issue_write",
            "arguments": {
                "repo": "bakery/sourdough",
                "title": "The crumb is scored too open on pictures of the second camera",
                "body": ISSUE,
            },
        },
        "Write an issue in Tracker",
    )
    daemon.gate.file(
        space,
        "hand_over",
        {"space_id": space, "name": NAME, "task": REPORT.split("## How it decides")[0]},
        "Hand a task to Sourdough trials",
    )
    return space


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("data_dir", type=Path, help="a new or an empty folder")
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
        space = fill(daemon, folder / "of")
    finally:
        daemon.store.close()
    print(json.dumps({"projects": {"sign": space}}, ensure_ascii=True), flush=True)
    if args.serve is not None:
        front._serve(folder, args.serve, args.origin, space)
    return 0


if __name__ == "__main__":
    sys.exit(main())
