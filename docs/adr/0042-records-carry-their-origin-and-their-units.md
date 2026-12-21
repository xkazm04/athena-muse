# 0042 - Records carry their origin and their units, and money never assumes a currency

Status: accepted; how money's digits are read amended by [0057](0057-money-reads-one-way-and-a-claim-stands-only-on-the-same-fact.md) on 2026-12-21 (one parser for records, the senses and the claim checker; `12,50` and `1.200` are refused, never guessed; `1.5k` is 1500; amounts kept before read back as they were)
Date: 2026-12-21

## Context

A project's records ([ADR 0018](0018-projects-keep-records-and-her-report-is-composed-from-a-closed-kit.md)) said who wrote a revision (`by`) but not where its facts came from. Three problems followed:

- A stat read from one analytics page and the same key read from another became two revisions of one record, and nothing said which source was right.
- A reading older than the one kept replaced it.
- Money had no currency. Record bodies held no money yet, and the senses' normaliser read every `$` as US dollars.

The target product asks to "extract typed fields with record ID, origin, timestamp and units", to "reject ambiguous currencies, stale evidence and duplicate IDs", and to "use code for totals". Old records must stay readable.

## Decision

1. **Origin is a column of the revision, not a field of the body.** `records.origin_kind` and `records.origin_ref` are added by migration. On the wire, `RecordItem.origin` is `{kind, ref}`.
   - The kinds are `connector`, `app`, `site`, `file`, `person` and `model`.
   - `ref` names the source: a connector's id, an app's id, a site's origin (`https://host`) or a file's id.
   - The body stays the business facts, so the validators, the key rules and the report's filters do not change. Where a fact came from is metadata of the revision, as `by` and `created` are.
   - A revision written before origins has none, and the key is omitted. It is never guessed.
2. **Every new revision has an origin.** The writer names it, or it follows from who wrote it: the person is `person`, Athena in conversation is `model`, and a routine is `site`. A routine names the site it last read (`RunContext.source`). A write by `daemon` must name its source.
3. **One named source per record.** A revision from a named source (connector, app, site or file, with a `ref`) is refused when two things are true:
   - the record's latest named source is a different one;
   - the body differs from the latest.

   Refusing in plain words is better than a silent new revision. The same facts from a second source agree and append nothing. The person, and the model in conversation, may revise any record. An unnamed source (`ref` empty) never collides.
4. **No stale evidence.** A kind with an as-of field (`kinds.AS_OF`: a thread's `last_at`) refuses a revision whose time is older than the latest. The person may still correct it. A stat's time is part of its key, so it needs no rule.
5. **Money is `{amount, currency}` with an ISO 4217 code**, read by one pure module, `athena/money.py`:
   - An ISO code, or a symbol that names one currency (`€`, `£`, `US$`, `C$`), is that currency. It must agree with the context.
   - `$`, `¥` and `kr` are refused unless the context names one of the currencies they may mean.
   - A bare number takes the context's currency, and is refused with none.

   The first money field is an agreement's optional `fee`.
6. **The senses' normaliser reads money in its field's currency.** A field named `<name>_<iso code>` declares its currency, so `$1,640.00` in `amount_due_usd` is 1640.0 as before. These are not read as money:
   - `€1,640.00` or `C$1,640.00` in that field;
   - `$` in a non-dollar field;
   - `money(value)` with no currency at all.

   Such a value is kept as printed and never agrees with a dollar amount.
7. **Units on quantities.** A stat may name its `unit`: a `QuantityUnit` (count, percent, seconds, minutes, hours, days, bytes) or a currency code. A stat value sent as money text takes its currency as its unit.
8. **The report adds one unit only.** `report.compute` keeps a figure's unit, which is a money field's currency or a stat's `unit`.
   - A sum or a series over figures in two units gives no value, never a mixed one.
   - A currency beside figures with no unit gives no value either.
   - A last reading names its own unit.
   - `BlockValue.unit` carries the unit. The rule is the pure `one_unit`.

## Consequences

- An extraction that guesses is refused at the door, in words the person can act on: "$ could be any of USD, CAD, ...; say which currency".
- A routine that reads the same record from a second site gets a refusal. The run counts it as refused, so the collision is visible rather than overwritten.
- `money()` in the senses needs its currency. A test that called it bare was updated, because the dollar default was the assumption being removed.
- **Known gaps:**
  - The desktop does not show `origin` or `unit` yet.
  - The composer is told about `unit` and `fee` through the catalog's field list. No block draws a currency symbol from `BlockValue.unit`.
  - Converting between currencies is not done, by design. Two currencies give no total.
