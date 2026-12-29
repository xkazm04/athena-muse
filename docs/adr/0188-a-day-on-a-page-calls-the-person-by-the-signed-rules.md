# 0188 - A day on a project's page calls the person by the rules they signed

Status: accepted
Date: 2026-12-29

## Context

A project of its own kinds keeps days in its records: an exam, a deadline, whose turn it is. They stood on its page
alone. Whoever did not open the page missed them. Not every day is one to act on, though: "born on" and "bought on"
are days too, and the set has no word for the difference. Home must stay short: a page may hold forty days.

## Decision

1. **A rule over the signed set says which days call** (`own/calls.py`). A day calls when it was set ahead of itself
   and the set looks at it as a day (a list, a figure or what a passed day asks), when what comes again is due, and
   only what is the person's. What is done, retired, answered or somebody else's does not. No model is asked, and
   projects signed before today call too.
   A day that only Athena put there, and in whose row the person did nothing since, is nobody's word: it is told as
   hers on that day, and is never late, never asked about and never behind.
2. **One thing for a project and a day:** today, tomorrow, behind, so at most three. The first is named, the rest
   counted. Tomorrow is told from five in the afternoon; until then it stands with what comes.
3. **What is behind stands after every day that is there.** Up to three projects and five things stand by themselves;
   more is one thing that is gone through together. What lies behind for more than 28 days Home leaves to the page.
4. **A page that keeps something from somebody is told without a word of it.** Which record is the secret one is
   judged by a model on the page, so all of the page is sealed here. A `careful` field is opened, never answered.
5. **A press on Home is the page's own act** (`POST /spaces/{id}/page/act`), so it has the page's Undo. The daemon
   works out the row; the window sends it as it is.
6. **The way to the record:** the daemon is asked whether the page still holds it (`GET /home/there`), and the page is
   opened at it once for each press, by the way it already opens what was found on it.
7. **One voice.** The corner over a page reads the same rule as Home (`called.things`) and decides nothing itself. A day
   only she had in mind is not behind its day in any rule, in the frame or in the daemon ([the rules](../features/own-kinds.md#the-rules)),
   and the page's own code is not handed it; sums, counts of all and orders keep it. The corner stays folded where the
   page shows by itself what is due, and wherever it would lie over words of the page: the window names the records and
   the place, the frame answers yes or no. A habit she drafted is quiet after three turns nobody touched.
8. **A set can say it itself:** `begins` beside a rhythm names the day it counts from, `done` on a kind the field that says a
   thing is done. She writes them while the set is made and the person signs them on the paper. Sets without them are
   read as before.
9. **Nothing new makes a sound or a notice.** Her first word of the day and her nudge (ADR 0119) say that something has
   its day, name the project and nothing on its page, and only with check-ins on.

## Rejected

- **Only a mark Athena puts on a field when the set is built.** It needs calls to a model and a new signature, and every
  project there is would stay silent until then.
- **Every day field calls.** Over the 105 kept sets birthdays, days bought and days noted would call.
- **Saying nothing of what she drafted.** A plan is worth a word on its day. What may not be is that her own plan
  comes back as the person's debt: of 403 things behind in the kept sets, 262 were hers alone.
- **A line for each record.** The kept exam project alone would hang twenty red lines after two weeks away.
- **Sealing only the record that is the secret.** A wrong guess tells it, and that cannot be taken back.
- **A notification of its own.** The check-ins setting already says how often she may speak first.

## Consequences

- What a set signed before `begins` and `done` does not hold stays silent: which day a rhythm counts from while nobody
  noted it once, and whether a yes that stood there when the day was set means "done" or only "left out of the total".
  A guess would call for days nobody named and for what is done (figures in `docs/features/home.md`).
  `tests/test_own_calls_cases.py` pins which days of the kept sets call and which are known to be missed.
- What is behind in several projects is one thing on Home and counts once for each project, so that the rows still
  add up to the number she says.
- The list of projects takes one read more, 13 instead of 12, at any number of projects.
