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

### A look of its own

A page can wear a look of its own ([ADR 0199](../adr/0199-a-project-may-wear-a-look-of-its-own.md)). Athena
chooses it from the talk while she writes the page (`THEME.md`, `write.theme`), unlike those of their other
projects. "Warmer", "larger" or "Athena's colours" under the page changes it (`SAY.md`, `wish.py`); that is a
version of its own, and one Undo brings the look before back. The list of versions names it. `page_own_look` in
the settings turns looks off without losing them. A look that cannot be worn goes back to her once with the
reason; then the page wears the window's colours. The scripted engine chooses none.

### Tables

Every table of records is the frame's own, `athena.table`
([ADR 0200](../adr/0200-every-table-of-records-is-the-frames-own.md)). A press on a heading sorts, the mark
beside it narrows, and the heading says to what. It shows as many rows as the window holds and turns pages for
the rest; counts, sums, ticks and papers are of all rows that match. It stays as it was left when a row is
opened, a record changes or the light turns. The frame's plain view of a record uses it from six linked records
on.

### What the trial measures

The trial of a page measures its words against what is really behind them, by day and by night, and says what it
could not measure. `node scripts/frame.mjs walk --page <folder>` walks one job through a page in the running app
by real presses.

Where a wish changes the colours of a look and nothing else, the page's code is the same: what using it found
before stands, and only what can be seen is tried again. Another size, typeface or shape is tried whole.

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
  alone until they had it in hand again. A sentence waits for this call; an entry waits for a sentence. What was carried on
  while she reads the next sentence stands beside it, never as the answer to it. Their own words and presses of a visit are no
  news to them in it (`visits.py`, `mine`). With `ask first` it is laid out in
  parts. The switch is `page_carry`.
- A wish about the page itself (`pages/wish.py`) is a list of changes to its code (`edits`), kept as a version of its own. The
  window tries it like any other and shows it as soon as it opens; only what is worse than on the page before is mended. The
  promise grows by what the changed code names, never beyond what the project keeps. What was told with the wish stands at
  once, and one Undo takes both. A page that does not open is put away and the words stand in the box again
  (`PageView.back`). A second wish waits until the first is there; a wish while the first draft is still mended goes on
  with that mending. While something on the page looks half done, the box says that the changed page is ready and offers "Show it".
- **An answer never says more than the page shows.** With every change to the code her answer says in `shows` which figures and records stand
  in which view. The trial tells what each view really shows (`shown` in `frame/checks.js`: a figure by its mark with its number in it, or its
  number beside the name), and `wish.kept_word` compares the two. What is not there is a fault (`promised`) and is mended; if it is still
  missing when she is through, the window says so under her answer and over the page (`PageRun.absent`). A view the trial did not open is not judged.
- **A day she drafted falls with what it stood on** (`laying._fallen`): a record goes or its day is emptied, it named that day, the two are
  linked, and nothing that stays names it. A day the person told, or that she gives anew in the same answer, stands.
- **No word stands over the drawing**: the trial measures how much of the ground behind each word is painted (`overArt` in
  `frame/checks.js`), at every size. Of 45 kept pages it names three, all of them the third amount in "€1,679" three times in a row.
- **A letter they ask for is written here** (`PageSaid.letter`), ready to copy. A day in it that nobody told and the page does not keep is sent
  back to her (`_letter` in `pages/change.py`): it is a gap that says what is missing, and the window names every gap under the letter.
- Arabic months follow the country the project is in (`OwnSet.region`): the page and the window say "كانون الثاني" for Jordan and "يناير" for Egypt.
- **What a wish adds does not push out what was there.** The trial measures the overview at 1440 x 900 and 1280 x 720 (`fits` in
  `frame/checks.js`): what stands where, and what nobody sees without scrolling. She is given this room with the next sentence, and
  what a wish pushed below the first view goes back to her like any fault. A page nobody measured yet is not held against a wish.
  A list with two of its kind in view may go on further down; what a wish pushed there is told all the same.
- **Her answer stands beside what changed** (`lumen/pages/beside.ts`, `spot` in `bridge.js`): the window says how large the answer is, the
  page gives back a place near what was lit, over the fewest words and never over it. The window learns a place and a size, nothing else.
- **An answered question leaves the open ones.** The trial tells every value that nobody has told, one at a time, and names a
  question that stays under the heading of the open ones with its answer beside it (`answered`).
- What a page gives away (`athena.papers`, `athena.out`, a message kept from its card) becomes a file in the project's own
  `taken` folder (`pages/take.py`): text as `.txt`, a table as `.csv`, days as `.ics`, a paper as an `.html` sheet that prints by
  itself. What is still a draft of hers is marked in the file too. A sheet is built anew from what draws: no code, no address.
  "To take away" on the page lists them (`GET /spaces/{id}/page/taken`); each is saved as a copy among the person's downloads, or deleted.
- She is shown at most 60 records of a kind whole, the ones named or pointed at first; of a record from outside only its
  key and which fields are filled.

## From the signature to her page, in the window

- `Making.tsx` stands in the shell, not on the project, so that a page is tried and brought up wherever the person is. It asks what is
  at work (`pagesAtWork`) when the window opens and at each change, and keeps one page at a time on trial.
- **Whether it may be shown** (`look.ts`, `opens`): it comes up, throws nothing, writes nothing by itself, every place on it opens and
  every signed figure and list is right. Everything else (`look`, then `use`) is gone through behind the page that is shown.
- **When it takes the place.** Only while nobody is at it (`quiet.ts`): nothing half typed and nothing open in the window, and the page
  answers the question `quiet` with no (a press in the last 3 seconds, words not given, an act on its way, another place than the
  first, an open dialog). One they wished for themselves comes up from any place of it (`held` in the same answer): it waited behind
  the place they stood in while the answer said it was ready. Until then the line offers "Open it now". A press that was on its way to the version before counts
  where both promise the same (`store.act`).
- `Progress.tsx` says what happens and about how many minutes are left, with one Stop that names what it stops: while the filling
  runs it ends that too, and "Go on" goes on with both. At the end one calm sentence says what a person can do with the page, or
  repeats their wish; what was found and not tried stands with the version under "Versions", and is never called checked. Without a
  page it is a slim line. Over a page of hers it takes no room: one word in the place of "Versions" ("At work", "Ready", "News"; the way to the versions stands in it), which unfolds
  for 14 seconds by itself, once for each thing it says, and by a press.
- What is due stands in the same corner of every page, worked out by code (`pages/near.py`, `PageView.near`, `Near.tsx`): what is
  due today and tomorrow, then what was missed and is still open, at most three and the number of the rest. Which days those are is
  not decided there: it reads `called.things`, as [Home](home.md#the-days-on-a-projects-page) does, so the two never disagree. The corner has
  tomorrow all day and what is behind however long ago; Home has tomorrow in the evening and lets go after 28 days. A day she only drafted is told as "My idea for today" and is
  never due or missed; what another one does is not in it. Over the 105 kept sets on four days (29 December 2026) the corner names
  369 things, before it read the one rule 115. 36 of those are gone: 20 are turns of somebody else, 5 a timetable nobody ticks, 11 a
  habit of every few days on the evening before; and 4 days of hers are no longer called missed. A row opens its record.
- **The corner does not say what the page says.** Before it unfolds by itself (once a day, before any news of the page) the window names the due
  records and the place the card would take, and the frame answers yes or no: can each be seen without scrolling, and has that place no words
  (`there`, `bridge.js`). Seen all of them: it stays folded. Words in that place: it stays folded and says how many the page does not show ("Due: 1 more"). A page that does
  not say within a second, or does not come within 15, hides nothing: the card unfolds. In the window over the six kept scene pages, today, tomorrow and in a week
  (29 December 2026, 1440x900 and 1280x720): on 7 of 18 days something was due, on 3 of these the page showed all of it, on 4 the word had a number, and on none a card lay over the page. An end that was told
  on an earlier visit is no news again.
- What the window says over the box stands in one column (`.lm-own__over`): what was done last, then her answer. After a change the page
  brings what was lit into sight above that column (`sight` and `lit` over the line, `bridge.js`); where it cannot be moved up the column
  goes to the top, and where it stands in another view the answer offers "Go there".
- `Page.tsx` shows the plain view and what `Filling.tsx` asks until there is a page. After that the questions stand behind
  "2 questions" and the versions behind "Versions" (`Versions.tsx`), with a way back to each. Going back ends the run.
- To live with it: `node scripts/whole_way.mjs <person> [--real]` walks an invented person from the first sentence to day 14 in the
  built window, with the records' clock set on, and keeps a picture and the words of every step. `--days 8 --look` opens one day only.
- To watch it: `node scripts/frame.mjs writing` walks through all of it on the scripted engine while somebody types, and says how long
  each step took; `--page <folder>` takes other answers.

## Two weeks with it

Three invented people, simulated, walked from the first sentence to day 14 with the real model on 29 December 2026 (143 calls over five
walks and one that was begun anew; the records' clock was set on). Each opened the page on days 1, 2, 4, 8 and 14 and told it what had happened.
Whether they would have opened it again was judged by the one who built it, from the pictures and the words: it is a reading, no measurement with people.

| person | would open again, before the mends | after | what kept them away |
|---|---|---|---|
| a father's flat, bills, three shares | 4 of 5 | 5 of 5 (days 8 and 14 looked at again, no model asked) | a bill of 3,480 due the next day was not on the first look |
| whose turn it is for a neighbour and her dog | 4 of 5 | 5 of 5 (walked again from day 0) | turns nobody had spoken of, "no yes noted yet" under every name, last week's turns under today |
| a canoe, to be launched in May | 5 of 5 | 5 of 5 (walked again from day 0) | nothing; answers with a minus to be explained |

- Nobody had to say a thing twice for the page to have it, but for the turns that waited for a second yes. An answer came after 6 to 41 seconds, half of them within 15;
  the page was there 281 to 448 seconds after the signature, and she was done with it after 514 to 586.
- What was put right for every page, by code: what is due stands in the corner; a weekly turn nobody ticks stands on its own days; a figure below nought is said in
  its signed sentence; news is told once. What was put right in the instructions helps new pages only.
- Walked again the same day after a second round of mends, read by the same one: the father's flat whole, and a new person in Arabic, who pays
  four women by the piece. Both would have opened the page on all five days. Vera was asked about her fixed appointment by herself, and what
  she wished for stood at the top at 1280 x 720 with nothing pushed out.
- Days 0, 1 and 8 of both walked once more on 29 December 2026 (42 calls): every wish was on the page as she said, no "No day yet" on an
  overview or in a list, no word over the drawing.
- What still stands: in the workshop the wages she wished for stood under each other and pushed the dresses below the first view, for a week,
  because none of her five mends was taken: each made the list of open pieces differ from its rule (`lists`), and a page that does not open is dropped.
- `scripts/whole_way/kept/` holds her answers of these walks, so that the days can be walked again without a model.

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
