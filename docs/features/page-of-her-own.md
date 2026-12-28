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
- Its settings are rows of `usage/params.py` (`page_*`, `fill_*`, `trade_asks`), and what it costs has its own words on
  the costs page.
