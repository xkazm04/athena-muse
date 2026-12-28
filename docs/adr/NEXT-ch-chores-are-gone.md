# NEXT-ch - Chores are gone, and what she does on her own stands with the projects

Status: accepted
Date: 2026-12-28

## Context

A chore was a folder of data under `playbooks/`: a task described once, with an invented world to practise it in, an answer
key and a bench that scored it ([0005](0005-chores-are-data-rehearsed-on-a-bench.md)). A person could write their own in
conversation ([0007](0007-a-chore-is-written-in-conversation-and-tested-against-the-users-expectations.md)).

- Nobody could start one. The stage that drew a draft left with the older shell (ADR 0099), so the window showed a library
  of four chores to read and none to run.
- The readers of paper, calls and video knew one invented world by heart: their fixtures were written for it.
- About 31,000 lines, most of them invented data, were kept building, typed and tested for that.
- The page of chores was also the only place that showed what Athena does on her own in every project.

## Decision

1. **Chores leave whole**: `src/athena/{chores,drafts,senses,bench}`, `playbooks/`, their routes, their pages, and the branch
   of a turn that acted in a practice app (`portal_read`, `portal_act`).
2. **Projects take their place.** A piece of work is described in one sentence, drawn as a plan with the person and signed:
   the build-up. Recipes in words may follow, if a test shows they help; nothing of them is built here.
3. **What she does on her own, in all projects, stands on the list of projects**: what runs, in which project, when it runs
   next and what one run may spend; the row opens the project. `#chores` and every address under it lead there.
4. **The shared part stays**, now used by the twins, Think lab and every call of a model: the design conversation
   (`sketching/`) and reading one JSON answer (`calls.py`). What only chores set in it went too: the cap on her guesses and
   the memory of guesses the person rubbed out.
5. **Old data opens.** The tables `drafts` and `page_reads` stay: an old draft is listed by what a project keeps, exported and
   erased with it. `chores/<id>/` in a data folder is read by nothing and deleted by nothing. An old `portal_act` card is
   shown by its title, cannot be signed and can be declined.

## Consequences

What is lost, all of it in git at `ff2050ee` (for the page: `git show ff2050ee:docs/features/chore-onboarding.md`):

- Reading paper, calls and video into rows that each name their source.
- Four invented worlds with known right answers.
- Writing an automation in conversation, seeing it act on practice data and grading it against one's own answers.
- Background jobs a person can follow, leave and stop.
- Signing in to a site once and having it trusted from then on. A site is now trusted by a signed card for a schedule that
  reads it, and as long as one does, or by being an app on this computer. A twin's business mail needs its mailbox among
  the project's sites, and nothing in the window puts it there except such a schedule.

The bench's results, each one run on Claude Code with Sonnet on the evening of 27 October 2026, on invented data, none on Muse:

| Chore | Found | False claims | Cost (est.) |
| --- | --- | --- | --- |
| A pile of medical paper | 9 of 9 | 0 | $1.01 |
| A parent's care circle | 6 of 6 | 1 | $0.54 |
| Appeal of an insurer's denial | 2 of 3 | 0 | $0.91 |
| A kitchen renovation held to its walks | 7 of 9 | 2 | $0.41 |

**A rule worth keeping: read a paper twice, and ask only where the two readings differ.** It was never tried on a real reader,
and in the fixtures one field of 98 was wrong in both readings, so agreement is not proof. Measure it on real papers before
anyone builds it again.

What still holds of the earlier records: 0005's point 6 (the engine is chosen per run); 0007's rules for shaping, through
0010 and the twins; 0010's machinery; 0014's points 1, 5 and 6; 0020's limits of a call, its keeping of unusable answers and
its rule for JSON in a fence.
