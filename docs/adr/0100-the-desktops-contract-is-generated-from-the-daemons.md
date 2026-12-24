# 0100 - The desktop's contract is generated from the daemon's

Status: accepted
Date: 2026-12-24

## Context

ADR 0002 wrote the wire contract twice by hand, `src/athena/contracts.py` and
`apps/desktop/src/lib/contract.ts`, and held the two equal by a test. Of the 580 commits from
2026-12-01 to 6091f81 (merges left out, `git log --no-merges`), 116 touched the contract and all 116
edited both files, each about 6,000 lines. The test compared the names someone had listed in it, not
every name, and nothing compared a field's type or a comment.

Read against each other declaration by declaration, the two files agreed on every shape but for a few
places where TypeScript says more, or other, than the Python annotation. Those are meant, and they are
listed under Decision.

## Decision

1. **Python is the source.** `scripts/contract_ts.py` writes `contract.ts` whole, with a header that
   says so. It reads the Python source as text and never runs it, so it needs no dependency, and the
   comments come along: a docstring, a `#:` comment and a comment at the end of a line become
   `/** */`, a plain `#` comment stays `//`. What was said only in TypeScript moved to Python first.
2. **The same input gives the same bytes**: LF line ends, no time, no path of a computer. `--check`
   writes nothing and exits 1, naming the command, when the committed file differs.
   `tests/test_contract_parity.py` runs it, so the ordinary gates do.
3. **What only TypeScript can say is in the script's tables, and nowhere else.** Each entry kept the
   meaning the desktop already had:
   - `CoverageValue` is 0, 0.5, 1 or "skipped" (Python: any number, or "skipped");
   - `Coverage` and `PlaceCoverage` are records over their literal, `Draft.views` a partial one;
   - the two tables `CHARACTER_PRESETS` and `VARIANTS` are read-only, `VARIANTS` partial;
   - `turn_id` and `seq` of a turn's stream, and a `blocks` line's `region` and `region_rev`, are
     optional, so a recorded stream without them reads; `start` and `done` still require `turn_id`;
   - a `tool` line has `class`, a Python keyword its class cannot declare;
   - four defaults only the daemon reads are left out.

   An entry that matches nothing fails the run.
4. **A stream is a union in Python too.** `TurnEvent`, `AuthorEvent`, `PreviewEvent`, `RehearsalEvent`,
   `JobEvent`, `TwinSetupEvent` and `TwinRehearsalEvent` stood only in TypeScript; they are named in
   Python now. A line of a stream is written inside its union and not given out alone, as before.
5. **It refuses rather than guesses.** A form it has no rule for, a name the desktop would not have, a
   line no union names, or a comment it would drop ends the run with the reason.
6. **The test still compares the two sides**, now over every name instead of a list: what Python has at
   run time (keys, optional marks, enum values in order, numbers) against the committed file. The
   script reads the source as text, so this catches a mistake in its reading.

## Consequences

- A change to the contract is one edit and one command. A conflict in `contract.ts` is settled by
  running the command again.
- Nothing hand-written is left in `contract.ts`. A helper or a type only the window uses goes in a
  module of its own.
- The file is longer than the hand-written one, since Python's fuller comments come along.
- `contracts.py` became the package `src/athena/contracts/` right after, one file per part of Athena,
  named for the groups of `context-map.json` and split where a group would pass about 1,000 lines. The
  largest, `records.py`, has 934 lines (`wc -l`, 2026-12-24). No file imports in a circle, so a shape two
  parts name stands in the lower one, or in `base.py`. `athena.contracts` gives out every name as before
  with `import *`, which mypy follows; the script refuses a name two files declare.
- The order of declarations follows Python's: a file comes after the files it imports, and the people
  protocol's names (`athena.people.wire`) at the end of `reach.py`'s.
