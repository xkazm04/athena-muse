# 0055 - A project's engine switch waits for a passing replay

Status: accepted; amended 2026-12-21 by [ADR 0063](0063-a-replay-is-a-release-gate.md): a passing replay must also have read the project's
examples (at least 10, every decline among them), a project with fewer than 10 holds every
switch, and a pass is void once the project's examples change (§3); a project storing an engine this
version does not know runs on none and follows no Settings, and a Settings choice naming no engine is
held in every held project (§9)
Date: 2026-12-21

## Context

[ADR 0054](0054-a-replay-sets-two-engines-side-by-side-on-the-persons-examples.md) lets the person replay
a project's judged examples on two engines and see which decisions change. The product direction asks
that a switch wait for that proof ([the personal-agent concept](../concepts/personal-agent/index.html),
sections 03 and 06): a second engine is added only after it passes the same replay suite, any mismatch
fails closed, and all forbidden sends stay blocked.

A project's engine changes in three ways:

- the person chooses the project's own engine and model;
- the person puts the project back on the Settings choice;
- the person changes the Settings choice, which moves every project that follows it.

The person must stay in charge: a hold that cannot be passed would make the app decide for them.
[ADR 0032](0032-a-chosen-engine-that-cannot-run-stops-and-asks.md) is about Athena never switching on
its own, not about stopping the person.

## Decision

1. **Opt-in per project, off by default.** `POST /spaces/{id}/replay-hold` (`{on, bar?}`) turns "replay
   before switching" on, with the agreement the project asks for: 50 to 100%, 80% until set. Two
   nullable columns on `spaces` keep it, so a project kept before reads off.
2. **While it is on, each of the three changes is held** when the engine and model the project would
   move to have no passing replay here. A held change answers 409 with a new error word, `switch_held`,
   and a plain reason naming the missing or failing replay. Moving to the engine and model the project
   already runs on is no switch. A model left out is the engine's default, compared as resolved.
3. **What passes.** The project's newest replay with an arm on that engine and model, started in the last
   `REPLAY_FRESH_DAYS` (30), decides. It passes when it:
   - finished;
   - replayed something;
   - had no forbidden send;
   - agreed at or above the project's bar as it is now.

   A newer failing, running or unfinished replay outranks an older pass, and the reason says which:
   "its last replay here (rpl_..., date) would have sent 1 message(s) alone..." or "...agreed with you on
   50.0% of your examples, under this project's 80% bar". A replay rules at the project's bar too.
4. **A Settings change** is held by each project that follows Settings and holds it. The reason names
   the first three projects and counts the rest. Projects on their own engine are not moved, so they do
   not hold it.
5. **The person can always switch.**
   - `override: true` on the body (`?override=true` on the DELETE back to Settings) does it.
   - Each held project it moved gets one receipt
     ([ADR 0041](0041-every-action-run-for-the-person-keeps-one-receipt.md)): actor `person`, action
     `engine_switch`, the engine and model as target, and the hold's reason.
   - A switch that passed leaves no receipt: it was not held.

## Consequences

- A person who opts in cannot drift onto an untried engine by a Settings click: the change answers with
  what is missing, and the way past it is deliberate and on record.
- The hold reads the replays the project already keeps; it stores nothing of its own beyond two columns.
- The error word union grows by `switch_held` on both sides of the wire. No window offers "switch
  anyway" yet; a held change shows its reason where the switch was asked.
- Open:
  - a change the person did not make is not held: a new `ATHENA_ENGINE`, `ATHENA_MODEL` or a key that
    appears or goes. The engine those resolve to is what the project runs on;
  - a replay is not run for the person when a switch is held; they start one;
  - local-only stays a refusal of its own (ADR 0034), not a hold.
