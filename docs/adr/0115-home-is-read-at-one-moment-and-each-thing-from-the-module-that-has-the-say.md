# 0115 - Home is read at one moment, and each thing from the module that has the say in it

Status: accepted
Date: 2026-12-27

## Context

Home has to say in one sentence what waits for the person, what happened since they were last here and what comes, for
every need and every project at once. Until now a page that wanted to know this asked several addresses one after the
other, each at a moment of its own, and counted for itself. Two numbers on one page could then disagree, and a page could
say something else about a project than the project's own page does. It also has to stay quick after three years, with
forty projects and a hundred thousand turns.

"What is new" has a second question in it: since when. The daemon does not know when somebody last looked at a window.

## Decision

1. **One address answers all of it at one moment:** `GET /home`. The short reads stand under the store's lock, so nothing
   the daemon writes falls between them.
2. **Home has no rule of its own about a single thing.** What waits is what `pending` says waits, a run that is due is what
   the routines say is due, a new find is what the project's row counts as new. Only how much was done on a day is counted
   here, because nobody else needs it, and its rule is written down with its reasons.
3. **It is a read and nothing else.** It marks nothing as seen, starts nothing and writes nothing.
4. **Since when is asked by the window** (`since` for what happened, `seen` for what is new). The person was here at a
   moment, and one moment is all that has to be kept; no mark is set on any record.
5. **What is new is counted here, in each project, listed or not** (`news`). It is only what is hers: nobody has to be
   told what they did themselves.
6. **The lists are short and the totals are whole.** 12 each, sorted here, and each kind has its turn. A number on Home is
   never the number of lines that happened to fit. What waits is counted for all and in each place (`waits_total`,
   `waits_in`), so no page adds it up for itself.
7. **A find waits on nobody.** It is told beside what waits (`finds`) and never counted with it, as on the project's own
   row. Counted there it was told twice, as new and as waiting, and Home said another number than every other page.
8. **The number of reads does not grow with the projects.** A test holds it, with the indexes that make it so.
9. **What waits has a written order and no score.** What is late, what may have happened, what waits for a yes, her
   questions, what stands still: five places that take turns, each with what waits longest. A person can say why something
   is first, and nothing is hidden by many of another kind.
10. **A thing says what it needs to be understood without opening it.** What came of it, in its own words (`came`), and of what
    has a day who waits for whom (`owed`). "Answered: a question" and "Overdue: the second chapter" were true and said
    nothing.

## Consequences

- Measured on 27 December 2026 on one Windows computer (ARM64): 22.6 ms in the median for forty projects and 100,034 turns
  ([Home](../features/home.md#what-it-costs)).
- Four indexes are kept for it. They cost a turn 0.05 ms and a record 0.25 ms when it is written.
- A person with two paired computers has a last visit on each of them, so something they saw on one is still new on the
  other. Telling the other one would mean that when somebody looks at a screen travels between computers; that is not
  worth it for this.
- Whoever adds something that can wait, happen or come adds it to the module that has the say, and Home tells it.
- How an answer begins is read again with every read, of at most its first 2,000 characters; it is kept nowhere. The name of
  the newest find is kept with the run that found it, so runs from before this decision have none.
- Rejected: a number for how urgent something is (nobody could say why one thing stands before another, and it would be tuned
  for ever); a mark "seen" on every record (a write for every look, and a second truth beside the time); one address for
  each part (several moments on one page); a count in the window (it knows only the 12 it was sent).
