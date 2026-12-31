# 0050 - Late results are refused by turn order and project revision, and a draft is kept per project

Status: accepted; superseded in part by ADR NEXT-us (the window's rule and the draft kept by the daemon)
Date: 2026-12-21

## Context

The target product asks that results land in place: a reply streams its parts where they belong, an open report updates as answers arrive, and switching projects keeps each project's draft and selection.

Before this:

- A turn's stream named its turn only on `start` and `done`. A window that had moved on (a new turn, another project) could not tell an event of the old turn from one of the new.
- `records_changed` and `report` said only which project changed. A window that read the report twice (once on a records event, once on a report event) drew whichever answer arrived last, even when it was the older read.
- Report parts shown in a reply froze their figures with no way to say how old they were.
- Both windows kept one composer draft for every project, so switching projects carried the words across or lost them.

## Decision

1. **A turn's stream is numbered.** Every event of a turn (chat, design and setup turns) carries the turn's `turn_id` and `seq`: 1 for `start`, one more for each event after it. The daemon stamps the stream in one place (`regions.stamp`, around `run_turn` and the setup turn). A window drawing turn T applies an event only when it belongs to T and its `seq` is above the last one it applied (`regions.turn_late`); a `start` always begins a turn.
2. **A project has one revision.** `spaces.rev` grows by one whenever something a project's regions show changes: each `records_changed` telling (a put, or a batch's end) and each arrangement of the report (a compose or a pin change). One counter per project, not one per region, so a report read after a records change is comparable with the records event that caused it. It is kept in the store, so a restart never goes back, and goes with the project.
3. **Every result that changes or reads a region carries the revision.**
   - Events: `records_changed` and `report` carry `region` (`records` or `report`) and `region_rev`, the revision after the change.
   - Reads: `RecordList` (the project's records) and `ReportView` carry `region_rev`, read before the rows are, so a read never claims a newer revision than what it holds.
   - Report parts in a reply (`blocks`) carry `region: "records"` and the revision their figures were counted at. They belong to their turn and are never refused; a newer revision drawn since tells the window the figures have aged.
4. **One rule for the window** (`regions.late`, mirrored in `apps/desktop/src/lib/regions.ts`): per project and region, keep the revision drawn last, and refuse a result older than it. The same revision again may be drawn.
5. **The composer's draft lives in the daemon, per project.** `GET /spaces/{id}/draft` answers `ComposerDraft` (`text`, `selection`, `updated`); `POST` replaces what it names and keeps what it leaves out. Core's is under `core`.
   - Bounded and refused, never cut: the words are one message at most (`TEXT_MAX`); the selection at most `SELECTION_MAX` references of `SELECTION_REF_MAX` characters, kept in order without repeats. A reference is opaque to the daemon.
   - No words and nothing selected is no draft: the row goes.
   - A closed project keeps no new draft, but its draft can be read and cleared.
   - The row (`composer_drafts`) is erased with the project and carried in an export.

## Consequences

- A window can drop an event of a turn it left and a read older than one it drew, by comparing numbers alone.
- The revision only says that something changed, not what changed; the window still reads the region again.
- A turn's events are a little longer on the wire. Tests that compared whole events now name the stamp.
- **Known gaps:**
  - A card filed or decided does not move the revision, though the report's cards part shows waiting cards.
  - The desktop's stores do not use the rule or the draft route yet; the helper and the route are ready.
  - No event tells another window that a draft changed.
