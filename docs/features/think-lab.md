# Think lab - something large, designed from an empty page

Built 2026-12-26: the design and its rounds, the questions and drafts Athena prepares by herself, and the
person's own words. Not built yet: pictures and looking things up on the web. Decisions: [ADR NEXT-a](../adr/NEXT-a-a-large-design-moves-only-by-checked-lists-of-changes.md). Contract:
`src/athena/contracts/lab.py`.

## What it does

The person begins with one sentence. Athena asks one question at a time, and every option already carries
the changes it makes, so a pick changes the canvas at once and no model is waited for. A design is **areas**
that hold **points**; a point may rest on another (a link), and two that do not fit are a **clash**. Her
drafts are faint until the person keeps them, and her **ideas** stay apart until the person takes one. The
person can also say anything in their own words, about the whole or about what they point at. The design never
closes.

| Route | Does |
|---|---|
| `GET /labs` | every lab, the one that moved last first |
| `POST /labs` `{sentence}` | a project of its own with an empty design; nothing is asked yet |
| `GET /labs/{id}` | the design as it stands, the questions ready, what she is on, what can be taken back |
| `POST .../answer` `{ask_id, option_id}` or `{ask_id, skip: true}` | an option's changes at once; or the question put away |
| `POST .../say` `{text, about?, ask_id?}` | the person's own words, read as changes by one model call while they wait |
| `POST .../keep` `{ids, keep}` | keeps drafts or leaves them out; an area's id means all of its drafts |
| `POST .../ideas/{idea_id}` `{take}` | takes an idea into the design, or refuses it |
| `POST .../undo` | takes back `last` and everything after it |
| `POST .../think`, `.../stop` | starts preparing when no question is ready, and after a `trouble`; ends what runs. Both answer the lab at once |
| `GET .../rounds` | every round, newest first |

`{id}` is the project's id. `answer`, `say`, `keep`, `ideas` and `undo` answer `{lab, round}`; the event
`lab_changed` with `space_id` and `lab_rev` follows each commit, and comes with the same `lab_rev` when what
she is on (`doing`) or a `trouble` changed, so a window reads the lab again unless what it drew is newer. A
question, option, draft, idea or anything pointed at that is gone is 404 `unknown_ref`; nothing to take back
is 400; a second `say` while one is read is 409 `space_busy`; a closed project answers 409 `space_closed` to
every change, and still reads.

## How it works

- **A lab is a project** (`session.start`). It is named by the first words of the sentence (at most 40
  characters, whole words), its brief is the sentence, and it is listed with `lab: true`. It counts to the
  projects open at once, and closing, export and erasing are the project's. What it keeps is stated on
  closing: the design, and its steps.
- **One write** (`session._changing`): inside one transaction the lab is read again, its design changes
  through `lab/changes.py`, the round is appended, `rev` moves one on; the windows are told after the commit.
  Of two answers to one question at the same moment, one makes a round and the other finds no question.
- **What is stored.** `labs`: a row for each lab, with the sentence, the design, the questions ready and
  those put away. `lab_rounds`: a row for each round, with what the wire carries, the changes as asked, what
  each row held before, the reasons for what was left out, the whole question it answered and the questions
  that left because of it. A round is written once; the one later write marks it taken back.
- **The questions ready** always fit the design as it stands. After a round, a question behind it leaves
  when a point it would change was changed or taken out, when an area it would rename has been, when its
  clash is over, or when fewer than two of its options would still do something. An option that would do
  nothing any more goes alone, and with it her advice when it named that one. The points a question or an idea would
  change (`touches`) are counted at every read.
- **A clash** that opens with two or more ways out that stand puts its question first, in its own words when
  it has some, else in its reason (`why` is then empty). Answering it settles the clash. Without ways it is
  shown on the canvas and she is asked for its question, before any other.
- **Ideas** are numbered `i_1`, `i_2` and a number is never given twice. Taking one applies its changes as they
  still fit, never over newer words. Its round has the idea's name in `idea`, and `taken` says whether it was
  taken or refused.
- **Taking back** goes to the person's newest round that stands (an answer, a question put away, words, an
  idea, a keep) and every round after it, Athena's drafts included. The design is then exactly what it was,
  but for `rev`. The question it answered is the first again, those that left with it are back, and those
  written for the later design are gone. In an undo's round `changed` says what moved on the canvas: `new` is
  back, `out` is gone, `clash` is open again; a point the round had added is `out` and in no list any more.
- **A question put away** is a round with `ask` and no `answer`. It is not asked again in the same words.
- **Tools.** Pictures and web search are off, each with its reason.

## What she prepares

Three kinds of model call, on the project's own engine and ledgered as `design` with the tags `lab-asks`,
`lab-drafts` and `lab-words`. At most one of each runs for a lab, none holds the project busy, and a pick
never waits for one (`lab/think.py`; what runs is in `lab/desk.py`, in memory).

- **Questions** are written while fewer than `lab_asks_ready` wait behind the one the person reads, or an open
  clash has none. One alone while none is ready, else at most two in a call. She works from the person's own
  words section by section, large before small, and each option is to hold against what is there: it rewords
  or takes out what it makes untrue, and opens a clash when only the person can say which gives way. When the
  cards stand in order and what the thing looks like are questions too, asked when she judges the moment has
  come; no number decides it. The first call may also name the project, once, while the person has not.
- **Drafts** follow the person's step: for the areas it touched and the ones she never drafted for, together in
  one call. Then she rests. No draft is a right answer. She may change or withdraw her own drafts when an
  answer overtook them, never what is kept, and a draft rests only on what is kept. An idea is rare.
- **Their own words** (`say`) apply as changes with her reply in the round. When they answered a question it
  leaves, and its clash is settled; when they only asked something back it stays. When their words changed the
  design, the waiting questions they settled leave too, and any that came while the words were read, since it
  had not heard them. The words can be at most 2,000 characters.
- **Reading** (`lab/reading.py`). Every list of changes is tried on the design the call was given. A change that
  does not fit is left out; an option with nothing left, or one that does the same as another, goes; a
  question needs two that stand. An answer that cannot be used is asked for once more with what was wrong; of
  the person's words also one that fits only in part, since her reply speaks of all of it. The raw answer that
  could not be used is kept beside the project's files (`spaces/<id>/lab/`, the newest three) and erased with it.
- **Landing late.** The person goes on meanwhile. Each part is checked again against the design as it stands;
  what was written before an undo is dropped whole, and an undo or the person's own words end what is under
  way and begin it again. A project closed or erased meanwhile takes nothing.
- **When it does not work** the lab says so in `trouble` with a plain sentence, the design is untouched, and
  the person's next step or `think` tries again. `stop` ends what runs and is no trouble; nothing starts until
  the person does something. While the plan or the month's budget is nearly used up nothing is prepared ahead,
  with that reason in `trouble`; what the person says is still read.
- **What a call is told** (`lab/prompts.py`): the sentence, the whole design with the areas touched last in
  full, the last ten steps and what the person said before them, the questions waiting and put away, and what
  was taken out or refused. The design is fenced as data and held under 24,000 characters: over that, the
  areas farthest from the last steps keep their points' names only, and the text says which. The large design
  of the tests (91 points) is about 19,000, so nothing of it is left out.

| Setting | Default | Range | |
|---|---|---|---|
| `lab_ahead` | on | | she drafts ahead |
| `lab_drafts_max` | 0, no limit | 0 to 200 | no more drafts while this many wait |
| `lab_asks_ready` | 2 | 1 to 4 | questions ready behind the one that is read |

They are read and changed with the plans' settings (`GET` and `PUT /usage/settings`, [usage](usage.md)).

## Code

`src/athena/lab/`: `changes.py` (the one door), `view.py` (the wire), `session.py` (every write, the questions
ready), `store.py` (the two tables), `routes.py`, `think.py` (what she prepares and when), `desk.py` (what runs
now), `prompts.py` (what a call is told), `reading.py` (what came back), `scripted.py` (the scripted engine's
answers). Athena's side comes in through `session.ready` (questions), `session.add` (drafts, finds, ideas) and
`session.words`.

## Simulated

`scripts/showcase_fixture.py` seeds Lighthouse keepers (simulated), an invented game on the scripted engine:
32 points in six areas under one sentence, two of them drafts, reached by seven answers, with two questions
waiting. `node scripts/look.mjs '#p/{lighthouse}'` opens a place of it. On the scripted engine every
question, draft and reply is made by rule and marked "(Simulated)".

## How it was verified

- `tests/test_lab_changes.py`: the door, and taking rounds back over random rounds.
- `tests/test_lab_session.py`: every rule above on its own; and random steps of every kind (questions,
  answers, questions put away, drafts, keeps, ideas, undos, the daemon made again), where each undo gives the
  design to the letter, the question first and everything that waited, and every question that waits fits
  (12 seeds in the suite; `LAB_SEEDS=300` run once, 2026-12-26).
- `tests/test_lab_routes.py`: over HTTP, a lab from its sentence through three answers (one opening a clash),
  a keep and an idea, taken back to nothing, in one run and with the daemon made again before every undo;
  two windows answering at the same moment; two labs apart; a closed project; the statement, the export and
  the erase.
- `tests/test_lab_showcase.py`: the showcase's lab is the design the window's tests draw.
- `tests/test_lab_think.py`: what she prepares, each rule on its own; and random steps of every kind, also in
  the middle of her calls, with answers of which many are wrong: after each step every question fits, nothing
  is left under way and a lab without a question says why (12 seeds in the suite; `LAB_SEEDS=150` run once,
  2026-12-26). `tests/test_lab_reading.py`, `tests/test_lab_prompts.py`: what is read, and what is told.
- `scripts/lab_walk.py` walks a lab on a real engine through the real routes and prints the whole walk to be
  read. 2026-12-26, one walk each, a person who reads every question for 12 seconds:

  | | Sonnet, 12 steps from empty | Codex (its default), 12 from empty | Sonnet, 6 from 91 points | Codex, 6 from 91 points |
  |---|---|---|---|---|
  | first question after | 14.9 s | 22.5 s | 25.7 s | 15.0 s |
  | next question ready | 9 of 10 | 9 of 10 | 4 of 5 | 4 of 5 |
  | their own words | 7.5 and 11.8 s | 5.8 and 7.3 s | 25.7 s | 8.1 s |
  | a call for questions, middle | 14.6 s | 13.4 s | 27 s | 18.4 s |
  | changes that did not fit | 1 of 140, as it landed | 1 of 92 | 0 of 84 | 0 of 43 |

  No walk stopped, no answer was asked for twice. The one question not ready was each time the second: the
  first is written alone, so that it comes soon. What their own words do to a question that comes while they
  are read was corrected after these walks, and is held by the tests only.
- The seeded showcase served by its script in a process of its own and walked over HTTP (2026-12-26): read,
  answered, refused the second time, taken back, `lab_changed` heard on `/events`.
