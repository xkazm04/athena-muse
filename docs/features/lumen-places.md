# Lumen's places - Home, projects, Athena, monitoring and devices

Built 2026-12-22 (the port's wave 2, the places track). Decision: ADR 0099, which also maps every old
view and hash. The shell around them: [Lumen](lumen.md). Design language: the Lumen prototype
(`docs/concepts/next-gen-ui/`), whose panels, layers, prompts and keys the places reuse; the prototype
has no page of its own for these, so their content is new.

## What it does

Every page the older frame drew now has a home in Lumen. Each place is a stage of panels on the same
grid, with the same head, layers (L1 a panel and its column, L2 one record), prompts, `/` and Escape.
Every panel says when it reads, when there is nothing, and a refusal in the daemon's words with Try
again. A place's blueprint chip says nothing on it was composed for the person.

- **Home as panels** (`#home`, "Panels"): one of the two kinds of [Home](home.md). The head says what waits on the
  person's signature. First the talk with her that belongs to no project (below), and beside it the six newest
  projects with Start a project, Think lab and All projects, and what waits, opening the signing sheet. Under them
  the needs not kept; her book with
  what it cost (est.); core memory's counts; and devices and Settings, each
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
- **Build-ups not finished.** The other ways to begin list the build-ups that stopped before their
  signature and have no project, to resume or discard; Home shows the newest one, to go on with
  ([buildup](buildup.md#decisions)).
- **Projects** (`#projects`, [ADR 0197](../adr/0197-the-pages-beside-home-show-one-thing-first.md)). A night over a
  horizon, and in it every project a star:
  - the milky way, its dust and the horizon are in the person's colour, or hers where none was chosen (ADR 0208), and
    change with it at once; the stars, the kinds and what waits keep theirs;
  - a kind she judged (Home, Work, Garden, ...) is a constellation in the figure of an everyday thing, in its own place from
    day to day (kept on this computer);
  - a star is as bright as its project is alive, has rays when it moved this week, and its road goes round it as far as it
    is walked; amber with eight rays waits for the person, and only those say their names. She stands on the horizon and
    says of what is pointed at what one would ask next;
  - a press on a constellation, the wheel or Enter goes nearer: there every project has its name and where it stands. A
    press on a star opens the talk about it over the sky, with its road, what waits, and the way to its page;
  - more than a few projects have a box that finds one by name or brief; typing starts it. Arrows go from star to star,
    Escape goes back a step;
  - **What it costs** turns the rings into what each project was billed this month against its limit; a project near its
    limit is amber then, and has a thin amber line otherwise. The talk about one has the line its limit is pulled on
    (ADR 0219);
  - what an erased project left behind is said once.
- **Where a project begins** (`#start`). A sentence to her, and one press away **Other ways to begin**: work on a folder,
  all projects at once, an empty project by its name, and the build-ups that were not finished. At the limit of open
  projects it says why no more fit.
- **A project's own page** (`#projects/<id>`, the stepper's fourth item, Its page):
  - its name and brief, saved on leaving the field; Work here makes it the active project;
  - what Athena does on her own: each routine's last run and spend (est.), pause, resume, run now, an
    address she needs asked in place, and its last runs one layer down;
  - its [twin](lumen-twins.md): starting one, going on with its setup, or a live one's lines with their levels, what waits,
    and Pause;
  - its memory's counts, whether core's facts reach it, and whether she may read it when they talk outside
    it (two switches); the second says why it is closed: the person closed it, or the project runs on a model
    on this computer and that talk does not;
  - its sites, signing in and checking again;
  - its apps by kind, a paired computer's copy attached or detached, and adding one kind first;
  - the outside agents that may use it: connected with a name, a length and optional limits for calls
    without asking, the config shown once, notes, and revoking;
  - the engine it runs on: what Settings has, or one of its own with its own model;
  - erasing it on a hold, in the daemon's words for what goes; a project she is working in says so.
- **Athena** (`#athena`). She stands on her line, as large as on Home, and that line leads into the four parts
  ([0228](../adr/0228-athenas-page-is-led-into-by-pictures.md)). Three ways of it are being compared
  (`places/athena/lines/registry.ts`): it draws four signs, it parts into four strands, or four words are written in it.
  Each is drawn from what there is; the one pointed at is lit and she says its sentence. A build shows the first. The parts:
  - **her days** (`#athena/days`): a page she writes about a day, one line for each project with what she did there, why,
    what came of it and how it is taken back, what was said and decided, and what she tidied in her memory. A year of
    days, a range of projects over time and a table are being compared as the way to any other one;
  - **what she keeps for the projects** (`#athena/projects`, `#projects/<id>/memory`): each project with a mark for each
    fact; one opened has its facts, exchanges, and whether core's facts reach it;
  - **what she knows of you** (`#athena/you`, `#projects/core`): what core keeps, and what a paired computer holds otherwise;
  - **how the two of you work** (`#athena/us`): what always holds, how she writes, what she never does without a signature;
    a desk, a paper and a thread are being compared. A build shows the first of each (`places/athena/tries/registry.ts`).
  The two memory places too are shown in three ways each (`places/athena/tries/keeps`): for
  the projects a mosaic, one table and threads through time; for the person the words that come back, one table and circles
  by who finds it. They read what is there (`GET /spaces/core/memory?everywhere=true`, page after page, at most 4,000
  facts), so no route was added; what she let go is shown for one project at a time, as before.
  A fact shows where it came from and what held before; its words are edited in place, it is forgotten on a hold and
  restored within a day, made core or moved into a project, and one line says what was done and takes it back.
- **Monitoring** (`#monitoring`). Every account she thinks with is a lane in time. The monthly subscriptions stand on one
  side of her (what is left, and when it starts again), the paid API keys on the other (what was spent of what the
  person allows, est.), and with each the devices at work on it. A lane pressed has the whole of it; what the months cost
  and where it went is a view of its own. Each side lies on a card (ADR 0214). **What can wait** lists everything she does on her own, in all projects: its
  project, when it runs next, and whether it is held while there is little room ([usage](usage.md)).
  **How hard this computer works** (ADR 0217) opens from the line at the foot that says how it stands now, or why nothing
  begins: memory, processors and projects at work of the last 24 hours, each against its limit, as a picture or by the hour.
  A minute nobody wrote down is a gap, and no line leads over it. A daemon without `GET /load` has no such line.
- **Devices** (`#devices`). Everything the person has stands on one line, what is here now large, what was away for long
  small and together. Adding one starts with her: she looks at what is there, does what she can and says the one step
  that is the person's; by hand it is only offered beside a step that came to a stop ([devices](devices.md)).
  - Metal, light and lines are in the person's colour, or hers where none was chosen (ADR 0208); amber still means that
    something waits for the person.
  - Athena is in the screens that are lit, as she was chosen, and nowhere else on the page (ADR 0211). A piece of what she
    is made of waits at the door of a device that asks.
  - A thread leads from this computer to each of the others; while one is added it shows how far that has come.
- **The ground of these pages** (ADR 0211, at 30 % of its first strength since ADR 0214). Projects, Athena, Monitoring, Devices, Settings and Theming have what she is made
  of behind them, very quietly: swallows, splinters, a brushed ring, northern lights, plates of stone, a corona, smoke,
  cloth, frost, spikes of ink, currents of light, and embers for whoever was made here. It has the quiet tone of the
  person's colour, or hers, and does not move (`lumen/her/Material.tsx`, `lumen/her/motifs.ts`).
- **Theming** (`#avatar`): her form, the palette and the light ([Lumen](lumen.md#her-page)).
- **Old addresses.** Every hash of the older views lands on its home; `#stage...` is rewritten to
  `#start`, and `#chores...` to `#projects` (ADR 0132). The setup's "Start your first project" opens the build-up.

## How it works

- `apps/desktop/src/lumen/places/`: `register.ts` registers the stages; `Home.tsx`, `projects/` (the sky: `sky.ts` lays
  it out, `paint.ts` draws it on one canvas, `SkyPage.tsx` has the names and a button for every star, `Talk.tsx`),
  `project/` (a project's page and its panels), `athena/`, `monitoring/`, `devices/`; `lumen/interview/Others.tsx`;
  `load.ts` (`useRead`: one daemon read with its states, the last answer kept while a refresh reads);
  `parts.tsx`; the word modules (`project/routineWords.ts`, `appWords.ts`,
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

- `lumen/places/places.test.tsx` (36 tests): every old hash lands on its home with its title;
  home's projects newest first,
  its waiting title and Start a project; the bar's list of projects, and none before the first project; a missing project;
  the name kept when emptied and saved on blur; erasing a busy project refused in plain words; a routine run now, and a
  failed run with its refusal; a fact
  kept, opened and made core; memory's refusal and retry; the book's pages newest first and one opened
  whole; an empty book and costs; an agent's tool names and request body, and an app's request body.
- What the retired frame's tests guarded, now held against the places (2026-12-22, the retire track):
  `memory.test.tsx` (16), `book.test.tsx` (13: `#athena/costs` reached from outside the book, on a reload, a
  link or from another place, opens what it cost at L1), `everywhere.test.tsx` (4) and `home.test.tsx` (23) beside
  the places, and `project/page.test.tsx` (16), `project/apps.test.tsx` (19: the first app on a project with none keeps the line that says what was found), `project/agents.test.tsx`
  (17) and `project/routines.test.tsx` (11) beside a project's page, each over a mocked daemon.
- `main/App.test.tsx`: live events (projects reloaded, an erased project's page left for all projects,
  the active project, a filed card, the engine), `turn_done` re-reading the book's costs, the stored
  look painted at boot, the open project's report read again on its own report, records or cards
  events and on a change of its kinds (never another project's), arranged again with a refusal that
  keeps it, a verdict and the pinned list, the round trips of the old hashes and the pages of a project's twin,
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
