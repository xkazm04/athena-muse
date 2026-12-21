# 0094 - After delivery is computed from what the project holds, and a playbook starts a new project

Status: accepted
Date: 2026-12-21

## Context

ADR 0081 named the routes after delivery: the outcome, the develop view and its one signature, and the
Reuse playbooks. It left open how each is computed, what closing removes, how a run starts from a
playbook before build-ups can be marked with one (ADR 0080's engine is another track's), and where the
suggestion comes from for a project that was never built up.

## Decision

1. **The outcome is counted, never written.** `src/athena/develop/outcome.py` builds at most four facts,
   in order, from what the project holds: the first figure of its report, counted from its records (the
   headline when there is one, its basis leading the sentence, so the band never says it twice); what
   was done on the person's behalf (receipts by outcome); what they decided (signature cards, with the
   receipts of what ran); the time from the project's start to its last receipt (measured); Athena's
   model calls and their summed latency (the ledger, measured); what it cost (the ledger, est. when the
   ledger says so); the records kept. A fact the project cannot back is left out, and `missing` says in
   plain words what is not there (no receipts, no signed decisions, no report, no model calls; a scripted
   engine marks the outcome `simulated` and says so). Every fact has its `basis`. The develop
   signatures' own receipts are not counted.
2. **The suggestion says what it read.** A project built up follows its build-up's answer about after
   delivery (`basis: "buildup"`, read through `develop/workspace.py`, a seam the build-up engine fills
   with `workspace.use`). Any other reads its history (`basis: "history"`): started from a playbook →
   reuse; a routine on or a twin live → grow; else close. Either way, something still waiting on the
   person (a card, an action that may have gone, a promise past due) makes it grow, and says so.
3. **`rev` is a digest of what the signature shows**: the review's revisions, the signatures, what
   closing removes and revokes, the playbook's kit. The signature is checked and applied in one
   transaction; a `rev` that no longer matches answers 409 `review_stale` with the review as it stands,
   and nothing changes. The memory calls apply as the delivery review's (ADR 0058).
4. **Grow reopens; the window starts the next build-up.** The signature sets the project active again.
   The next build-up is started by the window through `POST /buildups` with `grows`, so build-ups keep
   one door; while that route answers 501 the window shows the step as planned.
5. **Closing removes copies and caches and ends access**, in the signature's transaction after the phase
   is closed: record revisions copied from outside (connector, app, site origins) through the report's
   forget (ADR 0045), the pages her browser read, the twin's example drafts and previews, and the sites
   on her browser's list. After commit, what ran stops as ADR 0049 closes it, and the apps the project
   used are removed with their tokens. Its cards, receipts, files, its own records and the memories kept
   stay until it is erased. The outcome as it stood is kept with it (`develop_state`), so a closed
   project shows what was signed, with what its closing kept, removed and revoked as it was then.
6. **A playbook keeps the shape, built from the project**: from a build-up's workspace spec when there
   is one (its parts without their state, its questions without their material, its gates and locks,
   the answers as option values without notes or payloads), else from history (the kinds of source
   it read, a panel per report part named from its binding, never its title, its outputs, the gated
   actions it used). It keeps the record kinds and spending limits, and never a record, file, memory,
   receipt, person or the project's id; `left_out` says what it left in counts. A test seeds names,
   addresses, a phone number and a file name, and finds none in the playbook.
7. **Reuse saves the playbook and archives the project** (closing, as 5).
8. **Starting from a playbook makes a new project from its shape** (`ReuseStarted {space, playbook}`):
   named from the sentence given, else the playbook's, with its record kinds and limits and no access.
   The simplest honest route until build-ups can be marked with the playbook they reuse: nothing is
   connected without the person, and the project's develop view reads that it started from a playbook.
   When the build-up engine supports `reuses`, start answers a build-up as ADR 0081 says.
9. **Reuse's bars**: this run, measured from the project's start to its last receipt; the next run, est.,
   its time from first to last receipt plus its setting up scaled to the share of questions the playbook
   leaves open. Without a build-up's plan that share is unknown, the setting up is left out, and the
   basis says so. No receipt, no bars, and `missing` says why.

## Consequences

- Contract additions in the develop section (Python and TypeScript together): `basis` and `missing`
  on the outcome and the view, `signed` on the view, `kinds` and `caps` on a playbook, `basis` on a run,
  and `ReuseStarted`.
- Two tables: `develop_state` (per project, erased with it) and `reuse_playbooks` (outlive the project
  they came from). Both are carried in an export.
- Closing through `POST /spaces/{id}/phase` still keeps every row until erase; only the develop
  signature removes copies and caches.
- The build-up engine must call `develop.workspace.use` with its readers for the build-up basis to show.
- Lumen's Develop stage reads these routes. Its "four weeks later" jump is a showcase's: it plays only
  where the outcome is simulated (a scripted engine), once per project, never under calm motion.
