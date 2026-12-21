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

## Consequences

- Every signed run leaves a row that says where it stands, whatever happened to the process.
- `Receipts.collect` and `Receipts.of` let a caller keep a receipt inside its own transaction;
  `Receipts.action` and `Receipts.write` keep their old behaviour for every other door.
- A signed run now costs two more small writes (the operation's row and its end).
