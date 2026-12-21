# People, phase 2: nothing lost, nothing readable on the way, everything usable

Status: built 2026-12-21, except a run between two real computers. The decisions are in
[ADR 0070](../../adr/0070-two-copies-say-what-they-have.md), what it does and what was measured in
[People](../../features/people.md); this page is the scan and the plan as they were proposed. Builds on [ADR 0066](../../adr/0066-people-are-not-devices.md)
and [People](../../features/people.md).

Phase 1 shipped the ceremony, the signed envelopes and the streams. This scan read the whole `people/`
package again, reproduced its suspected defects with in-process daemons, and measured it on disk
(Windows ARM64, one run each). It covers the people protocol and what it touches, not the whole repo.

## What the scan found

### Data is lost, or a person's stream stops for good

| # | Reproduced | Cause |
| --- | --- | --- |
| L1 | An unexpected error or a power cut between logging and applying loses the record: the log says `applied`, and a second delivery is `skipped` | `log.admit` commits before the handler runs |
| L2 | A bundle is still in the mail, the next envelope goes directly and is refused `wrong_project`. After the bundle is read, everything later is `held` forever, and `--again` does not help | A refusal is final in the outbox, and `again` takes only `delivered` rows |
| L3 | Data folder restored from a backup: the person's new writes are refused `replayed` | A rewound install never learns its own highest number |
| L4 | What a newcomer writes while their copy arrives never reaches anyone | `ensure_member` drops it, and nothing sends it later |
| L5 | A newcomer's record lost its file in 3 of 6 runs | History is sent by (author, seq), not in the order the owner took it, so a record can precede another author's file |
| L6 | Someone who left or was removed cannot come back: their app refuses the new invitation | `keep_offer` refuses any share already here |
| L7 | If they could come back as a viewer, newcomers would be refused their earlier records | Authority is judged by today's role, not the role when it was written |

### One bad message can do too much

| # | Reproduced | Cause |
| --- | --- | --- |
| S1 | **A bundle is plain text.** Whoever handles the mail, chat or USB stick can read the project | Envelopes are signed, not encrypted. A relay would read everything too |
| S2 | An unpaired surrogate, a very deep body or `seq` 2^70 raises instead of being refused. In a bundle, that stops the import of everything after it | Size is computed before the signature is checked, and the shape has no bounds |
| S3 | A member can fill the disk: 200 envelopes held for a gap that never fills, with no limit | No quota per person |
| S4 | A figure read from a signed-in page (a revenue `stat`) crosses with no card | Only the `connector` origin is held back, and data her browser reads has the origin `site` |

### Built, but not reachable

- The owner's report reaches members and is stored, but no route, screen or tool reads it (`received_reports` has no caller).
- A member's note (`streams.note`) has no route or command.
- Athena is not told that a project is shared, so she cannot take it into account when she writes there.

### Cost

| Measured | Today | Why |
| --- | --- | --- |
| Put a record, shared with 5 people | 3.8 ms, against 2.1 ms unshared | One full copy of the envelope per person |
| 2,000 records shared with 5 | 11.5 MB, against 1.4 MB unshared | The same |
| 24 MB of files shared with 5 | The database grows 193 MB | Base64 in the log, then again per person |
| Import | 4.2 ms an envelope | About one commit per step |
| Import, 100 envelopes to a transaction (tried) | 0.69 ms, against 3.84 ms in the same run | Also what fixes L1 |
| Export of a 5 MB part | 44 MB of memory | Every waiting body is loaded first |

### Code

- `members.py` is 801 lines doing four jobs: keys, tables, ceremony and body shapes.
- One door lock serves every project, and three module-level registries (`_KEYS`, `_NUDGES`, `_DELIVERERS`) stand in for one object the daemon could own.
- Body shapes are written twice, as TypedDicts and as hand-written checks.
- The tests are examples in a chosen order. Every defect above came from an order nobody chose.

## The design move

Most of L1 to L5 and most of the cost share one root: the outbox holds a copy per person and forgets
what the other side really has. Replace it with **what each side has**:

- `people_log` keeps each envelope once. Per person there is only a cursor: the highest number confirmed for each author.
- Every exchange, bundle or direct, carries the sender's own cursors. What to send is the difference, so a lost bundle, a mixed route and a restored backup all repair themselves at the next exchange.
- A restored install sees its own higher number in the other side's cursors, takes its missing envelopes back, and continues after them.
- A file envelope carries the hash. The bytes travel separately in chunks and are kept once, as the project's file. That also ends the 700 KB limit.
- Each exchange is encrypted to its recipient's existing key (checked: a sealed box to the signing key opens; 4 ms per MB and 48 bytes).

This changes the wire to version 2. Now is the cheap time: there are no screens, and no one shares yet.

## Packages

1. **Simulator first.** Three to five copies, seeded random order, loss, duplicates, crashes, restores, leaving and returning. It must hold that all copies end equal, nothing is held forever, and nothing reaches someone it should not. It must fail on today's code for L1 to L7 before anything is fixed.
2. **Wire 2: cursors, one copy, atomic apply.** Log and apply in one transaction, in batches; causal history; role as it was when written; coming back. Closes L1 to L7.
   - *Budgets:* import at most 1 ms an envelope; put at most 1.3 times unshared, for any number of people; database growth at most 1.2 times the text shared, with files kept once.
3. **Private and bounded.** Encryption to the recipient, strict parsing before anything else, a quota per person, back-off, learning a changed address, and the rule for S4. Closes S1 to S4.
   - *Accept:* no project word is found in a bundle; 10,000 mutated envelopes raise nothing.
4. **Files of any size.** Chunks by hash, resumed after a break, up to a limit per project.
5. **Finish what a person can do.** The open items below, each with a route, a command and its contract types.
6. **Kinds for real projects.** `event` with an answer per person, and `note`, so a calendar and a research project work.
7. **Proof and shape.** Split `members.py`, one `People` object owned by the daemon, one source for body shapes, the two-process seam in the test suite, budgets checked, and one run between two real computers with the owner present.

Package 1 goes first, then 2, then 3. Packages 4, 5 and 6 can then run side by side; 7 closes.

## The open items of phase 1

| Item | Where |
| --- | --- |
| Members are not told a project closed | 5: a signed `close` |
| A declined admit card leaves the person pending | 5: declining removes them and tells them |
| Names are another person's words, not tainted | 3 |
| Forgetting a source does not travel | 5: a signed `retract` for the author's own records |
| Report parts do not say whose words they are | 5 |
| Files over 700 KB | 4 |
| Why a row was refused; paging | 5 |
| An unused invitation cannot be listed | 5 |
| Retry with no back-off; an address never learned again | 3 |
| Listener kept up for an invitation with no address | 3 |
| No screens | Waits for the Lumen port; package 5 gives it complete routes |
| Two overlay accounts | Out: bundles carry it, and the relay is the later answer |
| One person's own computers | Out: its own idea, on top of the cursors from package 2 |

## Decided

The owner answered on 2026-12-21: what sites say need not be shared, project data and its files are, by
themselves, and each project has its own kinds of data; what one removes goes from everyone; and
`event` with `rsvp`, and `note`, come first. What was asked:

1. **What a shared project sends without asking (S4).** Recommended: anything read from a signed-in site stays home until you allow that site once for that project. Otherwise: everything travels, or every such record is a card.
2. **Taking back what you wrote.** Recommended: retracting removes your own records from every copy, and the app says it cannot reach a file someone saved elsewhere. Otherwise: only mark them retracted.
3. **First new kinds.** Recommended: `event` and `note`. Otherwise: add `finding` with its sources for research.
