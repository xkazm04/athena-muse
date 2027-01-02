# Dev modes - inspect an element's source, start empty as a first-time person, show the five projects or a made-up life

Built 2026-12-21 ([ADR 0065](../adr/0065-two-dev-modes-inspect-and-empty.md)); the showcase 2026-12-22
([ADR 0098](../adr/0098-the-showcase-is-a-seeded-folder-on-the-scripted-engine.md)). For developers
only: no mode is in a build.

## Use them

```bash
pnpm -C apps/desktop app:inspect        # the app, each element carrying its source
pnpm -C apps/desktop app:empty          # the app on a fresh data folder, as a first-time person
pnpm -C apps/desktop app:empty:inspect  # both
pnpm -C apps/desktop app:empty:browser  # a first-time person in a browser, at the address it prints; an open app can stay open
pnpm -C apps/desktop dev:inspect        # the inspect dev server alone, for a browser
pnpm -C apps/desktop app:showcase       # the five prototype projects, simulated, in the app
pnpm -C apps/desktop app:showcase:browser  # the same in a browser, at the address it prints
pnpm app:sample                         # a made-up life with something on every page, kept between runs (sample-world.md)
pnpm -C apps/desktop app:month          # a made-up month, simulated, to look at Home with
pnpm -C apps/desktop app:month:browser  # the same in a browser, at the address it prints; an open app can stay open
```

The launcher's words combine as
`node scripts/app.mjs [inspect] [empty] [keep-keys] [showcase] [evening|month|years] [browser] [plan]`, run from
`apps/desktop`. `plan` says what would start and starts nothing.

**Not on your own data from a linked working copy.** `pnpm app` and `app:inspect` open your own data folder. In a copy made
with `git worktree add` they refuse and name what to use instead: `app:empty`, `app:showcase`, or a folder in
`ATHENA_DATA_DIR`. `pnpm -C apps/desktop app --own-data` opens it all the same.

**Inspect.** In either window, press `;` then `i` to arm the inspector. Esc leaves it.

| Action | What it does |
|---|---|
| Hover | Outlines what a copy would take and labels it with its reference |
| Right-click | Copies the file that used the element, such as `apps/desktop/src/main/onboarding/FirstRun.tsx:117`. It passes over shared parts in `src/ui`, `src/theme` and `src/lib`. Paste the reference into Claude Code |
| Alt+right-click | Copies the element itself, often inside a shared part |
| Shift+right-click | Copies the same, with the element named: `...FirstRun.tsx:117 <button> "Connect Muse"` |
| Click a row in the panel | Copies that file of the chain |
| Left click | Still works the app while the inspector is armed |

**Empty.** The app starts on a new folder under the system's temp folder, `athena-empty/<run>`. The
terminal prints the folder's path.
- The data folder starts empty and so does the windows' storage, so the first run shows:
  [the first meeting](first-meeting.md).
- The shell's model keys and engine choices (`META_API_KEY`, `ANTHROPIC_API_KEY`, `ATHENA_ENGINE` and
  the rest of that list) are left out, so the first run asks for a key. The terminal names the
  variables it left out, never their values. Add `keep-keys` to keep them.
- Your own data folder and flags are untouched. The run's folder stays after the app closes, and is
  cleared when the next empty run starts.
- With `browser` the same person opens a browser instead of the app: the daemon and the dev server take ports of
  their own (8791 and 1421), so an app that is open can stay open. The engines are this computer's own: what is
  signed there is really sent.
- Her ears are downloaded in every run anew, and her quick voice has no address to come from yet. `ATHENA_LIVE_FROM`
  names a folder that has the files of both; they are checked and copied before the start (`scripts/live_files.py`).

**Showcase.** The prototype's five projects, run on the product's own daemon and components, labelled
simulated throughout.
- The app starts on a new folder under the system's temp folder, `athena-showcase/<run>`, kept apart
  from empty runs. As with an empty run, the shell's model keys are left out and the window's storage
  starts fresh.
- `scripts/showcase_fixture.py` seeds the folder before the window opens, through the daemon's own
  code. It refuses a folder that holds any other project, so a person's own data is never mixed in.
- The engine is the scripted one, and the window opens on the projects, not the first run.
- Every project's name and brief say simulated, and so does every person or party in its records. The
  bar's Simulated chip shows on every screen, and every reply begins "(Simulated)".

| Project | Phase | What it shows |
|---|---|---|
| Relay (simulated) | Use | Will the release ship by the target date: the chance on a gauge; the critical path, a graph of the eight streams' gates and what each waits on, with the chain that sets the date marked; the spread of 2,000 simulated schedules; five changes the leads could make; five CI, beta and runbook signals over 14 days as rows; the agents at work in a sandbox; and two cards waiting to be signed |
| Eldervale (simulated) | Build-up, at its first question | Noor's three frames as the project's own files, shown in a gallery with their captions that stands in the frames tile once the round is signed; Noor's mail and requests |
| Papertrail (simulated) | Delivered | The year's 1,184 scans drafted, month by month, how sure the reader was on 60 checked scans (the accuracy tile), four wrong amounts caught (the queue tile); Develop's outcome from three signed cards and their receipts |
| Forma (simulated) | Use | Five applications mapped to six criteria in an evidence matrix (the evidence map tile), each cell shown in work, only said or not covered, with its quote, never scored or ranked; the applicants waiting; the panel's notes, the questions that close a gap, those past their date, and the invitations waiting to be signed |
| Vinohrady (simulated) | Use | 12 example listings nearby on a map with their asking price per square metre, the estimate's range, the listing's photos with their captions, the papers the listing needs, days listed, two threads and two cards waiting |

Each project built up at seed time stands as its golden path's blueprint, and its report fills the
tiles its records can fill, as close to the prototype as those records allow ([report.md](report.md#figures-in-panels)).
Every other tile waits for its first reading: Relay holds no records for the prototype's lever switches
re-running the forecast, Papertrail none for its route, mask, match, reader or readers compared, Forma
none for its criteria order or onsite schedule, and Vinohrady none for viewings.

In each project, a question about where it stands, what waits on you or what to do next is answered
with one to three parts that the report does not already show. In Relay, "show me what sets the date"
(any question asking her to show or draw) is answered with a graph of the open work that stands in the
critical path's tile while the reply does. Any other question gets the scripted
engine's usual reply. `browser` serves the daemon on loopback port 8793 and the window's dev server on
1423, so an app that is open can stay open, and prints the window's address with the daemon's token.

**A made-up life.** An evening, a month or three years of somebody's life, to look at [Home](home.md) with, where a page has
to be right with one need and with forty projects.
- The app starts on a new folder under the system's temp folder, `athena-lives/<run>`, which `scripts/home_fixture.py` fills
  first (three years take about 4 s). Keys, storage, engine and first run are as in a showcase, and every name says
  simulated. Its routines do not run, or the first of them would change what is on the page. In a browser it has made-up
  plans, computers and friends too, for the bar.
- `browser` takes ports of its own (8792 and 1422), so an app, a showcase or an empty run that is open can stay open.

## Look at a place in one line

`node scripts/look.mjs use-relay --size 1280x800 --theme dark --locale ar` seeds the showcase, opens the place in a
headless browser, waits until its reads and its entrance motion are over, writes the picture under `runs/look/` and
says what the console said and which words do not fit. No waiting time has to be guessed, and nothing has to be running.

- A place is a name (`node scripts/look.mjs nowhere` lists them) or an address, `'#projects/{relay}/memory'`.
- `front --life front` is a project with a page of its own, and the amounts such a project has after some weeks ([its page](project-pages.md)).
- `'#projects/{sign}' --life sign --press .lm-sigcard` opens the window where the person signs on cards as long as agents write them: a report
  of 3,900 letters with a table, remarks of 6,100, work built on 17 pieces, a tool's text (`scripts/sign_fixture.py`).
- A movement is filmed and measured by `node scripts/film.mjs '#home' --life many --do 'go:#athena'`: one sheet with its pictures
  side by side, the pictures a second, the layout work and what was read; `--dist DIR` for the built app.
- `--keep`, run in the background, leaves the app up: the next looks use it, and an edit shows at the next look.
  `--stop` ends it. `--css` tries a rule before it is written.
- It exits 1 when the page threw or logged an error. The showcase has no other devices, so what a page asks of
  `/devices` is refused there and is not reported.
- What the windows' content policy refuses is on that console too: the dev server sends the policy of the built app
  ([ADR 0121](../adr/0121-the-windows-have-a-content-policy-written-once-and-sent-in-development-too.md)). A new outside address, or a
  script made from text, needs a change in `apps/desktop/src-tauri/tauri.conf.json` and in `policy.test.ts`.
- The window comes from the dev server, unbuilt; `scripts/perf/probe.mjs` measures the built one. Both stand on
  `scripts/stage.mjs`, which gives each run free ports and a folder of its own, so several can run beside each other.

A first look took 19 s and one at an app left up 11 s (24 Dec 2026, one computer, other work running).

## The lab's map by itself

`apps/desktop/bench/says.html` shows a lab as its map with her panel beside it, without a daemon, on four invented designs
(`?design=clinic&light=day&lang=ar`). `node scripts/lab_mind_look.mjs OUT` opens it in a real window at every depth and with
one decision read, and counts words that lie on each other or under a bar, words wider than their place was counted, and
letters under 13 px; it exits 1 when there is one. `--shots` takes the pictures, `--pace` counts pictures a second while the
ground moves with everything unfolded.

## See her after years of use

`node scripts/perf/probe.mjs --scale 500 --slow 4` measures her with 500 projects, 3,000 needs, a talk of 5,000 turns and
60,000 calls, on a processor four times slower than this one's.

- `--scale N` fills the seeded showcase before the daemon starts (`scripts/scale_fixture.py`): copies of its projects under
  new ids and invented lines that say simulated, dated over two years. `uv run python scripts/scale_fixture.py FOLDER`
  fills a showcase folder made by hand. It fills no other folder, and none twice.
- `--slow N` slows the page's processor, not the daemon's or the graphics.
- `--only busy` posts 20 facts at a page that is open and says what each cost it; `--only hands` types and scrolls.
- A page that does not answer in 90 s ends the run instead of holding it up.

## Run only the tests a change can reach

`node scripts/gates.mjs --changed` runs the gates and the tests that what you changed since the last full run can
affect, and says what it left out. The full run stays the rule before a merge. The next `--changed` goes by the last run,
full or not: each one moves the record on by what it ran.

- **How it knows.** Each full run records, for every Python test file, the functions of `src/athena` it started and the
  files of the repository it opened, listed or started (`scripts/reach.py`, kept in `runs/gates/reach.json`). A file that
  takes 5 seconds or more is recorded test by test, and only its tests that are reached run. A change is
  a function whose syntax tree differs from that record, so a comment is none, or a changed constant, type or import,
  followed to whatever names it. `--changed --plan` prints each test file it would run and why.
- **A new worktree** goes by the record of the others: a full run leaves it in the repository's shared git folder.
- **What runs everything.** A changed `conftest.py`, `hermetic.py`, `quick.py`, `pyproject.toml` or `uv.lock`, or a module's bare
  statement. A test that starts a Python of its own on our code runs at any change of it, since that one is not seen into.
- **The desktop.** `vitest related` follows the imports; the tests that read files run at any desktop change,
  and at a change of what they name of `src/athena`, `src-tauri`, `docs` or `tests`.
- **What was green a moment ago is not run again.** It goes by the last run, not by what is committed: after a run in which
  only a Python test failed, the desktop's gates are left out, and it says that nothing of theirs changed since.
- **Why not imports for Python.** The shared `client` fixture imports the whole daemon: by imports a typical changed
  file would pick 96% of the test seconds.

Measured 25 Dec 2026 on 301 test files. One changed function picks a median 5% of the test seconds, one of the last 50
commits that changed code and tests 21%, and a quarter of those commits almost all. Of the 89 test files those commits
changed, the code change alone picks 88; the last had an unused import removed. With 150 functions broken at once, all
1,721 tests that were not picked passed. Again on 27 Dec 2026, test by test: 120 functions broken, 60 at a time, and of the
3,037 tests not picked none failed.

Measured 27 Dec 2026 (20 cores, Windows), the whole command: nothing changed 1 s, one line of the desktop 25 s, one test kit
20 s, one function of `runs/git.py`, which the slowest tests use, 111 s.

## What makes the tests quick

A full run took 605 s in a new worktree on 27 Dec 2026, and 241 to 278 s after this, for the same tests and 19 new ones, with nothing else
running. With other work on the computer it took 336 s.

- **Nothing waits for what no test looks at** (`tests/quick.py`). SQLite does not wait for the disk, a page has settled at
  once, a stopped server ends within 10 ms, git does no maintenance and reads no settings of the person's, and a program a
  test starts shares the console. Windows starts 50 to 110 programs a second whatever the number of cores, so each start
  that is saved counts for every shard.
- **A long file is dealt over several shards**, test by test, by what each took last time (`scripts/shard.py`). A test
  without a time still runs, once. The end of the run says how much longer the longest shard took than the mean. More than
  8 shards gained nothing (12: 242 s).
- **Tried and left out:** the tests' temporary files in `runs/` instead of the system's folder, where the
  virus scanner did not look. The Python tests took 226 and 251 s there, 223 and 236 s in the system's folder (27 Dec 2026, in turn), and
  three tests failed there each time.
- **The desktop:** vitest runs in threads (27 s to 21-23 s alone); the typecheck (11 s to 1 s) and lint (9 s to 2 s) keep
  what did not change.

## Where shared test code lives

- **A kit** (`tests/<part>_kit.py`) holds what several test files of one part share: its worlds, engines, fixtures. A file
  imports what it uses, and names an imported fixture in `__all__`. `tests/conftest.py` has only what any test may ask
  for: `daemon` in memory, `disk` on a folder, `client`.
- **A test file imports no other test file**, and `conftest.py` imports no kit (`tests/test_kits.py`). Otherwise a change to
  one test would run every file that borrows from it, or a change to a kit would miss one.
- **Every order of events** (`tests/orders_kit.py`): `explore` walks a world, breadth first, from every state through
  every event that can happen there, and looks at the world's rules after each. Its verdict says how far it went: `whole`
  when nothing was left, `cut` at the depth it was given, and a cut walk is no proof. `planted` asks of each rule that a
  bug put in on purpose breaks it. The first world is the runs' service (`tests/runs_orders_kit.py`, walked by
  `tests/test_runs_orders.py`); `ATHENA_ORDERS_DEPTH=1` makes each of its orders one event longer, which takes minutes.
- **Git in memory** (`tests/git_stand_kit.py`): `StandGit` answers in the place of the runs' `Git`, so that a walk starts
  no program. It refuses by name what it was not taught. `tests/test_git_stand.py` plays seeded scripts on it and on real
  git and compares the answers; `ATHENA_GIT_STAND_SEEDS=100-200` plays others. What a walk finds is a bug of the
  stand-in until the same order breaks on real git.
- **The desktop's** shared test code is in `testing/` folders, `apps/desktop/src/testing/` for every part: `openShell`
  opens the window at an address, `tidy` clears up after each test, `quietDaemon` stands in for the daemon, `aProject` and
  `engine` are what tests start from, and `hands` what a person does. Each `vi.mock` stays in its test file, since Vitest
  reads it there. No `__mocks__` folder: no import leads to one, so `--changed` would miss a change in it.

## How it works

- **The inspect pass.** `apps/desktop/scripts/inspect/source-loc.mjs` is a Babel pass, run as a Vite
  plugin on the dev server only.
  - It stamps each host element of `apps/desktop/src` with
    `data-loc="<path from the repo root>:LINE:COL"`. Components are left alone.
  - `apps/desktop/vite.inspect.config.mjs` extends `vite.config.ts` and puts the pass first, ahead of
    the React plugin's Fast Refresh pass, which reprints the module. It also sets
    `VITE_ATHENA_INSPECT`.
  - `src-tauri/tauri.inspect.conf.json` makes `tauri dev` serve through that config.
- **The overlay.** `apps/desktop/src/lib/dev/locate.ts` holds the pure reading of the stamped chain.
  `Inspector.tsx` is the overlay. `devModes.ts` mounts the overlay, called by each window's entry,
  only in inspect mode.
- **The empty run.**
  - `apps/desktop/scripts/app.mjs` is the launcher. Its `plan` is pure.
  - The Tauri shell reads `ATHENA_DATA_DIR` in place of the app's data folder
    (`src-tauri/src/daemon.rs`, `data_dir`).
  - `apps/desktop/src/lib/local.ts` suffixes window storage keys with the run's id (`@empty:<run>`) and
    drops what earlier empty runs kept.
- **The showcase.**
  - `scripts/showcase_fixture.py <folder>` seeds the five projects through the daemon's own code. Each
    project is built from its golden path's sentence, and its records are put through the record
    store. Its cards are filed on the gate, and Papertrail's three are signed through the executor, so
    each has its receipt. The seed's figures are the prototype's: Relay's forecast is the prototype's
    seeded simulation, ported, and its 2,000 schedules are stat records. A second run changes nothing.
    `--serve PORT` then serves the folder on loopback, for `browser`.
  - `src/athena/engine/showcase.py` holds the plays: each project's arranged report, its parts naming
    the tiles they fill, and its three replies (Relay's a fourth, `show`). The scripted engine answers
    from them only in a project whose brief carries the showcase mark. The seed gives Relay's gates the
    gates they wait on (`after`), its levers as requests and its agents as promises from a sandbox;
    Forma's evidence as findings; Vinohrady's listings their street and place; and every picture its
    caption.
  - `devModes.ts` (`showcase`) reads `VITE_ATHENA_SHOWCASE`, and `App.tsx` skips the first run with it.

## Verified

- **Desktop tests:**
  - `apps/desktop/src/lib/dev/sourceLoc.test.ts`: host elements stamped with their repo path, line and
    column; components and an element already stamped left alone; TypeScript kept; only the app's own
    source; the pass ahead of the React plugin.
  - `locate.test.ts`: the chain, the file that used a shared part, the copied reference.
  - `Inspector.test.tsx`: `;` then `i` arms and Esc leaves; nothing while typing; the chord's `i` kept
    from the app's keys; right-click, Alt, Shift and the panel's rows; a right-click untouched when
    disarmed.
  - `app.test.ts`: the launcher's plans and refusals, the showcase's and browser's included.
  - `App.test.tsx`: a showcase window opens on the shell, labelled simulated, without the first run.
  - `apps/desktop/src/lib/local.test.ts`: per-run keys and the pruning.
- **Daemon tests:** `tests/test_showcase.py` seeds a folder once and checks the five projects' phases
  and labels; that each report is its play with every part filled and nothing dropped; that each of
  the three prompts in each project answers with parts that pass the door, add to the report, and say
  simulated once; Papertrail's outcome and receipts; that the forecast equals the prototype's (25.7%,
  median 18 working days); that a second run changes nothing; and that a person's folder is refused.
  Since the figures in panels it also checks that each built-up project fills exactly its play's tiles
  from its own records (Relay's chain through the sync engine, Forma's 5 × 6 matrix, Vinohrady's 12
  places), that "Show me what sets the date" fills Relay's critical-path tile, and that Eldervale's
  frames stand in their tile with their captions once its round is signed.
- **The gates:** `tests/test_gates_script.py` deals, splits and narrows; `tests/test_reach_script.py` records and picks, by file
  and by test; `tests/test_kits.py` keeps the test files apart.
- **Shell:** `cargo test daemon::tests` checks that `ATHENA_DATA_DIR` replaces the data folder, and
  that an empty or missing value keeps the app's own.
- **Driven in headless Edge** at 1280 x 860, over the inspect dev server and a daemon on a fresh
  folder:
  - The first run's welcome showed with empty window storage, and 66 elements carried their source.
  - `;` then `i` armed the inspector, and Esc left it.
  - A right-click on "Connect Muse" put `apps/desktop/src/main/onboarding/FirstRun.tsx:117` on the
    clipboard, read back. Line 117 is that button's `<button`.
  - Every stamp the dev server put on the app's components was checked against its source: 3,180
    stamps in 95 component files, each `LINE:COL` the `<` of its element, with 0 mismatched.
- **The showcase, walked in headless Chromium** at 1280 x 720, 1366 x 768, 1440 x 900 and 1920 x 1080,
  each size on a freshly seeded folder served by `--serve`:
  - Relay, Forma, Vinohrady and Eldervale opened in Use, every panel at L1 and one record of each at
    L2 (23 panels a size). One turn in each drew its reply parts: Relay's in the Floating placement,
    Forma's in Header, Vinohrady's in Corner.
  - Eldervale's build-up went from its first question through the pick, the lens and the size
    questions, which showed Noor's frames as pictures then (they are asked in words now, ADR 0222), to the signature, and opened in
    Use. Papertrail opened on Develop with its outcome: 1,184 scans drafted, 3 signed.
  - Every size: 0 console errors, 0 requests beyond loopback, no text under 12 px, no panels
    overlapping at L0, and the Simulated chip on every screen.
- **Build:** a production build holds no overlay chunk, no `data-loc` and no inspect flag.
- **The figures in panels, in a browser** (22 Dec 2026, Playwright, a freshly seeded folder served by
  `--serve` and the window on Vite with `VITE_ATHENA_SHOWCASE=1`). At 1280 × 720, 1366 × 768,
  1440 × 900 and 1920 × 1080, 26 scenes a size (104 in all): each project's Use at L0; L1 of every panel a
  figure fills (Relay's critical path, forecast, levers, signals, agents and chance; Eldervale's frames,
  once its round was signed; Papertrail's accuracy and queue; Forma's evidence map and who is waiting;
  Vinohrady's map, estimate, photos and listing); one record at L2 in each; and "Show me what sets the
  date" in Relay. Then the same 26 at 1366 under Arabic, and again with reduced motion.
  - Every scene: 0 console errors from the app, 0 requests beyond loopback, no text under 12 px, no
    text overlapping or covered, and the page never scrolls.
  - What the check still lists is by design: a line half shown at a scrolling column's edge (29 in the
    104), the pin's "Hold to take it off" hint above its button (28), and a panel title cut with an
    ellipsis and its full words as its tooltip (20, in four panels: Papertrail's two scan panels, Forma's
    questions, Relay's reply graph; the sign card's empty line at 1280). The stage head's accented key
    word overhangs its line box by 4 px in every scene and is drawn whole.

## Open

- `app:showcase` has been checked through its parts and in a browser (`browser`); the whole Tauri app
  in showcase mode has not been driven by a test.
- `app:empty` has been checked through its parts: the launcher's plan, the shell's override, the
  windows' storage, and a daemon on a fresh folder in a browser. The whole Tauri app in empty mode has
  not been driven by a test.
