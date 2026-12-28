# What a project keeps is its own - kinds, values, figures and lists

A project keeps exactly what it needs: turns at grandmother's, kilns and glazes, the readers of a blog. What it
counts are rules, each beside a sentence the person can sign, so a figure or a list is right today, tomorrow and in
three weeks, whatever is entered in between, and says what it leaves out. Under way: the page that shows it is
[a page of her own](page-of-her-own.md); until that is built nobody sees it.

## What is kept

- **The set** (`OwnSet`: kinds, values, figures, lists, readings) is kept whole, with a revision that grows by one
  (`own/sets.py`). `own/check.py` says a line for each thing that cannot hold: a field that is not there, a choice nobody
  can make, crowns added to euros. Adding is free. Dropping something that is kept is refused with the number of
  records; it can be `retired` or renamed (`was`). An older set still reads what was kept since.
- **A record** (`own/kinds.py`) is made of all its revisions (`own/past.py`): what it holds, which fields nobody told
  (`guessed`), where each came from (`source`, `sources`), and what it held before (`was`, at most 40: the first, the newest,
  and how it stood each time a total was told). Many rows of one press are one change.
- What does not belong in a field is refused and nothing of the press is kept: "about ten" where a number is, 30 February, a
  link to nobody.
- A field that keeps somebody safe (`careful`) is never changed or emptied by a call of hers once it holds something.
- An answer to what came of a day that has passed is asked for once, "no" too.
- Taking a line back (`kinds.back`) puts records and set where they were, with the day and the place they had. What came
  since and holds something stays, retired.
- Forgetting a file takes its words out of every revision written after it too; what stood in a field before the file
  changed it stands there again.
- They stay on this computer in a shared project.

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
- **`own/figures.py` is where everybody reads them**: each figure with its value or why it is not known (`why` in her
  words, `why_code` in ours), the sentence that is true now (`in_words`, `{n}` still in it), the records behind it; each
  list with who is on it; what is asked about once (`passed`); how something that comes again stands (`stands`).
- **Working days** (`own/workdays.py`) are Monday to Friday without the public holidays of the project's region, from the
  library `holidays` 0.111 (MIT, 5.7 MB unpacked, needs `python-dateutil`, BSD, and `tzdata`; it asks no server). It is
  loaded the first time a page asks, in about 0.2 seconds. While the region is not known no holiday is counted, and the page
  says so. Where the weekend is not Saturday and Sunday this is wrong; nobody has asked for it yet.
- **How long it takes**: `uv run python scripts/own_speed.py` puts kept projects together until there are 40 figures over
  5,000 records. Three such projects, on 28 December 2026 with all sixteen processors at 99 to 100 %: 23 to 40 ms in
  the daemon and 13 to 19 ms in the page's file under node (medians of 31 runs each); the quickest runs 19 to 30 ms
  and 10 to 15 ms.

## Who else reads them

`Records.latest` and `Records.every` leave own rows out unless they are asked for by kind; whoever needs them reads
`own/words.py`, which says them by their names and takes every number from `own/figures.py`.

- Her conversation (`record_list`) and the partner's look read each record by its fields' labels, what nobody told marked
  as such, and what is worked out from them.
- Another program (`show_report`) is shown the figures and lists beside the kit's report, or alone where the project keeps
  no shared kind. As soon as the person has chosen what such a program may see, these are not among it.
- A delivery begins with the figure or list that answers the page's question; a playbook keeps the names of the kinds; a
  growth is told names, counts and what is worked out.
- A figure leads to its records: `POST /spaces/{id}/report/evidence` with `{figure: id}`.
- A count of records leaves out values and what was taken out (`store.COUNTED`).
- A day in a record of its own does not reach Home, "What waits", "What changed" or a reminder yet.
- With 5,000 records reading them all takes about 0.13 seconds and one press about 0.11 (medians of 9, all processors
  busy).

## One sentence from anywhere

`page_tell {words}` is offered to a turn only in a project that keeps its own kinds, with `record_list` beside it; every
other turn is told and offered the same bytes as before. It makes the call the box under the page makes
(`pages/change.say`), runs at once like it, and Undo takes it back the same way. Its answer is fenced as record data and
marks the turn as one that read outside words, as `record_list` does. `record_put` writes no own record.

The decision behind it: [NEXT-ow](../adr/NEXT-ow-a-project-keeps-kinds-of-its-own-as-data.md).
