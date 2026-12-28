# What a project keeps is its own - kinds, values, figures and lists

A project keeps exactly what it needs: turns at grandmother's, kilns and glazes, the readers of a blog. What it
counts are rules, each beside a sentence the person can sign, so a figure or a list is right today, tomorrow and in
three weeks, whatever is entered in between, and says what it leaves out. Under way: the page that shows it is
[a page of her own](page-of-her-own.md); until that is built nobody sees it.

## The rules

- **They are written twice, on purpose.** `pages/frame/rules.js` stands in the page, which asks for any day at once;
  `own/rules.py` answers in the daemon. `tests/test_own_rules.py` holds them together, letter by letter, on the 105
  kept projects (each on its own day and three weeks later) and on 500 made-up ones (`tests/own_sets_kit.py`: ends of
  months, leap days, changes of the clock, holidays, and rules that are written badly). What changes in one changes
  in the other in the same commit, with its case.
- **A rule is read before there is a record.** A field that is not there, a limit that is no number, a day that is no
  day are found when the rule is written, not on the day of the first entry.
- What is not known adds nothing and is counted as missing; when nothing of a sum is known the figure is not known.
  It never becomes 0. A day that is moved too far to be one is not known either.
- `parts` is what each record behind a sum brings, in the order of `records`; it is left out when one of them says
  nothing. `worded` says which of a figure's sentences holds now, and the number that goes into it.
- **How long it takes**: `uv run python scripts/own_speed.py` puts kept projects together until there are 40 figures over
  5,000 records. Three such projects, on 28 December 2026 with all sixteen processors at 99 to 100 %: 23 to 40 ms in
  the daemon and 13 to 19 ms in the page's file under node (medians of 31 runs each); the quickest runs 19 to 30 ms
  and 10 to 15 ms.
