# Years of use - hundreds of projects, thousands of conversations

What a heavy person's store holds must not slow the app down. `node scripts/perf/probe.mjs --scale 500` fills
the showcase with years of use and reads the daemon and the window over it, `--slow 4` on a computer four
times slower ([dev modes](dev-modes.md)). What was changed for it, each read with its reason in ADR 0123:

## What the daemon reads

- **The project list** reads the last turn, the open records and the runs that found something through indexes
  that leave out everything else. Code: `store.py` (`_LATE`), `Spaces._listed`, `standing/since.py`,
  `Records.open_everywhere`.
- **Decided cards** come as the last ones: `GET /cards?state=resolved` takes `limit` (200 at most) and
  `space_id`. Her small window asks for the cards of the project it shows. Code: `Gate.decided`.
- **The needs** are listed without a write: their days are set again for all of them only when the setting
  changed. Code: `needs/lifecycle.py`.
- **One record's newest revision** is found by its key, not by going through its project's. Code:
  `Records._latest`.
- **Checks in the background** go through a project's default routines only when what decides them moved, and a
  night asks once which projects have a folder. Code: `routines/host.py`, `openwork.with_folder`.
- **What it cost** is added up once and takes in the calls since. Code: `Ledger._everything`.
- **Unfinished build-ups** are asked for one project, or for none yet: `GET /buildups?project=`. Code:
  `buildup/store.py`.
- **What holds a routine back** (a plan nearly used up) is asked once for each engine and model in use, not for
  each project. Code: `usage/acting.py`.
- **Every project's routines** come in one answer: `GET /routines`. Code: `routines/store.py` (`everywhere`).
- **Recall** ranks a question's matches once for facts and exchanges both. Code: `Memory.recall`.

## Who waits for whom (ADR 0124)

- **A route's work** runs in a worker thread, so no answer holds up the events or another request. Code:
  `offloop.py`; `tests/test_offloop.py` names the handlers that stay on the loop.
- **The export** reads through a connection of its own, over the store as it stood when it began. Code:
  `Store.snapshot`.

## What the window reads (ADR 0125)

- **An event** makes the window read again the one project it names, and a burst of them is one read: the first
  at once, the rest together 300 ms later. Code: `lib/joined.ts` (`gathered`), `main/store.ts` (`followSpace`).
- **What did not change** stays the same object, so it is not drawn again. Code: `lib/kept.ts`.
- **The needs and a project's memory** follow only what happened to them, the needs only while they are on
  screen. Code: `lumen/needs/store.ts`, `main/store.ts` (`memoryRevs`).
- **A long conversation** is read a page at a time: `GET /conversation?before=<turn>` answers the 200 turns before
  that one, and `earlier` how many questions came before them. Her book goes back to the first word, each page
  under its own number. Code: `Conversation.page`, `lumen/places/athena/OneDay.tsx`.
- **The reports and sites** of the last eight projects opened stay in the window; an earlier one is read again
  when it is opened again. Code: `main/store.ts` (`heldLast`).
- **One event stream** serves the whole window. Code: `lib/daemon.ts` (`subscribe`).

## What the window draws (ADR 0126)

- **A panel's list** draws the items its panel may hold and counts the rest; **a page's list** draws the next
  part as it is scrolled to, and its foot says how many are left. Code: `lumen/places/parts.tsx` (`Fit`,
  `useDrawn`).
- **The needs** have a box that finds one, with more than 12. Code: `lumen/needs/NeedList.tsx`.
- **Projects** draws every star on one canvas, and of the names those that wait. Tried with 120 made projects, 28 of
  them waiting: 27 names stood at 1440 x 900, the others are said when pointed at. Code: `lumen/places/projects/sky.ts`.
- **One of many projects** is picked by its words: with more than 12 the lists of projects in Memory, her book
  and Settings become a box with the first matches under it, and the settings that list every project get the
  same find box. Code: `lumen/places/ProjectPick.tsx`, `useFound`, `ui/ProjectPill.tsx`, `lib/find.ts`.
- **A change restyles what it changed.** A `:has()` rule that ends in "anything but this" makes the browser look at
  the whole page again for every change anywhere; `lumen/gates/has.test.ts` refuses one.
