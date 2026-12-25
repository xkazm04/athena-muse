# Think lab - something large, designed from an empty page

Built 2026-12-26: the design, its rounds and every route that needs no model. Not built yet: Athena
preparing questions and drafts by herself, and the person's own words (`say` answers 501). Until then a lab
has no question of its own; the showcase holds one with questions waiting. Decisions:
[ADR NEXT-a](../adr/NEXT-a-a-large-design-moves-only-by-checked-lists-of-changes.md). Contract:
`src/athena/contracts/lab.py`.

## What it does

The person begins with one sentence. Athena asks one question at a time, and every option already carries
the changes it makes, so a pick changes the canvas at once and no model is waited for. A design is **areas**
that hold **points**; a point may rest on another (a link), and two that do not fit are a **clash**. Her
drafts are faint until the person keeps them, and her **ideas** stay apart until the person takes one. The
design never closes.

| Route | Does |
|---|---|
| `GET /labs` | every lab, the one that moved last first |
| `POST /labs` `{sentence}` | a project of its own with an empty design; nothing is asked yet |
| `GET /labs/{id}` | the design as it stands, the questions ready, what she is on, what can be taken back |
| `POST .../answer` `{ask_id, option_id}` or `{ask_id, skip: true}` | an option's changes at once; or the question put away |
| `POST .../say` `{text, about?, ask_id?}` | the person's own words (planned) |
| `POST .../keep` `{ids, keep}` | keeps drafts or leaves them out; an area's id means all of its drafts |
| `POST .../ideas/{idea_id}` `{take}` | takes an idea into the design, or refuses it |
| `POST .../undo` | takes back `last` and everything after it |
| `POST .../think`, `.../stop` | starts preparing, ends it; both answer the lab (they do nothing yet) |
| `GET .../rounds` | every round, newest first |

`{id}` is the project's id. `answer`, `keep`, `ideas` and `undo` answer `{lab, round}`; the event
`lab_changed` with `space_id` and `lab_rev` follows each commit, and a window reads the lab again unless what
it drew is newer. A question, option, draft or idea that is gone is 404 `unknown_ref`; nothing to take back
is 400; a closed project answers 409 `space_closed` to every change, and still reads.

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
  shown on the canvas and no question comes yet.
- **Ideas** are numbered `i_1`, `i_2` and a number is never given twice. Taking one applies its changes as they
  still fit, never over newer words. The round's `answer` is the idea's name.
- **Taking back** goes to the person's newest round that stands (an answer, a question put away, words, an
  idea, a keep) and every round after it, Athena's drafts included. The design is then exactly what it was,
  but for `rev`. The question it answered is the first again, those that left with it are back, and those
  written for the later design are gone. In an undo's round `changed` says what moved on the canvas: `new` is
  back, `out` is gone, `clash` is open again; a point the round had added is `out` and in no list any more.
- **A question put away** is a round with `ask` and no `answer`. It is not asked again in the same words.
- **Tools.** Pictures and web search are off, each with its reason.

## Code

`src/athena/lab/`: `changes.py` (the one door), `view.py` (the wire), `session.py` (every write, the questions
ready), `store.py` (the two tables), `routes.py`, `think.py` (the door for what she prepares, empty). Athena's
side comes in through `session.ready` (questions) and `session.add` (drafts, finds, ideas).

## Simulated

`scripts/showcase_fixture.py` seeds Lighthouse keepers (simulated), an invented game on the scripted engine:
32 points in six areas under one sentence, two of them drafts, reached by seven answers, with two questions
waiting. `node scripts/look.mjs '#p/{lighthouse}'` opens a place of it.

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
- The seeded showcase served by its script in a process of its own and walked over HTTP (2026-12-26): read,
  answered, refused the second time, taken back, `lab_changed` heard on `/events`.
