# Lumen's places - home, every project, a project's page, memory, her book and the chores

Built 2026-12-22 (the port's wave 2, the places track). Decision: ADR 0099, which also maps every old
view and hash. The shell around them: [Lumen](lumen.md). Design language: the Lumen prototype
(`docs/concepts/next-gen-ui/`), whose panels, layers, prompts and keys the places reuse; the prototype
has no page of its own for these, so their content is new.

## What it does

Every page the older frame drew now has a home in Lumen. Each place is a stage of panels on the same
grid, with the same head, layers (L1 a panel and its column, L2 one record), prompts, `/` and Escape.
Every panel says when it reads, when there is nothing, and a refusal in the daemon's words with Try
again. A place's blueprint chip says nothing on it was composed for the person.

- **Home as panels** (`#home`, "Panels"): one of the four kinds of [Home](home.md). The head says what waits on the
  person's signature. First the talk with her that belongs to no project (below), and beside it the six newest
  projects with Start a project, Think lab and All projects, and what waits, opening the signing sheet. Under them
  the needs not kept; her book with
  what it cost (est.); core memory's counts; the chores; and the twins, devices and Settings, each
  a place of its own.
- **The talk on Home** ([the conversation outside any project](partner.md), ADR 0119). What is typed or
  said on Home goes into it; a need is not started by typing any more.
  - The thread shows the newest at the bottom and keeps to it unless the person reads back; "Show earlier"
    brings twenty more, up to the 200 messages the daemon answers with. Her reply is written in place and
    keeps its place once it is kept. What she did is one line that opens; a card is the door to the signing
    sheet; a reply that stopped says why, with Ask again, and the way to Settings when the engine is why.
  - A chip says what an exchange was about: just talking, all projects, one project with its colour,
    something new, or "Between us" when she was not sure. It stands at the head for the last exchange and at
    each one where it changed; elsewhere it comes with the pointer or the focus. Pressed, it offers the four
    and the projects open to this talk. A refusal is said beside it and the old one stands. While a reply is
    written the chip cannot be changed.
  - What she offers to begin is one button under her reply: a page starts a need from her sentence, a
    project opens its build-up with the sentence already in it. It is pressed once; a refusal is said there.
  - Coming to Home asks for the day's opening once a visit. It is a short list, each line the way to its
    project. A line she says first during the day, or how a handed task ended, is one line with its
    project's link; with the window not in focus a nudge is a system notification too.
- **Build-ups not finished.** Every project's page lists the build-ups that stopped before their
  signature and have no project, to resume or discard; Home shows the newest one, to go on with
  ([buildup](buildup.md#decisions)).
- **Every project** (`#projects`). One panel per project, newest first: its brief, what she keeps,
  when it changed, what waits, Open (its phase) and Its page; L1 lists its fields. Start a project goes
  to the build-up (`#start`); a name alone makes an empty project and opens its page. Core memory has
  its own panel. The bar's "N more" ends with All projects, and a rail with no projects offers Start a
  project.
- **A project's own page** (`#projects/<id>`, the stepper's fourth item, Its page):
  - its name and brief, saved on leaving the field; Work here makes it the active project;
  - what Athena does on her own: each routine's last run and spend (est.), pause, resume, run now, an
    address she needs asked in place, and its last runs one layer down;
  - its memory's counts, whether core's facts reach it, and whether she may read it when they talk outside
    it (two switches); the second says why it is closed: the person closed it, or the project runs on a model
    on this computer and that talk does not;
  - its sites, signing in and checking again;
  - its apps by kind, a paired computer's copy attached or detached, and adding one kind first;
  - the outside agents that may use it: connected with a name, a length and optional limits for calls
    without asking, the config shown once, notes, and revoking;
  - the engine it runs on: what Settings has, or one of its own with its own model;
  - erasing it on a hold, in the daemon's words for what goes; a project she is working in says so.
- **Memory** (`#projects/core`, `#projects/<id|core>/memory`). Facts (with "Tell Athena something to
  keep"), exchanges, what was forgotten in the last day (restore), and core's conflicts with paired
  computers or a project's core-recall switch. What was kept from the talk outside any project says who else
  finds it: "Between you two" (nobody) or "About" one project. A memory's record shows where it came from and when;
  its words are edited in place, it is forgotten on a hold, a project's fact is made core, and a core
  fact is moved back into a project. A select switches to core's or any project's memory.
- **Her book** (`#athena`, `#athena/<page>`). The conversation in the active project (or core), its
  pages newest first, each opened whole: what the person asked, what she did step by step, her answer,
  how long it took and its cost (est.). What waits, what was decided, what it cost month by month (the
  daemon's ledger), and a select for whose conversation. Asking here asks in that project.
- **The chores** (`#chores`, `#chores/<id>`). The library by area (the taxonomy's names), proven
  first; a chore's record with its promise, where it stands, its bench figures on invented cases, its
  proofs and its brief; where they stand; a chore of the person's own (the build-up); and what Athena
  does on her own in every project, with any project that could not be read named.
- **Old addresses.** Every hash of the older views lands on its home; `#stage...` is rewritten to
  `#start`. The setup's "Start your first project" opens the build-up.

## How it works

- `apps/desktop/src/lumen/places/`: `register.ts` registers the six stages; `Home.tsx`,
  `Projects.tsx`, `project/` (the page and its panels), `Memory.tsx`, `Book.tsx`, `Chores.tsx`;
  `load.ts` (`useRead`: one daemon read with its states, the last answer kept while a refresh reads);
  `parts.tsx`; the word modules (`choreWords.ts`, `project/routineWords.ts`, `appWords.ts`,
  `agentWords.ts`); `places.css`.
- `lumen/shell/LumenShell.tsx`: `placeOf` picks the stage for a route and `isLumenRoute` names every
  route the shell draws; the stepper's Its page. `main/route.ts`: `isRedirected`; `main/App.tsx` sends
  every Lumen route to the shell and rewrites a stage address in place.
- A long list shows what fits its panel and counts the rest ("and 3 more", `Fit` in `parts.tsx`); the
  rest is one layer up.
- Live: `turn_done` re-reads her book and memory, `memory_changed` memory and the counts, `app` a
  project's apps (store counters `turnDone`, `memoryRev`, `appsChanged`); agents re-read every 15 s
  and when the project's cards change.
- Every word is in `lumen/locale/en.places.ts`, and in Arabic in `ar.places.ts` ([Arabic](arabic.md)). No contract changed: only routes the daemon already
  served.
- Simulated where it is: the walk's data is the business fixture's simulated music channel and
  projects named "(simulated)" on the scripted engine.

## Verified

- `lumen/places/places.test.tsx` (31 tests): every old hash lands on its home with its title;
  `#chores/<id>` opens the chore and closing it returns to the library; home's projects newest first,
  its waiting title and Start a project; every project's refusal and retry, an empty project made by
  name and its refusal; the bar's All projects and the empty rail's Start a project; a missing project;
  the name kept when emptied and saved on blur; erasing a busy project refused in plain words; a routine run now, and a
  failed run with its refusal; a fact
  kept, opened and made core; memory's refusal and retry; the book's pages newest first and one opened
  whole; an empty book and costs; the library narrowed to an area and its retry; the taxonomy's names,
  an agent's tool names and request body, and an app's request body.
- What the retired frame's tests guarded, now held against the places (2026-12-22, the retire track):
  `memory.test.tsx` (16), `book.test.tsx` (13: `#athena/costs` reached from outside the book, on a reload, a
  link or from another place, opens what it cost at L1), `chores.test.tsx` (16) and `home.test.tsx` (16) beside
  the places, and `project/page.test.tsx` (16), `project/apps.test.tsx` (19: the first app on a project with none keeps the line that says what was found), `project/agents.test.tsx`
  (17) and `project/routines.test.tsx` (11) beside a project's page, each over a mocked daemon.
- `main/App.test.tsx`: live events (projects reloaded, an erased project's page left for all projects,
  the active project, a filed card, the engine), `turn_done` re-reading the book's costs, the stored
  look painted at boot, the open project's report read again on its own report, records or cards
  events and on a change of its kinds (never another project's), arranged again with a refusal that
  keeps it, a verdict and the pinned list, the round trips of the old hashes and the twins' nested pages,
  and `#stage` rewritten to `#start`. `lumen/shell/shell.test.tsx`: the Pages
  menu and the stepper's Its page. `lumen/setup/setup.test.tsx`: the ready step opens the build-up.
- Driven in Chromium on a scripted daemon seeded with the business fixture (the simulated music channel,
  its routines and site) and six more simulated projects, at 1280 × 720, 1366 × 768, 1440 × 900 and
  1920 × 1080: every place, a panel at L1 and a record at L2, loading, an error and its retry, the old
  hashes, and the keyboard path. The last walk (22 December 2026, on the
  Playwright walk's own counters): 87 pages recorded and 3,807 requests, none beyond the loopback; no
  text under 12 px, nothing clipped, no page scrolling sideways; one panel body scrolls (a project's
  apps with the add form open at 1280 × 720, by 103 px). The console's 57 errors were the walk's own:
  32 answers of 500 it forced on core memory to show the error and its retry, one refused app address
  (400), and 24 reads of conflicts with paired computers on a daemon run without its peer layer (404),
  which the memory reads as none.
- The polish walk (22 December 2026, Chromium at 1280 × 720 and 1366 × 768, on the showcase daemon):
  an agent's name of 60 characters with nowhere to break, and its client's name as long, wrap inside their
  column (before: 62 px past it at 1280 and 19 px at 1366; after: none past it); names with spaces or
  hyphens wrapped before and still do.
