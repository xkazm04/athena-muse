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
  - The digits read one way or are refused ([ADR 0057](../adr/0057-money-reads-one-way-and-a-claim-stands-only-on-the-same-fact.md)): `1,200.50` and `1.200,50` are both 1200.50, `€1.5k` is 1500, and `12,50` or `1.200` is refused with both readings named. A fee kept before reads back as it was.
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
  - `tests/test_money.py`: the one parser's table of notations, in prose and as single values.
  - `tests/test_routines_context.py`: a routine's origin is the site it read.
  - `tests/test_senses_rules.py`: money in its field's currency.

## Requests and promises

Two kinds any project may keep, beside the music catalog:

- **`request`**: someone asked for something. It holds `asked_by`, `what`, `received_at`, `status` (open, done or declined), and optionally `due`, `thread_key` and `note`.
- **`commitment`**: someone promised something. It holds `promised_by`, `promised_to`, `what`, `made_at`, `status` (open, kept or released), `source` (where it was promised), and optionally `due` and `note`.

Keys and writing:

- Both are keyed like a conversation: by the short name the writer gives (`key`), else by who asked or promised, when and what (`<asked_by>@<received_at>@<what>`, `<promised_by>@<made_at>@<what>`; see [what makes one record one](#what-makes-one-record-one)). A status change is a new revision of the same key.
- Athena in conversation files a card for either kind; the person's signature keeps it.

**Overdue is computed, never kept.**

- `report/compute.py` has three pure functions of a body and a time passed in: `overdue`, `days_overdue` and `due_by`.
  - One is overdue while its status is `open` and its due time has passed.
  - A due date without a time is due by the end of the person's own day ([the person's day](#the-persons-day)).
  - `days_overdue` is the days of the person's calendar since the due day.
- `computed()` gives them to the report as read-time fields (the kind catalog's `computed`):
  - a block may filter on `{"overdue": true}`;
  - a block may add `days_overdue`, in days (`BlockValue.unit` is `days`);
  - a list cannot show them, and they never enter a body.
- `value(..., now)` takes the time. Without one it reads `clock.now()`.
- **Times are instants** ([ADR 0061](../adr/0061-complete-records-and-fast-lists.md)). A record's times are compared as the instant they name (`records.kinds.instant`): `10:00+02:00` comes before `09:30Z` in a last reading, a series, the conversations and pending's overdue items. A time is kept only from 0001-01-02 to 9999-12-30 (UTC), where the overdue arithmetic cannot overflow: `9999-12-31` is refused in words, and one kept before reads as no due date. `tests/test_records_instants.py` covers the order everywhere, the edges of the range, the refusals and a due date kept before the rule.
- The default layout of a project keeping either kind counts those overdue ("Requests overdue", "Promises overdue") beside the plain count.

**Tests:** `tests/test_records_requests.py` covers the rule at the edges, the keys, the refusals, a signed promise, the report's counts and days at two times, the validator's rules for computed fields, and the default layout.

## A calendar and notes

Decision: [ADR 0070](../adr/0070-two-copies-say-what-they-have.md). Any project may keep three more kinds:

- **`event`**: something that happens. It holds `title`, `starts_at`, `status` (planned, confirmed or cancelled), and optionally `ends_at`, `place`, `note` and `files`.
- **`rsvp`**: one person's answer to one event: `event_key`, `answer` (yes, no or maybe), and optionally `note`. In a shared project each person has their own.
- **`note`**: words kept for the project: `title`, `text`, and optionally `tags`, `url` and `files`. A schedule's find may also hold `figure`, the one figure the person asked about as its page writes it, and `figure_was`, what it was before it last changed ([standing.md](standing.md)).

**The person writes records themselves.** `POST /spaces/{id}/records` puts one, and `DELETE /records/{id}` removes one with every revision of it. In a shared project a removal goes from everyone's copy ([People](people.md)). A signed card still keeps what Athena proposes.

**Tests:** `tests/test_records_kinds.py` (each kind's rules), `tests/test_contract_records.py` (both sides of the wire), `tests/test_people_streams.py` (shared).

## Every record, not the first page

Decision: [ADR 0061](../adr/0061-complete-records-and-fast-lists.md).

- **What it does.** A list on the wire answers at most `RECORDS_PAGE_MAX` (500) records. What the daemon computes reads every key: what waits on the person, the report's figures and forgetting a source. 501 overdue requests count as 501, and a report part that still reads one older record from someone else stays when a source is forgotten.
- **Code.** `Records.every` (no page) beside `Records.latest` (one page) in `src/athena/records/store.py`; `report/compute.matching` and `pending.gather` read `every`.
- **Tests.** `tests/test_records_complete.py`: 501 overdue requests in pending, on the project's summary and in a report count, while the wire still answers 500; forgetting a source with its 500 newest records keeps a part that reads one older record from the person.

## What makes one record one

Decision (ADR NEXT-q): **a record is known by what tells it from another**, so two facts never overwrite each other.

- **Readings.** A stat is keyed by metric, time and, when it names one, its subject (`rent@<time>@flat a`; spaces folded, case dropped). With no subject the key is `<metric>@<measured_at>`, as before. Three rents for three flats on one day are three records, each counted and drawn, and two sources conflict only over the same subject.
- **Requests and promises** with no key of their own add their `what`: two by one person at one time that say different things are two. One reworded without its key is a second one, so the model is told to revise by the key `record_list` shows. A key too long to keep is cut and ends in a digest of the whole.
- **Nothing kept is rewritten.** A record kept under the older key that is about the same subject (or says the same `what`) goes on being revised where it is (`records.kinds.older_key`, `Records.prepare`). A card filed before this still signs onto the record it was filed for; a reading's card now keeps that key (`args.filed`).
- **Shared projects** use the same keys. A reading already held keeps its place on the other side even when its subject changes (`people/apply.py`). An older version on the other side disagrees: it still keys a reading by metric and time, so two subjects overwrite each other there, and what it sends for a second subject arrives here as a change to the one record it kept.
- **The model** is told to name `subject` whenever there can be more than one. A put that leaves it out is a reading of no subject, not of the one named before.
- **Tests.** `tests/test_records_keys.py`: three rents, the unchanged key, long keys, two requests and two promises, the older key on one computer and between two, no field carried across subjects, sources, both kinds of waiting card.

## The person's day

Decision (ADR NEXT-r): **what is due is read in the person's own zone**, this computer's, in one place (`report/compute.py`: `ZONE`, `due_by`, `local_day`).

- A due date with no time holds through the end of that day, across a change of the clocks too. A due time that names no zone is local, as the window shows it. One that names its zone is that instant.
- `days_overdue` is the difference of the two calendar days: 0 later the same day for a due time, 1 the day after. A date is never 0 days overdue.
- Only due dates: a record's other times are compared as before, with no zone read as UTC (ADR 0061). Pending and "since you looked" use the same `due_by`.
- **The window's counts follow the clock.** The projects' waiting counts and the open report are read again when the local day turns and when the person comes back to the window, never while it is hidden (`main/store.ts`). `records_changed` reads the counts again too.
- **Tests.** `tests/test_report_due.py` sets each zone itself (Prague, Dubai, New York, the days the clocks move); `main/store.test.ts` covers the day turning and coming back.

## Signing keeps newer changes

Decision (ADR NEXT-D): **a signed card changes only what it showed as changing.**

- **A record card.** It keeps the fields it would change and what each was when filed (`args.named`). A field the model only repeated is not one of them. Signing lays those fields over the record as it is at signing; every other field stays as it is now.
- **Changed since.** A field the card would change that is now neither what it was nor what is proposed refuses the signature, as does a record removed since. Nothing is written. The card waits again with what is there now (`args.named`, `args.moved`), and the next signature is made against that; if it moves again, it is refused again.
- **A proposed brief** follows the same rule with the brief it was filed over (`args.was`, `src/athena/briefs.py`).
- **Cards filed before this.** A record card's changes are read from the record's revisions: where its body differs from the last revision written before the card (one written in the same second counts as newer). A record removed before the upgrade left no revisions, so such a card writes it again. A brief card has no old brief, so any change to the project after the card was filed refuses it once.
- **On the sheet.** Each field is named in words with what it was and what is proposed; after a refusal, what it is now. Nothing of the card's own bookkeeping is listed.
- **Its title** names a status or a date only when signing sets it. Her window's card (`ui/CardView.tsx`) says the same two things in English: what is there now after a refusal, and that a card may already have run.
- **Tests.** `tests/test_records_actions.py`, `tests/test_briefs.py`, and the sheet in `apps/desktop/src/lumen/shell/shell.test.tsx`.

## Open

- The older pages show neither origin nor unit. Lumen's Use workspace shows both, and money in its currency, from a figure down to each revision ([lumen-use.md](lumen-use.md)).
- No routine finds requests or promises yet: the inbox could file them as cards.
- The routines' own reads (outreach, inbox, watch) and a twin's choice of the track a comment goes under read every record (`Records.every`), as pending, the report and forgetting a source do (ADR 0061).
