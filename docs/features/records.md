# Records - what a project keeps, and how the windows hear of it

Built across business Phases 1 and 2 ([ADR 0018](../adr/0018-projects-keep-records-and-her-report-is-composed-from-a-closed-kit.md)); the design is in [concepts/business-channel](../concepts/business-channel/README.md). This page holds what was added after.

## The windows hear when records change

- **What it does.** Every revision appended to a project's records publishes one `records_changed` event: `space_id`, the `kinds` written, and how many `revisions`. A put that appends nothing (the same body) publishes nothing.
- **Batches.** A routine's run is one batch. However many records it keeps, it publishes once per project when the run ends, even when the run stops on an error, because what it appended stays. A batch inside a batch joins the outer one.
- **The desktop.** The open project's report reads itself again on `records_changed` for that project, as it does on `report`. Its figures are computed on read.
- **Code.** `Records.batch()` and `_appended` in `src/athena/records/store.py`. The routine host opens the batch. The event type is in `AppEventType` and `AppEvent` (`kinds`, `revisions`) on both sides of the wire.
- **Tests.** `tests/test_records_events.py` covers:
  - one event per put, and none for an unchanged put;
  - a verdict;
  - a batch across two projects, and a nested batch;
  - a batch that raises;
  - a routine's run that keeps three and publishes once.

  The desktop's `main/report/report.test.tsx` checks that the open report follows the event and that another project's event changes nothing.
