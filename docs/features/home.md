# Home

Home is the page the window opens on. A person comes back to it after an hour, a night or three weeks. On one line of
time it shows what Athena did, what she will do, what waits for the person and what comes for them, and behind it a
landscape of all their projects by how much was done in each on each day. Every word on it has to be true, on the first
evening with one need as well as after three years with forty projects.

## Her corner on every other page

On every page but the setup and the first meeting she looks through a small round window at the start of the dock, in the
form and the light the person chose. The line of the first meeting begins there.

- **She shows how she is, in light and in a word:** resting, listening, working, speaking, stuck. The number on her is how
  much waits, the same as at Home. A screen reader hears all of it as the button's name.
- **A click leads home. Held down, she listens,** like the microphone in the dock: let go, and what was heard is written into
  the field. Nothing is sent by it.
- **Her replies come from her.** A floating one stands above her, and at rest on her line. With replies in the header or in
  the corner they stand there, as chosen.
- **She rests.** Without a hand or a key her time slows down after 4.5 seconds (18 at home) until it stands, and nothing is
  drawn. Now and then she moves for a moment: every 35 to 70 seconds, at home every 22 to 40. The setting Motion, on Calm,
  stills her for good.
- **Without a graphics card,** or when her files are missing, the corner is the same button with its number and its word.

Decision: [ADR 0116](../adr/0116-there-is-one-of-her-in-the-app-at-home-and-in-the-corner-of-every-other-page.md).

`apps/desktop/src/lumen/her/` is she in the app, and knows nothing about Home:

- `scene.ts` puts the stage of the first meeting (`meeting/stage/`) on a clock that stops. One canvas moves from seat to seat.
  `rest.ts` decides when she moves at all. `heard.ts` takes a copy of the sound of a reply for her lips and the line.
- `doing.ts` is the one place that says which of the five words is true. `store.ts` is where a page finds her.
- `Her.tsx` stands in the frame and tells her what the person chose. `Seat.tsx` is the empty element a page gives her,
  `Corner.tsx` the button in the dock.

The number comes from `home/store.ts`: it reads the daemon, and knows when the person was here last.

## What the daemon reads

Built 2026-12-27 ([ADR 0115](../adr/0115-home-is-read-at-one-moment-and-each-thing-from-the-module-that-has-the-say.md)).
`GET /home?since=<time>&seen=<time>` answers all of it at once (`HomeView` in
`src/athena/contracts/home.py`, which says what every field means). `since` is the moment that what happened is told from.
Without it, it is the beginning of this day. A time ahead of now is taken as now, one more than 28 days back as 28 days
back, and one that is no time is refused. `seen` is the last moment the person was here, as the window knows it: `news`
counts what came of hers in each project after it, also what is not listed.

It is a read and nothing else. It marks nothing as seen, starts nothing and writes nothing.

- **One moment.** The short reads stand under the store's lock, so nothing the daemon writes falls between them. What
  runs now is asked first. A turn that ends meanwhile is then told twice, as going on and as done, and never not at all.
  Right after them come the days, and the look whether a folder for the night's work is there. They take longer, and a
  running turn waits for that lock.
- **Each thing is asked of the module that has the say in it.** So Home says of a project what the project's own page
  says. The one exception is the night's work ([where it stops](#where-it-stops)).

| Part | What is in it | Who says so |
| --- | --- | --- |
| `waits` | Drafts and cards to sign, what may have happened, what is overdue, routines that are held or failing | `pending.everywhere`, by the rules of [what waits on you](projects.md#what-waits-on-you-when-you-come-back). Missed runs ask nothing of the person and are left out |
| `waits` | Her open question, in a need or a project kept from one: the first, and how many are open | `panels` in `needs/turn.py`, as the need's page has it. Not in a closed project, and not while she answers there |
| `waits` | New finds nobody has looked at, one line for each project | `unseen` in `standing/since.py`: the number on the project's row |
| `done` | What came after `since`: a routine's finds, a space's answers, the newest run of a goal, what a twin sent by itself, a routine whose newest run failed, each signature once its action was done | `standing/since.py`, `routines/store.py`, `runs/store.py`, and the turns, receipts and cards themselves |
| `going` | Her answers, the runs on goals and the routines that run now | `busy.py`, `routines/store.py`, `runs/store.py` |
| `next` | Within 7 days: the next run of each routine, the next night's work, events, what comes due, needs that will be forgotten | `coming` in `routines/store.py` and in `standing/night.py`, the records, `expiries` in `needs/lifecycle.py` |
| `days` | How much was done in each project on each of the last 84 days | below |

- **The daemon sorts.** The most urgent kind stands first, and in it what waits longest. A window never sorts again.
- **The lists are short and the totals are whole.** `waits`, `done` and `next` list 12 each. Where `done` or `next` has
  more, each kind has its turn, so twenty schedules do not hide the one event of tomorrow.
- **A failure is told once.** A routine that fails and waits for the person is in `waits` and not in `done`. A schedule
  that looked and found nothing is not told at all.
- **A pick can be sent from Home.** A question in a need carries its own id as `ask`. A turn with `answers: {<ask>: <option>}`
  answers it. In a project kept from a need the answer is words, so there is no `ask` there.
- **`next` is never in the past.** A routine that is due stands at now. One that cannot run is not in it, because it is
  signed out, has no page yet or its site is not trusted: any time would be a promise nobody can keep.
- **Never a message's body.** Titles are cut at 160 characters. Where the app wrote a title, its code comes along, so the
  window can say it in the person's language.
- **One broken row does not take the page down.** It is left out, and the log says what kind of error it was, never what
  the row held.

### How much was done on a day

What the person does with her counts each time: every message and every answer, every run on a goal, every signature,
every step in a Think lab. What is kept counts once for each minute something was kept in, so a list of twenty lines is
one piece of work.

What goes on without the person counts once on each day it did something: each page a schedule kept something from, each
connected app, and each of a twin, a routine, an agent and Athena herself for what it sent or read out in the world.

So a schedule that finds something every hour adds 1 to its day, and one message with its answer adds 2. A busy schedule
never hides a person's own work.

The runs of the routines themselves are not counted. Only the newest 50 of each routine are kept, so days long past would
have shrunk with time. A day is a day of the person's own calendar, also when the clocks change.

### What it costs

Measured on 27 December 2026 on one Windows computer (ARM64), on disk, in the three made-up folders below.

| | First evening | A month | Three years |
| --- | --- | --- | --- |
| In the folder | 1 need, 6 turns | 6 projects, 836 turns | 40 projects and 3 needs, 100,034 turns, 20,800 records |
| The first read | 2 ms | 11 ms | 31 ms |
| 30 more, the median | 0.8 ms | 2.9 ms | 22.6 ms |
| 30 more, the slowest | 1.5 ms | 4.6 ms | 27.0 ms |
| SQL statements | 27 | 32 | 33 |

- **The number of statements does not grow with the projects.** The 33rd is asked only while something may have happened
  and nobody knows. A test holds it: the same number at 6 projects and at 40.
- **Over HTTP**, on a connection that stays open, the three years took 26 ms in the median and 44 ms at most, of 40. The
  answer was 12.6 KB.
- **Four indexes do it:** `turns_created`, `records_created`, `receipts_at` and `lab_rounds_created`. Without them the
  same read took 2,026 ms in the median, because the time of every turn there is was looked at.
- **What the indexes cost.** In the three years they are 6.9 of 38.4 MB; the made-up answers there are short. With answers
  of 300 to 2,400 characters the folder had 205 MB, and they were 6.1 of them. A turn took 0.80 ms to write instead of
  0.75, a record 2.38 instead of 2.13 and a receipt 0.90 instead of 0.81 (medians of 600). An older folder gets them when
  it is first opened, which took 0.1 to 0.3 s.

### A folder full of data to look at it with

```
uv run python scripts/home_fixture.py <new folder> evening   # the first evening: one need, one question
uv run python scripts/home_fixture.py <new folder> month     # six projects, a night's work, two cards to sign
uv run python scripts/home_fixture.py <new folder> years     # forty projects, 100,000 turns; about 4 s
```

Everything in them is invented, and every name says simulated. Times are counted from the moment the folder is filled, so
it has a last night and a tomorrow; a day later it is a day old. A folder with anything in it is refused.

- **In a browser:** add `--serve 8790 --origin http://localhost:1435` with the origin the window is served from. It prints
  the address to open.
- **In the app:** start it with `ATHENA_DATA_DIR=<folder> ATHENA_ENGINE=scripted ATHENA_TWIN_POLL=0`. The last one keeps the
  routines from running, or the first of them would change what is on the page.

### Where it stops

- **A night is shared.** The night's number of runs is for all projects together, and Home gives it out as the night host
  does. A project's own page counts as if the night were for it alone, so it can say more goals than Home.
- **A twin's check** runs every five minutes while it has a conversation open, and stands in `next` then. That is true, and
  not worth much.
- **A routine's name is as it was written.** The routines Athena names herself have an English name and no code for it.
- **A folder on a drive that does not answer** holds the read up: for the night's work it looks whether the folder is there.

### Where it is

`src/athena/home.py`. The route is in `routes_state.py`.

- `tests/test_home.py`: every kind that waits with its words and its time, what each part leaves out, agreement with every
  project's own `/pending` and with the finds on its row, what is new since the last visit, a question answered from Home, a
  night shared by two projects, nothing written, one broken row in each table, the number of statements and the indexes they
  use.
- `tests/test_home_days.py`: what counts, across midnight in four time zones and across both changes of the clocks.
- `tests/test_home_fixture.py`: the three lives, and that the app opens every project in them.
- `her/*.test.ts(x)` (44 tests): which word is true, when she stands still, one of her in one seat, what is asked of the
  stage, a sound that can and one that cannot be copied, and the corner: its number, its words, click and hold.
