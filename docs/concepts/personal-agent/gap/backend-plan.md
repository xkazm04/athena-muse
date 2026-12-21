# Backend night plan: close the non-UI gaps first

Started 21 Dec 2026 against `4244482`. Source: the gap analysis (`../gap-analysis.html`, rows by id).
Goal: land the daemon-side half of the vision with tests, so the UI port in the next days wires
screens to logic that already exists and is already safe.

## What qualifies

A row (or the daemon half of a row) is in tonight's plan when all of these hold:

- it is logic, storage or wire contract, not a screen: the desktop changes only as far as the
  contract parity test and the typecheck need;
- it can be proved by unit and route tests in the existing suite, with no real account, no network
  and no hardware;
- it does not wait on a decision only the owner can make (a clinical review, a real-account run,
  provider terms).

Left out on purpose: the one-screen shell and every view (1.1, 1.3, 2.1, 8.2, 9.x), the private
reflection space (3.3: needs the clinical review first), coding workers (4.8), sync and devices
(6.2-6.4), the journey build-up (7.x, 8.1: the other session is still shaping it).

## How it runs

Four tracks in parallel, each in its own git worktree and branch, so nothing touches the working
folder the prototyping session uses. Each feature lands as one commit (code, tests, doc line, ADR
when it is a decision) on its track's branch. Tracks are merged into `night/integration`, where the
full gates run. Nothing is pushed and nothing reaches `main` until the owner says so.

Gates for every commit: `ruff check`, `ruff format --check`, `mypy`, `pytest`; when the wire contract
changes, `pnpm -C apps/desktop typecheck && lint && test` as well.

## The tracks, in priority order

### E: Engines and keys (`night/engines`, ADRs 0032-0034)

| # | Gap | Feature | Done when |
|---|---|---|---|
| E1 | 5.4a, wave 0 | No silent provider switch: a chosen engine that cannot run stops the turn and asks; with nothing chosen, an installed CLI is never picked for you | choice, env pin and default each tested; Settings says why |
| E2 | 5.8a, wave 0 | The model key sealed by the operating system (DPAPI or keyring), the plain `meta-key.json` migrated and removed | migration and round-trip tested; no plaintext left |
| E3 | 5.3 | A versioned manifest per engine: data destination, billing, capabilities, allowed endpoints; on the wire | every engine has one; HTTP engines refuse hosts off the list |
| E4 | 5.1 | A local model over an OpenAI-compatible loopback endpoint, and a local-only mode that refuses every cloud engine on every surface | guard tested on turns, twins, routines, reports |
| E5 | 5.2a, 5.8b | A direct Claude API engine with its own sealed key; the key store holds one key per provider | streaming and tool calls tested on a recorded transport |
| E6 | 5.6 | Engine and model saved per project, overriding the global choice | turns in two projects run on their own engines |

### T: Twin sends (`night/twins`, ADRs 0035-0037)

| # | Gap | Feature | Done when |
|---|---|---|---|
| T1 | 4.4, wave 0 | Check again at send time: the card is bound to its text and to the message it answers; a new message, a paused twin or a changed thread stops the send; a repeated approval returns the recorded result; an unknown outcome is reconciled with Sent before any resend | each case has a test on the fake Gmail |
| T2 | 4.3a, wave 0 | Limited automatic replies, disclosed: no more "never claim to be an assistant"; a request for a person hands the thread back in code; auto needs a limit on count and time, and open-ended auto is switched off | old auto channels read as review until re-granted |
| T3 | 4.2, 4.11 | Claims checked in code: money, dates, promises and a new recipient hold a draft whatever the model said; injection tests for missions and automatic sends | a thread that orders "send now, no risks" is still held |

### M: Memory and projects (`night/memory`, ADRs 0038-0040)

| # | Gap | Feature | Done when |
|---|---|---|---|
| M1 | 12.2, 6.1 | Core recall scoped: raw core chat never reaches a project; promoted core facts reach it only while the project allows it | a full turn's prompt is tested in both projects |
| M2 | 3.2 | Memory you can correct: edit, delete with undo, move a fact back into a project, where each memory came from, a retention rule for episodes | routes and migration tested |
| M3 | 3.1 | Athena's manner as a preference record (brevity, warmth, challenge, check-ins off by default) read into her instructions, kept apart from twin dials | prompt test per setting |
| M4 | 11.1 | A project lifecycle (active, delivered, closed); a closed project refuses new turns, sends and routine runs | transitions and refusals tested |
| M5 | 6.5 | Leave with your data: a portable export without keys, tokens or device identity | a test scans the bundle for secrets |

### R: Records, receipts and spend (`night/records`, ADRs 0041-0043)

| # | Gap | Feature | Done when |
|---|---|---|---|
| R1 | 4.5, 10.3 | One action receipt written by every executor (signed cards, automatic twin sends, routine outreach, agent calls), with an idempotency key; one audit route; ended agent leases kept | every outbound path writes one; tested |
| R2 | 1.2 | A `records_changed` event, so an open report never goes stale | event tested |
| R3 | 2.4 | Records carry origin and units; money carries a currency and an ambiguous one is refused; duplicate ids across sources refused; old records stay readable | migration tested |
| R4 | 4.6 | Request and commitment record kinds with due dates; overdue computed in code | compute tested |
| R5 | 5.5 | Spend limits: an estimate before each call, caps per project and per turn, a stop when the rate is unknown under a cap | ledger and refusal tested |
| R6 | 4.7 | Routines report their last success, not only their last run | on the wire |

## Wave 2 (from `night/integration` once wave 1 was merged)

| Track | Features, in order |
|---|---|
| V: Views (`night/views`, ADRs 0044-0046) | V1 2.5 a question per view, answer first, stored rejection reasons; V2 2.3 layout versions on pin and edit, rollback, pruning, reuse across projects, forgetting a source clears its records; V3 9.3 range, distribution and error-cost blocks computed by code; V4 2.6 pins on reply parts and a layouts export with no private fields; V5 4.9 owner-selected fields for outside hosts and revocable plain leases |
| A: Rules and attention (`night/rules`, ADRs 0047-0049) | A1 4.1 recipient and topic rules per person or thread in the send rule; A2 10.2 one generated list of the rules that hold in a project, each with its reason; A3 12.3 the memories a reply used, shown on the stream and excludable; A4 12.1 a review at delivery of what the project would keep; A5 11.3 a close that states what is kept and stops schedules |
| C: Continuity (`night/continuity`, ADRs 0050-0052) | C1 1.2 turn and revision ids on events so late results are refused, a draft kept per project; C2 4.7 sleep detected, open actions reconciled on wake, asleep shown; C3 3.4 pending decisions per project on resume; C4 6.4 deletion markers so a forget reaches paired devices |
| B: Replay (`night/replay`, ADRs 0053-0055) | B1 5.7 owner-judged examples kept, redacted; B2 5.7 side-by-side replay of two engines with decision diffs, cost and speed; B3 5.7 a hold on switching engines until a replay passes (opt-in per project); B4 2.7 layout calls tagged and a three-arm savings replay |

## Morning handoff

Done: all 39 features of both waves, 39 feature commits and 9 merge or integration commits on
`night/integration` (`f1ec440`), local only. 244 files changed. On the final tree: 1936 passed,
2 skipped (base 1195), ruff and mypy clean, desktop typecheck, lint and 784 tests green, docs gate
green, twin fixture in step. ADRs 0032-0055, no number used twice. `main` is untouched and can
fast-forward to it; the branch changes none of the files the prototyping session has open.

Fixed while merging, between tracks: spend limits meter every engine billed on the person's key
(the Claude API too); the Gmail door passes a send's idempotency key on, so a lost answer is found
in Sent mail before any retry; receipts and replay data travel in the export; a card set aside at
send time still writes its receipt; every report and records change moves the project's revision.

Behaviour that changes for a person: twins on open-ended Auto read as Review until Auto is set again
with a limit; with no engine chosen, an installed CLI is no longer picked; core chat no longer
reaches a project's recall; a composed report must name its question and open with its answer.

Not built: every screen for the above (each feature page lists its Open lines); decisions without an
ADR number (M4, M5, R4, A2, A4, B4, C3, V4, V5) are written in their feature pages. Known flaky
before tonight: `test_peer_remote.py::test_a_waiting_card_is_listed_and_answered_through_the_gate`.

## Status

| Track | Merged | Notes |
|---|---|---|
| E | E1-E6 (6 commits) | merged over M: 1373 passed, desktop 780 passed; no UI for the Anthropic key, local-only or per-project engine yet |
| T | T1-T3 (3 commits) | merged: the gate keeps receipts and the superseded end; the door passes a declared idempotency key on to Gmail; open-ended Auto now reads as Review |
| M | M1-M5 (5 commits) | 1276 passed; no UI yet; M4/M5 decisions recorded in their feature docs, no ADR number left |
| R | R1-R6 (6 commits) | merged: spend limits meter every own-key engine (Muse and Claude API); receipts travel in the export; integration at 1610 passed, desktop 782 |
| V | V1-V5 (5 commits) | wave 2, merged over A and B: 1886 passed, desktop 782; ADRs 0044-0046; new report part kinds draw as "could not be shown" until the desktop learns them |
| A | A1-A5 (5 commits) | wave 2, fast-forwarded: 1742 passed; ADRs 0047-0049; no UI for rules, the recalled list, the review or the retention statement yet |
| C | C1-C4 (4 commits) | wave 2, merged last: every report change (pins, rollback, edits, reuse, a forgotten source) now moves the project's revision; final tree 1936 passed |
| B | B1-B4 (4 commits) | wave 2, merged over A: 1835 passed, desktop 782; ADRs 0053-0055; a replay does not apply the A1 recipient and topic rules (noted) |
