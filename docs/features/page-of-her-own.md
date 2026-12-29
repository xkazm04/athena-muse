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
- What a project keeps lies in eleven tables (`store.PAGE_TABLES`): erased with the project, carried by an export. No name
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
- The window's other parts lie in `lumen/pages/` with their final props and draw nothing; no place shows them. While no version
  is shown, `PageView.records` carries the records for the plain view; a page of hers is given them by its frame.
- The frame stands ([Pages](pages.md)): door, bridge, what it draws itself. No place shows it yet.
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

## What is typed under it

- Two small buttons at the box say how she changes this page: at once with one Undo (the way it begins), or shown first and taken
  part by part (`PageView.change_mode`, `POST /spaces/{id}/page/mode`). Each page remembers its own, and the buttons are the ones of
  Think lab (`lumen/shell/Way.tsx`). A signature is asked for either way, and a press of the person is never asked about.
- `pages/box.py` keeps this in `page_boxes`, with what waits for a yes, what was left, and what was said last.
- One call (`pages/change.py`, instructions in `pages/SAY.md`, surface `page_say`) says whether a sentence is told, wished, asked,
  meant for her conversation (`elsewhere`: the window gives the same words there) or not possible here (`not_done`: the words
  stand in the box again). One sentence at a time in a project; the next one waits in the box.
- `pages/laying.py` makes her answer into rows and writes them as one line of what was done, so one Undo takes all of it back.
  What the words say is the person's; what only she concludes is a draft of hers. A field marked careful that is filled, and
  whatever came from outside, she never changes: it is offered as a button the person presses. An answer that does not fit goes
  back to her once with the reasons, and then nothing is changed. What the person entered while she was thinking stands.
- Shown first, the same change is laid out in parts (`pages/offered.py`, `POST /spaces/{id}/page/proposal`): each is taken or left, a
  part takes with it what it needs, one whose record changed since goes by itself, and what was left is not shown again for
  the same words.
- What the person enters by hand is carried on (`pages/carry.py`, `CARRY.md`, surface `page_carry`): 2.5 seconds after the last
  entry (`page_carry_quiet_ms`) one short call says what else it changes, as a line of its own that names the entries it came
  from. Undo takes hers first, then the entry; taking the entry back takes hers too. What they took back from her she leaves
  alone until they had it in hand again. A sentence waits for this call; an entry waits for a sentence. With `ask first` it is laid out in
  parts. The switch is `page_carry`.
- A wish about the page itself (`pages/wish.py`) is a list of changes to its code (`edits`), kept as a version of its own. The
  window tries it like any other and shows it as soon as it opens; only what is worse than on the page before is mended. The
  promise grows by what the changed code names, never beyond what the project keeps. What was told with the wish stands at
  once, and one Undo takes both. A page that does not open is put away and the words stand in the box again
  (`PageView.back`). A second wish waits until the first is there; a wish while the first draft is still mended goes on
  with that mending. While something on the page looks half done, the box says that the changed page is ready and offers "Show it".
- What a page gives away (`athena.papers`, `athena.out`, a message kept from its card) becomes a file in the project's own
  `taken` folder (`pages/take.py`): text as `.txt`, a table as `.csv`, days as `.ics`, a paper as an `.html` sheet that prints by
  itself. What is still a draft of hers is marked in the file too. A sheet is built anew from what draws: no code, no address.
  "To take away" on the page lists them (`GET /spaces/{id}/page/taken`); each is saved as a copy among the person's downloads, or deleted.
- She is shown at most 60 records of a kind whole, the ones named or pointed at first; of a record from outside only its
  key and which fields are filled.
