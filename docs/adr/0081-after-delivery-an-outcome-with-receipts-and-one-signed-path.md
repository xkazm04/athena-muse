# 0081 - After delivery: an outcome with its receipts, and grow, reuse or close under one signature

Status: accepted
Date: 2026-12-21

## Context

The prototype's Develop phase shows what came of a delivered project, suggests grow, reuse or close
(FRAMEWORK §9), lets the person switch off what Athena should not carry forward, and asks for one
signature. The daemon has the pieces apart: a project's phase (`active`, `delivered`, `closed`), the
delivery review of what memory keeps (ADR 0058), what a closed project keeps (ADR 0049) and the
receipts of what was done (ADR 0041). It has no outcome, no playbook and no way to commit a path and
the memory calls together.

## Decision

1. **The outcome is facts with what backs them.** `GET /spaces/{id}/outcome` answers a headline, a
   sentence and at most four facts. Each fact cites the receipts behind it by id, or none when the
   project's records alone carry it; a value Athena estimated is marked and shown as "est.". The
   receipts it cites come with it. A showcase outcome is `simulated`.
2. **One view, three previews.** `GET /spaces/{id}/develop` answers Athena's suggestion and why (from
   how often the work recurs, unless the outcome says otherwise), why each path, a preview of each
   (grow: the timeline, what carries, the questions it will ask; reuse: the kit, the runs, what is
   left out; close: what stays, what is deleted, whose access ends, and the retention of ADR 0049),
   the signature for each, and What I'll remember (the review of ADR 0058).
3. **One signature, all or nothing.** `POST /spaces/{id}/develop` carries the path, the memory calls
   (the delivery review's `drop`, `core` and `revs`) and the view's `rev`. Any of it stale answers
   409 `review_stale` and nothing applies. Grow reopens the project and answers a build-up that asks
   only what changed (ADR 0080, `grows`); reuse saves a playbook; close closes the project as ADR
   0049 does, and revokes the sources' read access.
4. **A Reuse playbook carries the shape, never the person.** It keeps the parts, questions, gates,
   locks and the answers as option values. It never holds the project's records, files, memory,
   receipts, the person's notes on answers, the people in it or its history, and says what it left
   out in plain words. Playbooks are listed (`GET /reuse`), read, deleted, and started from
   (`POST /reuse/{id}/start`), which answers a build-up marked with the playbook it `reuses`. The
   wire says "reuse", not "playbooks", because chores already live under `/playbooks`.

## Consequences

- The develop track builds the five routes and takes them out of `routes_planned.py`; until then
  they answer 501 naming it.
- The outcome must never state a fact the receipts and records do not carry: a fact with neither is
  an estimate, and is labelled one.
- A playbook made from a project shared with other people (ADR 0066) holds nothing they wrote, since
  it holds no records or notes.
