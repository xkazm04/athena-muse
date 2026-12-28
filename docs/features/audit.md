# Audit - one receipt for every action run for the person

Built 2026-12-21. Decisions: [ADR 0041](../adr/0041-every-action-run-for-the-person-keeps-one-receipt.md), [ADR 0056](../adr/0056-an-action-is-recorded-before-it-is-dispatched.md) (operations). Builds on the gate (ADR 0004), twins' sends (ADR 0009) and [Agents](agents.md) (ADR 0027).

## What it does

Everything Athena, a twin, a routine or an outside agent did on the person's behalf keeps one **receipt**:

- who acted: `person` (a signed card), `twin`, `routine`, `athena` or `agent:<label>`;
- what was done and where it went: a recipient, a page, a host, an app's tool;
- a short summary, never a message's text;
- what came of it: `ok`, `failed` with the problem (an app that answered with an error included), or `unknown` when it was sent and no answer came;
- the card or signed limits behind it, the agent's lease, and one idempotency key.

A signed card's run is also one **operation** (ADR 0056), written with the signature and ended with
its receipt and the card's end in one transaction, so no card ends approved without its receipt. An
app that closed in the middle of a run is settled at the next start: approved when the action's
checker finds it happened (a twin's send, a record, a forget, a fact kept from a turn that read outside
words, ADR 0064), back to the person when it did not, and
back marked `interrupted` with an `unknown` receipt when it may have. Nothing runs again on its own.
A page that was given a signed act (a click, a form, a value, a file) and did not answer in time is the same
case: the page may have done it, so the card says so before it is signed again. An act her browser never took
is a plain failure.
A card settled without a run (a signed send found in Sent mail on waking) writes an `ok` receipt with
the send's key in the same transaction, so the `unknown` one it settles leaves the pending list.

Reads, declined cards and local bookkeeping (memory, notes, files brought in) keep none. Receipts are erased with their project. An agent's lease row is kept after it ends, so a receipt still names the agent.

## How it works

- `src/athena/receipts.py`: the table, the `ACTING` context, `action` (one receipt when a block ends), `collect` and `of` (one receipt the caller keeps in its own transaction), `acting` (who acts, for the writes inside), `outbound` and `note` (what a door reports), `page` and `by_key`.
- `src/athena/operations.py`: the operations table (ADR 0056), `begin`, `end` and `unsettled`, and the
  checkers; `Gate.start` settles what a closed app left open, from `Daemon.open`.
- **Choke points:**
  - `gate.py` wraps every executor run in one `person` action.
  - `connectors/service.py` keeps a receipt for every write, refused or sent. It takes the caller's `idempotency_key` off the params.
  - `apps/tools.py` notes an app call's tool and outcome.
  - `agents/tools.py` makes an unattended call one `agent:<label>` action.
  - The routine host acts as `routine`.
  - A twin's mission runs, the rehearsal and the task inbox's note act as `twin`.
- **Routes:** `GET /receipts` (every project) and `GET /spaces/{id}/receipts`. Both are newest first, with `limit` up to 200 and `before` = the last page's `next`.
- **Wire:** `Receipt`, `ReceiptPage`, `ReceiptOutcome` and `RECEIPT_VERSION` in `contracts/trust.py` and `contract.ts`.

## What the signature sheet says

- **A second try says so.** A waiting card whose action may already have happened (`args.interrupted`, `args.pending`, `args.resend`) says so above the hold, with when it was tried, and the hold reads "Hold to try a second time" ("Hold to send again" for a twin's message). The same card's line among what waits on the person says it too (`pending.py`).
- **After a failed signature.** The gate publishes `card_resolved` also when the run raises, and the sheet reads the cards again before the button can be held. The reason stays on screen and the person's edited words stay.
- **Set aside.** An answer with `state: "superseded"` shows why nothing was sent, without a tick, and is not counted among what was signed.
- **Tests.** `tests/test_gate_edits.py`, `tests/test_pending.py`, `apps/desktop/src/lumen/shell/shell.test.tsx` and `apps/desktop/src/lumen/twins/twins.test.tsx`.

## The counts follow signing

- **Badge, chip and drawers.** `card_filed` and `card_resolved` read the projects again, so a project's count of what waits follows, and an open Waiting or Receipts drawer reads again behind what it shows: it keeps its place and the older receipts already read. One read per event, no polling.
- **Where it runs.** An app action offered by a paired computer names that computer on the sheet.
- **Rules.** Where a project keeps a record kind that waits for a signature, its rules list says so and what is kept at once; the drawer's lead no longer claims to list every rule.

## Verified

- `tests/test_receipts.py`:
  - A signed card writes one receipt and a declined one none.
  - A failing run is `failed`, and signing again writes another receipt with the same key.
  - A twin's automatic send is one `twin` receipt in its project, without the body. The rehearsal's practice lines are the twin's too.
  - A signed twin send is one `person` receipt, not two, through `unknown` (503), a look that finds
    nothing in Sent mail (`unknown`: it still may have gone), `failed` (400) and `ok`.
  - The caller's idempotency key is kept and never sent. A refused write is `failed` and a read writes none.
  - An agent's unattended call is its own receipt, and a used-up call waits for the person's signature.
  - The audit pages newest first across projects and for one. Erasing a project takes its receipts.
- `tests/test_operations.py`: the signature and its operation commit together; a receipt that cannot be
  kept leaves the operation open and never an approved card without a receipt; a failed run ends
  `refused` and a new signature tries again; a decline authorizes nothing.
- `tests/test_send_crash.py` (with `tests/crash_kit.py`, which kills the process at a named point and
  reopens the daemon on the same data): a run cut off after the signature goes back marked interrupted
  and never runs on its own; a forget or a record cut off before its receipt is found done; one cut off
  before it ran goes back as it was; a `BaseException` while the app lives settles the same way; a
  signed send cut off after the signature, after Gmail took it or before its receipt goes exactly once;
  a run that broke after Gmail took the message keeps it pending and is found, not sent again.
- `tests/test_send_settled.py`: a signed send found on waking ends approved with an `ok` receipt of
  its key and leaves the pending list.

## Open

- Lumen's Use stage shows a project's receipts a page at a time (its Receipts drawer, [lumen-use.md](lumen-use.md)); no screen shows the audit across projects, and nothing publishes an event when a receipt is written, so an open drawer follows cards only, not what ran without one.
- A paired computer's call to an app this computer offers stays in the peer audit file (ADR 0017), because the offered app belongs to no project.
