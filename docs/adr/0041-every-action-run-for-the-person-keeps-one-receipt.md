# 0041 - Every action run for the person keeps one receipt

Status: accepted; amended 2026-12-21 by [0056](0056-an-action-is-recorded-before-it-is-dispatched.md) (a signed run's receipt commits in one transaction with its operation's end and the card's end; one that cannot be written fails that transaction instead of being dropped; a run the app closed in the middle of gets its receipt at the next start: `ok` when its action's checker finds it happened, `failed` when it did not, else `unknown`)
Date: 2026-12-21

## Context

What Athena did for the person was recorded in five places, each partial:

- a card's history (`cards`, with its `outcome`);
- the model-call ledger;
- a mission's turns;
- a routine's runs;
- the offering computer's peer audit.

The actions with the most consequence kept nothing at all: a twin's send or note that the send rule let go alone ([ADR 0009](0009-one-send-rule-for-every-twin-draft.md)), the practice page's lines, and an outside agent's call inside its signed limits ([ADR 0027](0027-an-outside-agent-works-a-project-through-athena.md)). An agent's lease row was deleted an hour after it ended, so even a later record could not name who asked.

The target product asks for "a versioned responsibility record and action receipt", both sides of the wire defined first, and old records kept readable. Twin sends are about to carry an idempotency key (another track), and a receipt is where that key belongs.

## Decision

1. **One table, `receipts`, one row per executed action, per project.** It is erased with the project, like its cards. A row holds:
   - who acted (`actor`): `person`, `twin`, `routine`, `athena` or `agent:<label>`;
   - the action: a catalog action, or `<connector>.<tool>`;
   - the target: a recipient, a page, a host, or an app's tool;
   - a short summary;
   - the card or signed limits, and the agent's lease, when there are any;
   - an idempotency key;
   - the outcome (`ok`, `unknown`, `failed`) and its reason in plain words;
   - `version`, the shape of the record (`RECEIPT_VERSION` = 1).
2. **What writes one.**
   - Every run of a signed card writes exactly one receipt, whatever the action, with actor `person`. The card is the person's decision, and its run is what happened. A run that raised is `failed`, and the card goes back to waiting as before. A second signature writes a second receipt with the same key.
   - Every write through a connected account that runs without a card writes its own receipt.
   - An agent's unattended app call is one action and writes one receipt.
   - Reads never write one. Declines run nothing and write none. Local bookkeeping writes none: memory, an agent's note, a file brought in.
3. **Choke points, not callers.** Who is acting travels with the call as a context (`receipts.ACTING`). It is set in five places:
   - the gate, around an executor;
   - the MCP server, around an agent's call;
   - the routine host, around a run;
   - the twin's mission runs, in the route, the poller and the twin routine;
   - the rehearsal stream and the task inbox's note.

   The doors report into it. The connector service writes or notes every write, refused or sent. An app call notes its tool and whether it went. Mission logic is not touched. A write that finds no context still keeps its receipt, under the door's own actor (`twin` for a twin's send door, `athena` otherwise) in core.
4. **Inside a signed card, a door notes and never writes.** One card's run is one receipt, so a signed `twin_send` is one `person` receipt, not one for the card and one for Gmail. The worst outcome among its doors wins: `unknown` over `failed` over `ok`.
5. **`unknown` is never `failed`.** A write that was sent and whose answer never came is `unknown`. Recording it as failed would invite a second send.
6. **No bodies.** The target and summary are short lines cut by code (200 and 160 characters). A mail's subject may appear in the summary. Its text never does.
7. **One idempotency key per action.** A caller's `params["idempotency_key"]` into a connector is kept on the receipt, and on a card's receipt when the card's run sends it. It is taken off before the rules and the provider see it, unless the tool declares it: Gmail's `send_mail` carries it in the message so a send whose answer never came can be found in Sent mail (ADR 0035). Otherwise the key is the card's id for a card's run, or a minted `idem_` key. `Receipts.by_key` answers whether an action already went, or may have gone, before it is tried again.
8. **One audit on the wire.** `GET /receipts` lists every project's receipts and `GET /spaces/{id}/receipts` one project's (core as `core`). Both are newest first, paged by `limit` (at most 200) and the cursor `before` = the last page's `next`. A cursor that is gone is refused. It is never read as the start.
9. **Agent leases are kept after they end.** An ended lease still leaves the window's list after an hour, but its row stays, so a receipt's `lease_id` and `agent:<label>` still name it.

## Consequences

- The person, or a later window, reads one list of everything done on their behalf, with who did it and what came of it, the actions that never had a card included.
- A new outbound door must report through `receipts.outbound` or `receipts.note`, or run inside one of the choke points. A connector built outside the daemon, as some tests do, keeps receipts only inside a choke point. Otherwise it logs that there was nowhere to keep one.
- A receipt that cannot be written is logged and never raised. The action it records already happened.
- `agent_leases` grows by one row per agent connected until the project is erased.
- **Known gaps:**
  - A paired computer's call to an app this computer offers stays in the peer audit file (ADR 0017). The offered app belongs to no project.
  - Nothing publishes an event when a receipt is written, and no screen shows the audit yet.
