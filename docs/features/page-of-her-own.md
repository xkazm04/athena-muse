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
- What a project keeps lies in eight tables (`store.PAGE_TABLES`): erased with the project, carried by an export. No name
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
- `pages/run.py` alone calls the steps, in the order its head gives. A step is handed a `calls.Call`: the engine, the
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

Texts only so far; no code loads them yet (W1.3). `pages/DESIGNING.md` is the entry and names its companions: `USING.md` (she walks
a few of the person's days first, and names the sorts of things and what each may do), `CALLS.md` (what a page's code can call, with
views that open and papers that leave), `EXAMPLES.md` (three small pages that run) and `LOOKING.md` (how pictures of the page are
judged) and `MENDING.md` (how she puts right what was found, as changes to the page). Why: [ADR 0160](../adr/0160-a-page-is-walked-drawn-in-levels-and-looked-at.md). `tests/test_pages_designing.py` holds the
examples to the texts.
