# ADR NEXT-us: What nobody used is gone

Status: accepted
Date: 2026-12-31

## Context

A list of what is built and used by nobody was made on 31 December 2026, and the owner decided each entry. Every one was
looked up again in the code before it went (window, daemon, scripts, tests, what outside programs are offered).

## Decision

1. **Three settings of a page** are gone: *Try a new page out before you get it*, *Say on a page what matters today* and
   *Read a page again after a day you wrote on it*. Nothing read them, and the steps they named were never written. The two
   limits of making an Athena of one's own were already in no list while `MAKING_OPEN` is off, and stay so.
2. **What a connected app may see of a report** is no choice any more. No window ever offered it. An app that may read a
   project's reports gets the whole report, one that may not gets nothing, as it was with nothing chosen. A narrower choice
   that a program wrote through the route is not read any more.
3. **One place each.** What she calls the person, her style and whether she speaks first are changed on Athena's page alone,
   which gained the ready styles, what each way of speaking first means, and where the name goes. Settings has one row that leads
   there, found by the same everyday words. An account is connected with one form, in Settings and in a twin's setup.
4. **Code nothing used** is gone. No window called it; what a script or a test asked is asked of the code directly.
   - Home's answer: the days of work with their first words, the news, the first project, and the totals of what is done and what
     is next.
   - A second reading of a picture, to compare: it was switched off.
   - What a reused report layout would have saved: route, command and code. `replay/` stays.
   - Unsent words kept by the daemon, and the rule for late results that was written twice and used by no page.
   - A lease for a program that is neither her turn nor a connected agent (`POST /mcp/lease` and its list): every project's
     agents are connected by the person, listed and ended there.
   - The routes `/devices/setup/conversation`, `/engine/probe`, `/spaces/{id}/review`, `/overview`, `/kinds`,
     `/report/rejections`, `/export/layouts`, `/partner` and `/categories`. The review itself stays: it is read and signed at
     `/develop`.
   - `lib/regions.ts`, `pages/Under.tsx`, `scripts/papers_twice.py`.

## Consequences

- Nothing of a person's is deleted: a stored value, column or table that lost its reader stays where it is, unread.
