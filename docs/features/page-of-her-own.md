# A page of her own - code Athena writes for a project

Under way. Nothing here is shown to a person yet: this is the ground the parts are built on side by side, so that
none has to wait for another.

## What it will be

Athena writes a page for a project herself: code that runs in her window, on kinds of record and rules that are the
project's own. It is filled from what the person said and brought, checked, lived with for two weeks before it is
handed over, and changed by words.

## The contract

- `contracts/own.py`: what a project keeps that is its own (kinds, values, figures, lists). `contracts/pages.py`: the
  page, its versions, a press, a sentence, what follows from it. `contracts/fill.py`: what goes in before anybody has
  written in it. `contracts/consult.py`: a question put to other models.
- A row of the records is one of the fifteen shared kinds or `own` (`StoredKind`). An own row is written and taken out
  by its page alone, and stays on this computer in a shared project.
- What a plan, a signature, a grant or a file gained is left out where it is not known: a plan made before this
  has no `own`, and a file nobody asked her to read has no `reading`.
- What a project keeps lies in ten tables (`store.PAGE_TABLES`): erased with the project, carried by an export. No name
  of a field is taken for a secret there, since a baker keeps cookies.
- Forgetting a source takes what only it said out of the changes that kept it, and a version of the page whose code
  holds such words is gone (`pages/forget.py`). A choice of the project's own ("not asked yet") is no such word.
- The rules (figures, lists, rhythms, what is asked about once) stand in one file, `pages/frame/rules.js`: its head says what
  each function takes and gives. The page loads it as it is; the daemon gives the same answers from Python. 105 kept
  projects of invented people (`tests/pages/cases/`) hold both to it.
- Every part not built yet stands as a function with its final signature, and answers from one kept project of an
  invented student (`pages/kept.py`), marked `simulated`. `git grep -n "W1\.[0-9]" src/athena` lists who builds which;
  `routes_planned.PLANNED` keeps a line for each such route until then. The routes are real: `pages/routes.py` reads each
  body whole, by its shape in the contract, before anything answers.
- `pages/run.py` alone calls the steps, from the signature on, and keeps the run after each of them in `page_runs`
  (`pages/runs.py`). While the window tries a page nothing runs here; `POST /pages/runs` tells every window what there is to
  try and goes on with what the app was closed on. Why it goes this way:
  [ADR 0179](../adr/0179-a-page-is-shown-as-soon-as-it-opens-and-mended-behind-it.md). A step is handed a `calls.Call`: the engine, the
  run's limit, its clock and Stop. One model writes (`calls.WRITER`), another reads and mends (`calls.READER`).
- A file the person brings is written to disk as it comes and kept once all of it is there (`POST /spaces/{id}/files`).
- While no version is shown, `PageView.records` carries the records for the plain view; a page of hers is given them by its frame
  ([Pages](pages.md)).
- `pages/CAN.md` is the one text of what a page can do today. The interview, the writer and the box under a page are told
  it (`pages/can.py`), and it changes in the commit that changes what a page can do.
- `tests/test_pages_packages.py` holds, for each part still to be built, the sentence it is built for, as a test that
  fails today. Whoever builds the part takes the mark off. `tests/test_pages_seam.py` keeps a turn's instructions and
  tools free of all of it.
- What a record held before (`PageWas`) has its fields apart from the day and the place of the change, since a project may
  have a field called `day`.
- Its settings are rows of `usage/params.py` (`page_*`, `fill_*`, `trade_asks`), and what it costs has its own words on
  the costs page.

## How she designs it

`pages/write.py` gives her these texts as they stand. `pages/DESIGNING.md` holds for every page: what it is for, what is true on it, how its views work.
`CALLS.md` says what a page's code can call, `MENDING.md` how she looks at her page and mends it, also over made-up months. A look has a folder of its own: `pages/looks/scene/` holds its
text (`LOOK.md`), its sheet (`look.css`), one page with its words as the example, and how its scene is drawn (`DRAWING.md`). Why: [ADR 0178](../adr/0178-an-overview-holds-the-life-of-a-project.md).
`tests/test_pages_designing.py` holds the example to the texts.

## What she is given and what she answers

- `write.told`: the talk word for word inside a fence, the signed set, the promise, all values, today's figures and lists, what is not
  counted, three records of each kind. Of a record or a field that came from outside she gets its kind, its key and which fields are
  filled, never a word; what the trial quotes of the page goes to her with such words taken out (`write.without_outside`).
- `write.draw` answers the page and her words about records, in two blocks. An answer that cannot be read goes back once. Her words are
  kept with the version, each held against what it rested on when she was given it.
- `write.mend` answers small changes: all of them go in or none (`pages/edits.py`), and one that does not fit goes back once.
- `pages/promise.py` reads the code without running it: nothing from outside, only what was promised, the question answered, no name or
  amount out of the records typed in, no sum of its own.
- The larger model writes and mends (`page_model`, `page_mender`: both `reader` in `calls.py`); the smaller one goes on putting in the
  records, for which it was measured.

## From the signature to her page, in the window

- `Making.tsx` stands in the shell, not on the project, so that a page is tried and brought up wherever the person is. It asks what is
  at work (`pagesAtWork`) when the window opens and at each change, and keeps one page at a time on trial.
- **Whether it may be shown** (`look.ts`, `opens`): it comes up, throws nothing, writes nothing by itself, every place on it opens and
  every signed figure and list is right. Everything else (`look`, then `use`) is gone through behind the page that is shown.
- **When it takes the place.** Only while nobody is at it (`quiet.ts`): nothing half typed and nothing open in the window, and the page
  answers the question `quiet` with no (a press in the last 3 seconds, words not given, an act on its way, another place than the
  first, an open dialog). Until then the line offers "Open it now". A press that was on its way to the version before counts
  where both promise the same (`store.act`).
- `Progress.tsx` is the slim line above the project: what happens, about how many minutes are left, Stop; that the page changed, with
  Undo; at the end what is not right or was not tried, in three sentences at most; or what went wrong, with "Try again".
- `Page.tsx` shows the plain view and what `Filling.tsx` asks until there is a page. After that the questions stand behind
  "2 questions" and the versions behind "Versions" (`Versions.tsx`), with a way back to each. Going back ends the run.
- To watch it: `node scripts/frame.mjs writing` walks through all of it on the scripted engine while somebody types, and says how long
  each step took; `--page <folder>` takes other answers.

## How long it takes

Three pages of two kept talks of invented people, 29 December 2026, from the signature on, in the app
(`node scripts/frame.mjs writing --engine claude_code`), all calls on `claude-opus-5-6`, 1.4 to 1.8 dollars a page. In seconds after the signature.

| page | words read again | scene | page written | first try | shown | gone through | each mend | end |
|---|---|---|---|---|---|---|---|---|
| community garden | 17 | 81 | 277 | 5 | 299 | 240 (its limit) | 38, 39 | 1140 |
| book of recipes | 10 | 90 | 277 | 1 | 289 | 153, 128 | 15 | 586 |
| community garden again | 18 | 79 | 337 | 2 | 356 | 170, 217 | 15 | 760 |

- Writing takes nine tenths of the wait; the scene is drawn beside it and was there each time before the page.
- Both mends of the first garden went to faults that were none: a page on trial was drawn 1.5 times a second, and the checks saw drafts
  without a mark. Put right before the other two (`frame.css`, `.lm-ontrial`). The one mend of the recipes went to a word of the signed set
  that was taken for a typed name; put right since (`promise.py`, `_said`).
- The last garden had one true finding (words typed into a question to Athena were lost when it was sent). After its
  mend nothing was found, but seven checks were not tried to their end, since the page answered late once; the line says so.
