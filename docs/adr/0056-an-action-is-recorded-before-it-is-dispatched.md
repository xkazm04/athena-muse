# 0056 - An action is recorded before it is dispatched, and never repeated on its own

Status: accepted
Date: 2026-12-21

## Context

A signed card was marked `approved` in one transaction, and its run wrote its receipt afterwards, in a
`finally` of its own ([ADR 0041](0041-every-action-run-for-the-person-keeps-one-receipt.md)). Between
the two, nothing recorded that the action had started. Two reviews of the overnight backend found the
consequences:

- An app that closed after the signature left a card `approved` with nothing run and no receipt. A
  second signature answered the recorded card and ran nothing, so the action was lost without a word.
- A receipt that could not be written was logged and dropped, so a card could end approved without one.
- A run that broke after Gmail had accepted a message read as "nothing changed", and the next signature
  sent it again.

The plan's rule: persist the operation before any network call, hold no transaction across one, and
commit the result, the receipt and the card's end together.

## Decision

1. **One `operations` table**, one row per logical action, keyed by its logical key:
   - a signed card's run is keyed by the card's id, actor `person`;
   - a twin's send is keyed by its idempotency key (ADR 0035).

   A row holds the project, the action, the actor, the card or the signed limit (`grant_id`), the
   sha256 of what was authorized (`digest`), its state and what a later start needs to settle it.
   States: `authorized` → `dispatching` → `confirmed`, `refused` or `uncertain`. The table is erased with
   its project, like the receipts, and stays out of an export: the receipts carry what came of it.
2. **The signature and the operation it authorizes commit together.** The gate's conditional UPDATE of
   the card and the operation's row (`authorized`) are one transaction. A decline authorizes nothing.
3. **The end commits together.** After the executor returns, the run's receipt, the operation's end
   (`confirmed` for `ok`, `refused` for `failed`, `uncertain` for `unknown`) and the card's end
   (approved with its outcome, set aside, or waiting again) are one transaction. A receipt that cannot
   be written fails that transaction: the card stays as signed and its operation stays open, never an
   approved card that claims an end it has no receipt for.
4. **No transaction is held while the executor runs**, so none spans a network or model call.
5. **A new signature is a new attempt of the same operation.** An operation ended `refused` or
   `uncertain` is authorized again by the person's next signature; one that is still open or went
   (`confirmed`) is never begun again.
6. **Checkers say whether a run happened.** Three actions can tell after the fact:
   - a twin's signed send, by its own operation as the run left it: confirmed means it went, still
     dispatching or ended unconfirmed means it may have gone, never handed to Gmail means it did not;
   - `record_put`, by its key: the latest revision holds the card's body;
   - `forget`, by the row: gone from memory and in the trash.
7. **The next start settles what a closed app left open** (`Gate.start`, in `Daemon.open` before any
   route serves). Nothing is run again on its own.
   - A signed run whose checker found it happened ends approved, with an `ok` receipt.
   - One whose checker found it did not happen goes back to the person as it was, with a `failed`
     receipt: "The app closed before this ran, so nothing changed."
   - One that may have happened (no checker, or the checker says so) goes back to the person marked
     `interrupted` (`args.interrupted`: when and why), with an `unknown` receipt. A twin's send keeps
     its key `pending`, so the next signature looks for it in the thread and in Sent mail first.
   - An operation of its own (a twin's send without a card) ends `uncertain` with an `unknown`
     receipt; its mission looks for it before anything else.
8. **A run that broke is settled the same way.** The gate asks the checker when the executor raised:
   a twin's send that broke after it was handed to Gmail keeps its key pending and says it may have
   gone, never "nothing changed". A run cut off by a `BaseException` (the app stopping) is settled as
   far as it still can be before the exception goes on; what it cannot write, the next start settles.

9. **An automatic send is recorded with the send it spends.** Before a twin's message goes alone, one
   transaction spends one send of the channel's limit, keeps the send `_pending` on the mission with
   the limit's id (`grant`), and begins its operation (`dispatching`, actor `twin`, `grant_id`). After
   Gmail answers, one transaction writes its receipt, ends the operation, and saves the turn and the
   mission (with the thread a first message started). A refused send gives its send back to the limit
   it was spent from; a retry is never charged to a limit signed since.
10. **The conversation is read again right before an automatic send.** Its message ids must be the
    ones it drafted from. Anything new (a reply, a request for a person, a new participant) sends
    nothing, spends nothing and leaves the message unanswered, so the next check reads it. A first
    message's subject, chosen by the model, is checked like its body before it goes alone.

## Consequences

- Every signed run leaves a row that says where it stands, whatever happened to the process.
- `Receipts.collect` and `Receipts.of` let a caller keep a receipt inside its own transaction;
  `Receipts.action` and `Receipts.write` keep their old behaviour for every other door.
- A signed run now costs two more small writes (the operation's row and its end).
- Recovery needs no network: a signed send that may have gone is looked for at its next signature or
  on waking (ADR 0051), an automatic one at its mission's next check, not while the daemon starts.
- Crash tests kill the process at named points (after the signature, after Gmail took the message,
  before the receipt) and reopen the daemon on the same data: `tests/crash_kit.py`. The automatic
  send has the same points (after the intent, after Gmail took it, before its end), for a reply and
  for a first message.
- An automatic send reads the conversation once more before it goes: one more Gmail read per message
  sent alone.
