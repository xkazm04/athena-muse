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

## Records carry their origin and their units

Decision: [ADR 0042](../adr/0042-records-carry-their-origin-and-their-units.md).

- **Origin.** Every new revision says where its facts came from: `origin: {kind, ref}`. The kind is connector, app, site, file, person or model. The ref is the source's identity: a site's origin, a connector's or app's id, a file's id.
  - A routine names the site it last read.
  - The person and Athena in conversation are `person` and `model`.
  - Revisions from before origins have none, and read back unchanged.
- **One source per record.** A record whose latest named source is one site cannot be revised by another site with different facts. That put is refused in plain words. The same facts from a second source append nothing. The person and the model may always revise.
- **No stale evidence.** A thread older than the one kept (`last_at`) is refused, except from the person.
- **Money.**
  - An agreement's `fee` is `{amount, currency}`, read from `{amount, currency}` or from text like `€50`, `1 200 GBP` or `US$ 40`.
  - `$` alone, or a bare number, is refused ("could be any of USD, CAD, ...; say which currency").
  - The senses' normaliser reads money in its field's currency (`..._usd`, `..._eur`) and never assumes dollars without one.
- **Units.** A stat may name its `unit` (count, percent, seconds, minutes, hours, days, bytes, or a currency code). Money text as a stat's value brings its currency as the unit.
- **The report adds one unit only.** A sum or series over two units, or over money beside unit-less figures, has no value. A value names its unit (`BlockValue.unit`).
- **Code.**
  - `src/athena/money.py`.
  - `records/kinds.py` (`_money`, `_unit`, `AS_OF`).
  - `records/store.py` (`origin_for`, `_admit`).
  - `report/compute.py` (`figure`, `one_unit`).
  - `senses/normalise.py`.
  - `routines/context.py` (`source`).
- **Tests.**
  - `tests/test_records_origin.py`: origins, two sources, stale evidence, money accepted and refused, units, the report's one-unit rule, and an older database read back.
  - `tests/test_routines_context.py`: a routine's origin is the site it read.
  - `tests/test_senses_rules.py`: money in its field's currency.

## Open

- The desktop shows neither origin nor unit yet. No block draws a currency from `BlockValue.unit`.
