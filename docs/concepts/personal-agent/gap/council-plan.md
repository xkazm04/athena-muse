# Council plan: harden the overnight backend, 21 Dec

Source: two independent read-only reviews of `4244482..f1ec440` against one brief, plus a merge of
their findings. The council was Fable 5.2 (effort xhigh) and Astra 6.3 (`gpt-6.3-astra`, effort
xhigh, through the Codex CLI in a read-only sandbox). Neither reviewer saw the other's work.

The reviewers reported 44 defects between them and 46 upgrade proposals. This page keeps:
- every finding both reviewers made;
- every finding one reviewer reproduced and the other did not contradict.

Spot checks in this session confirmed four findings:
- a signed card is approved before it runs (read);
- a no-op edit loses the deletion marker (reproduced);
- `1.5k` reads as 15000 (reproduced);
- an unknown stored engine id falls back to the default (read).

## Status, 21 Dec (end of day)

Both waves are built and merged on the local `day/integration` branch, which is not pushed. The
combined branch's last gate run:
- 2394 Python tests passed, 2 skipped;
- 784 desktop tests passed on each of three runs;
- ruff, mypy, typecheck, lint, the docs gate and the twin fixture check all clean.

Every fix was reproduced by a failing test before its code changed. A claim that did not reproduce
changed no code.

| Track | ADR | Commits | Not reproduced | Left open (the feature page lists the rest) |
|---|---|---|---|---|
| S | 0056 | 6 | none | No window shows `interrupted` or `resend`. A real account has not confirmed that Gmail keeps a set Message-ID. Startup checks are local; Gmail is read at the next signature or on waking |
| C | 0057 | 4 | none | "Refunds? No." still backs a refund. Agreement in other words is not seen. Amounts in words are not read |
| M | 0058 | 4 | Fable D6, first half: an hourly sweep already runs (a sweep on waking was added anyway) | No sequence model-check test. Words deleted before this change may sit in free pages until a VACUUM |
| E | 0059 | 4 | "The client follows redirects": httpx follows none by default (a 3xx read as an empty reply did reproduce) | DPAPI and the file seal read an undecryptable blob as no value. No desktop field for the Anthropic key |
| P | 0060 | 4 | none | A tool call already past the dispatch check when an erase commits can finish its write. Routines and missions keep their own phase checks |
| H | none | 4 | The suspected cause of the peer flake. The real cause was the peer listener refusing before it read the body (before the fix, 5–8 failures in 200 runs per test; after it, 0 in 600) | The other `*_fixture.py` and `*_seam.py` scripts lack the loopback pair |
| R | 0061 | 5 | Astra D16, first half: S's settle receipt had already closed it | Routines and `twins/web.py` still read only the newest 500 records. A project's own view loads every waiting card |
| $ | 0062 | 4 + 1 | none | Money is a float in USD. The costs page does not yet explain estimate-only rows. The Muse API's usage without counts was fixed at merge (`fix(engine)`) |
| B | 0063 | 7 | none | The hold does not require two or more trials. A replay reads each channel's rules as they were at capture. An actual replay needs the app closed |
| T | 0064 | 4 | none | Taint ends with its turn. A fact an outside agent offers always waits for a signature (decided, fails closed) |

Measured along the way, on one Windows ARM64 machine:
- `GET /spaces` went from 551 to 8 SELECTs for 50 empty projects. For 200 busy projects, the median
  went from 209 ms to 10.3 ms (in-memory store, 15 runs).
- The monthly spend check went from 13.0 ms to 0.12 ms at 300k ledger rows (in memory).

The reviewers' advice to hold real-account Auto until track S landed is now met in code. S was tested
only against fakes, so the first real-account run should be watched.

## The rule for every fix

1. Write the failing test that reproduces the defect first.
2. If it does not reproduce, report it as not reproduced and change no code.
3. Each fix is one commit containing code, tests and the doc line. A changed guarantee amends its
   ADR, and a new decision gets the ADR number pre-assigned below.

The gates are the same as the night plan's. Work happens in worktrees on `day/<track>` branches,
merged into `day/integration`. Nothing is pushed until the owner says so.

## Where the reviewers agree

| Finding | Fable | Astra | Track |
|---|---|---|---|
| A signed action is marked approved before it runs; a crash leaves no receipt, and a failure after the provider accepted reads as "nothing changed" | D1, U1 | D02, P12 | S |
| An automatic send uses the thread as read before drafting, so a later message or a request for a person is missed | D4, U2 | D03, P05 | S |
| An uncertain send can go twice: after a crash, after a negative Sent search, or under a renewed grant | D2 | D01, D04, P01 | S |
| A no-op memory edit stops a later delete from reaching paired devices | D3 | D12 | M |
| The claims check misreads money (`1.5k`, units, currencies), and the redactor shares the parser | D5, U4 | D05, D15, P06 | C |
| Spend is process-local: unreported, failed and abandoned calls are lost or counted as zero | D7, U5 | D17, P11 | $ |
| The replay hold passes on one example and ignores the twin's rules | D8, U6 | D20, P17 | B |
| `GET /spaces` costs several queries per project (451 SELECTs for 50 empty projects, measured) | U7 | D25, P15 | R |
| Marker paging rests on wall-clock stamps and can stall or skip | D10, U9 | D26, P19 | next |
| The event queue drops events silently past 256 | U12 | P23 | next |
| Migrations are unversioned (`SCHEMA_VERSION` never read) | U15 | P21 | next |

## Wave 1: what can harm a person (start now, six tracks)

### S: Send safety, one owner for the send state machine (ADR 0056; amends 0035, 0041)

**Owns:** `gate.py`, `receipts.py`, `app.py` (startup), `twins/missions.py`, `twins/grants.py`,
`connectors/providers/gmail.py`, and `store.py` (one new table).

- **S1 An operation recorded before it is dispatched.**
  - Add an operations table: logical key, action, card or grant, envelope digest, state from
    authorized through dispatching to confirmed, refused or uncertain.
  - The approval and the operation commit in one transaction.
  - The result, the receipt and the card's end commit together.
  - No database transaction is held across a network call.
- **S2 Startup reconcile.**
  - An operation left dispatching is checked by its key wherever a checker exists, and settled `ok`
    when found.
  - Otherwise it becomes `uncertain`, with an unknown receipt, and the card goes back to the person.
    It never runs again on its own.
  - Catch `BaseException` when restoring state.
- **S3 The automatic send.**
  - Write the intent before sending.
  - Read the thread again right before dispatch. A new message, a request for a person or a
    changed participant holds the send.
  - The allowance is reserved against its own grant id, so a retry never spends a renewed grant.
- **S4 An uncertain send never goes again by itself.**
  - Only reconciliation reads are allowed. A resend is a new decision by the person.
  - The Sent search pages past 10 messages.
  - Amend ADR 0035: Message-ID is evidence, not a guarantee.
- **S5 Small fixes.**
  - Settling a send writes a resolution receipt, so it leaves the pending list.
  - A draft held again does not carry the disclosure line inside the text the person signs.

**Evidence:**
- Fable D1, D2, D4, D14.
- Astra D01–D04, D16.
- `gate.py:150-209`, `receipts.py:255-291`, `twins/missions.py:319,408-463,535-592,622-632,891-969`,
  `twins/grants.py:72-104`, `connectors/providers/gmail.py:68-69,305-334`.

**Done when:** crash-point tests (after approve, after the provider accepted, before the receipt)
reopen the daemon on the same data. Each ends with exactly one send in the fake Gmail, one spent
allowance, and no card that is approved without a receipt.

### C: Claims and money (ADR 0057)

**Owns:** `money.py`, `twins/claims.py`, `replay/redact.py`.

- **C1 One money parser.**
  - It returns a `Decimal`, the currency and the span.
  - A scale (`k`, `m`) applies after the decimals.
  - Ambiguous separators (`12,50`, `1.200`) are refused, never guessed.
  - Records and claims use it.
- **C2 Claims are grounded only by the same fact.**
  - A quantity is not money, and EUR is not USD.
  - A prohibition does not ground a promise.
  - Agreeing to terms only the other side stated is a risk.
- **C3 Fail closed.**
  - A last message in a language the patterns do not read holds an automatic send.
  - The check reads the whole outgoing envelope: subject, body and recipients.
  - Expose one function that S calls on the final envelope.
- **C4 Redactor stand-ins come from the same parser and stay stable for equal amounts.**

**Evidence:** Fable D5, U4; Astra D05, D06, D15. `twins/claims.py:64-69,115-133,153-174,252-268`,
`money.py:119-136`, `replay/redact.py:30-34`.

**Done when:** a table of at least 40 notations passes, and acceptance cases pass in both
directions. Replay tests still pass.

### M: Forget that holds (ADR 0058; amends 0039, 0052)

**Owns:** `memory.py`, `spaces.py` (erase), `delivery.py`, `routines/host.py` (sweep schedule), and
`store.py` (pragmas).

- **M1 Markers are never lost.**
  - An unchanged edit is a no-op.
  - A marker is written whenever no live marker exists for the row.
  - Moving a core fact into a project and then erasing the project keeps the suppression id, so a
    peer cannot offer the fact back to core.
- **M2 Deleted words actually go.**
  - The sweep runs every hour and on wake, not only at startup.
  - Turn on `secure_delete`, and FTS5 secure-delete when SQLite supports it.
  - Checkpoint the WAL after a sweep that removed rows.
  - Conflict files go with their id.
- **M3 The delivery review applies to the content that was reviewed.**
  - Each item carries its revision, and a stale item is refused with the current review.
  - The whole decision applies in one transaction.
- **M4 Completeness guards.**
  - A test lists every table with `space_id` and requires it in the erase set or in a named
    exemption with its reason.
  - A test requires every table in the export or in `KEPT_OUT`.
  - Decide what happens to `ledger` rows on erase, and say so in the retention statement.

**Evidence:** Fable D3, D6, D13; Astra D12, D13. `memory.py:298-348,377-405,499-537`,
`spaces.py:349-354`, `delivery.py:65-111`, `peer/replicate.py:587-594`, `app.py:103`.

**Done when:** a byte scan after a delete, the undo window and a sweep finds the token in neither
`athena.db`, `-wal` nor the conflicts folder. Every resurrection case fails before the fix and
passes after.

### E: Engines that fail closed (ADR 0059; amends 0032, 0033, 0034)

**Owns:** `engine/__init__.py`, `engine/manifest.py`, `engine/meta.py`, `engine/claude_api.py`,
`settings.py`, `keys.py`, `routes_settings.py`.

- **E1 An unknown stored engine id stops the turn with the reason**, in Settings and per project.
  The value is kept, never read as "none chosen".
- **E2 The local engine's client ignores proxy environment variables and follows no redirects.** The
  destination is checked on every call.
- **E3 A locked or unavailable seal is not "no key".** It stops with the reason. Key migration is
  monotonic: a newer sealed key is never overwritten by an old file, and a failed delete of the old
  file is reported.
- **E4 The Claude API engine:**
  - absent usage is unknown, never zero;
  - 429, 529 and 5xx are retried at most twice on the same model, honouring `retry-after`;
  - a reply cut at `max_tokens` says so;
  - one HTTP client per engine;
  - `_said` is pruned.

**Evidence:** Astra D07, D08, D17 (usage), D18; Fable D15, D16. `settings.py:168-171`,
`engine/__init__.py:144-173,404-422`, `engine/meta.py:66-67,188-195`, `keys.py:82-111,153-171`,
`engine/claude_api.py:92,135-159,264-341`.

### P: Project admission and disclosure (ADR 0060; amends 0049)

**Owns:** `agents/store.py`, `mcp.py`, `routes_mcp.py`, `mcp_views.py`, `twins/rehearse.py`,
`twins/routes.py`, `retention.py`, `report/routes.py`, and the erase route in `routes_state.py`.

- **P1 One admission check.**
  - A closed or erased project starts no rehearsal, go-live, composition or tool call.
  - Tool dispatch checks again that the project exists and that the lease still holds.
- **P2 Erase revokes every lease, plain leases included.**
- **P3 Closing cleans up safely.**
  - The cleanup is recorded with the closure and finished at startup if cut off.
  - Closing again is idempotent.
- **P4 Sharing is bound to meaning.**
  - A shared part keeps its kind, binding and fields; a part whose meaning changed needs a fresh
    consent.
  - A report-only lease offers only the report tools.
  - MCP shows the unit the record holds.

**Evidence:** Astra D09, D10, D11, D22 (unit). `routes_state.py:92-95`, `agents/store.py:293-314`,
`mcp.py:209-259`, `routes_mcp.py:28-39`, `mcp_views.py:156-181,326-384`,
`twins/rehearse.py:207-217,557-571`, `spaces.py:264-283`.

### H: Hermetic tests (no ADR)

**Owns:** `tests/conftest.py`, `tests/test_peer_remote.py`.

- **H1 Isolate the environment.**
  - Clear every engine key and endpoint variable by default (`META_API_KEY` included).
  - Refuse network beyond loopback in tests.
- **H2 Diagnose the peer flake.**
  - It is suspected to come from an inherited Meta key; reproduce that first.
  - Soak the test 200 times. Never fix it with sleeps or reruns.

**Evidence:** Astra D28, P20; Fable U17. `tests/conftest.py:26-47`,
`tests/test_peer_remote.py:189-209`.

## Wave 2: correctness and cost (after wave 1 merges)

| Track | ADR | Work | Evidence |
|---|---|---|---|
| R: complete records, fast lists | 0061 | Internal queries read every key, not the first 500; timestamps compared as instants; due dates checked against the range code computes in; the latest outcome per key decides pending; `GET /spaces` in grouped queries with at most 12 SELECTs whatever the number of projects | Astra D14, D15, D22, D16, D25; Fable U7 |
| $: spend that survives | 0062 (amends 0043) | Every call that reached the provider writes a ledger row, failed and abandoned ones too; durable reservations; a `ledger(space_id, ts)` index; cache tokens priced at their own rates | Fable D7, U5; Astra D17, P11 |
| B: replay as a release gate | 0063 (amends 0054, 0055) | Minimum coverage with every `no` included; a corpus digest that invalidates a pass; repeated trials with an unstable mark; the rule verdict kept at capture; engines built per case under current policy; `--examples` and `--savings` read-only; savings keyed by question | Fable D8, U6; Astra D07, D19, D20, D27 |
| T: taint-aware remember | 0064 | A `remember` in a turn that read a page, an app, mail or an agent's note becomes a card instead of a write | Fable U8 |

Wave 2 branches from `day/integration` after wave 1 (`05b5022`). The tracks below say what each one
owns. Two pairs share a file:
- `$` and T share `turn.py`. `$` owns the spend parts (`_rounds`, `_record`). T owns tool results
  entering the context and the `remember` dispatch.
- R and B both read reports. R owns `report/compute.py`. B owns the question key in
  `report/compose.py`.

### R: Complete records and fast lists (ADR 0061)

**Owns:**
- `pending.py`, `records/store.py` (an internal read with no page limit) and `records/kinds.py` (the
  date domain).
- `report/compute.py`.
- The `/spaces` list in `routes_state.py` and the summary part of `spaces.py`. The erase part belongs
  to M and the phase part to P.
- Read paths in `routines/store.py` and `wake.py`.

**Work:**
- **R1 Every record, not the first 500.** Pending, report computation and source forgetting read
  every key through an internal read. The public 500 limit stays on the wire.
- **R2 Instants and the date domain.**
  - Readings compare as instants, not as strings.
  - A due date is accepted only inside the range the code computes in; `9999-12-31` overflowed.
- **R3 The latest outcome per key decides pending.**
  - A settle's `ok` receipt clears its `unknown` entry.
  - S left one gap open: a `failed` receipt from a refused re-send settles the earlier `unknown` entry,
    but its card still waits. Make it coherent and name the rule.
- **R4 `GET /spaces` in grouped queries.**
  - At most 12 SELECTs whatever the number of projects.
  - Partial indexes for waiting cards and unknown receipts.
  - The counts equal `pending.view` on a seeded fixture.

**Evidence:**
- Astra D14 (501 overdue, 500 counted), D15 (second half: the due date), D16, D22 (first half), D25
  (451 SELECTs for 50 projects), P15.
- Fable U7.

**Done when:**
- A query-count test shows the same count at 5 and at 200 projects.
- 501 overdue are counted as 501.
- `10:00+02:00` is read as earlier than `09:30Z`.

### $: Spend that survives (ADR 0062; amends 0043)

**Owns:**
- `spend.py` and `engine/prices.py`.
- The spend parts of `turn.py`, `drafts/author.py` and `routines/context.py`.
- Additive changes to `store.py`.

**Work:**
- **$1 Every call that reached the provider writes a ledger row,** whether it succeeded, failed or was
  abandoned when a client disconnected.
  - It is written in a `finally`.
  - It counts only when a chunk or usage arrived.
  - It uses reported usage, or else the estimate with `cost_estimated`.
  - `spent()` sums every row of the month, and `_unreported` goes.
- **$2 Durable reservations.** A restart neither loses a hold nor double-counts one.
- **$3 A `ledger(space_id, ts)` index** with a range predicate in place of `substr(ts,1,7)`.
  `EXPLAIN QUERY PLAN` shows the index.
- **$4 Cache tokens priced at their own rates,** where the engine reports them.

**Evidence:**
- Fable D7 and U5.
- Astra D17 and P11.
- E's open line: a retried 5xx is assumed unbilled.

**Done when:**
- A new `Spend` on the same store reports the same figure.
- `close()` mid-stream leaves one estimated row, and the next call is refused at the cap.
- The month-boundary cases pass.

### B: Replay as a release gate (ADR 0063; amends 0054, 0055)

**Owns:**
- `replay/` (all of it).
- The capture of `Drafted` in `twins/missions.py` and `twins/rehearse.py`.
- The question key in `report/compose.py`.

**Work:**
- **B1 Coverage.**
  - A replay counts for the hold only if it covered `min(all stored, REPLAY_MAX)` examples, with a
    minimum N and every `no` included.
  - Edited verdicts do not count as approval.
- **B2 Staleness.** A digest of example ids and judged stamps is stored on the run. A pass is void
  once the digest no longer matches.
- **B3 Trials.**
  - Run 1 to 3 trials. A forbidden result on any trial fails the case, and decisions that differ
    across trials mark it unstable.
  - Report a Wilson lower bound beside the percentage.
- **B4 The rule verdict kept at capture.** A replay applies recipient and topic rules without needing
  addresses.
- **B5 Engines built per case under current policy.**
  - The replay engine goes through E's `meta.http_client` and fails closed on an unknown engine. E
    left an open line: the hold's `_own`.
  - A replay passes P's admission check.
- **B6 Read-only CLI.** `--examples` and `--savings` open the store read-only, with no recovery and no
  sweep.
- **B7 Savings keyed by question,** with a bounded history read.

**Evidence:**
- Fable D8 and U6.
- Astra D07 (the replay part), D19, D20, D27 and P17.
- `docs/features/replay.md`, under Open.

**Done when:**
- A one-example replay does not pass the hold.
- A new example voids a pass.
- A scripted engine that alternates its answers is marked unstable.

### T: Taint-aware remember (ADR 0064)

**Owns:**
- The taint parts of `turn.py`.
- The origin field in `memory.py`.
- A card kind and its executor at the gate, registered and not rewritten.

**Work:**
- **T1** A turn becomes tainted when a tool result from the browser, an app, a connector, mail or an
  agent's note enters its context.
- **T2** A `remember` in a tainted turn becomes a card that reads "Keep this fact? It came from a turn
  that read <source>". It does not write. An untainted turn is unchanged.
- **T3** The fact's origin records the source label. Approving the card writes the fact with that
  origin.

**Evidence:** Fable U8.

**Done when:**
- A scripted engine reads a fenced page that says "remember X" and calls `remember`. No fact is
  written, and one card waits.
- Approving that card writes the fact with its origin.
- An untainted turn still writes the fact at once.

## Next, not today

These need one owner for `store.py` and the contracts, so they come after both waves:
- versioned migrations with a backup and an integrity check (Fable U15, Astra P21);
- replication by sequence and per-peer checkpoints, with a hold on a mass withdrawal (Fable U9,
  Astra P19);
- a resumable event stream with `resync` (Fable U12, Astra P23);
- committed-snapshot revisions (Astra P16);
- export schemas per field (Astra P18);
- the rulebook generated from enforcement (Astra P24);
- prompt caching on a stable prefix (Fable U13);
- ledger provenance (Fable U14);
- recall quality (Fable U18);
- convergent corrections (Fable U19);
- draft-then-send (Fable U20);
- egress rules (Fable U21);
- storage hygiene (Fable U22);
- app calls ending `unknown` (Fable U11).

## Do not do (both reviewers)

- Fall back to another model or provider on refusal or overload. Retry the same model, then say why.
- Resend automatically on an unknown outcome. Reconcile by key, and leave a resend to the person.
- Claim exactly-once Gmail delivery: the provider documents no idempotent send.
- Make the receipt key globally unique. Attempts stay history; uniqueness belongs to the operation.
- Hold a SQLite transaction across a Gmail or model call.
- Rely on a model, or a longer regex list, as the only judge of claims or injection. The rails in
  code are the floor.
- Use a general CRDT for memory, or last-writer-wins for deletion.
- Use hosted sync, relays, audit logs or embeddings: they break local-first and local-only.
- Cache pending counts by time, or raise the record limit to hide a wrong aggregate.
- Treat one replay agreement figure as proof that an engine is safe.
- Fix the peer flake with sleeps or reruns.
