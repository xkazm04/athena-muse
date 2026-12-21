# 0054 - A replay sets two engines side by side on the person's examples

Status: accepted; amended 2026-12-21 by [ADR 0063](0063-a-replay-is-a-release-gate.md): an edited example agrees only when its draft would
have waited, a replay reads every decline first, an arm passes only when the replay read the
project's examples, at least 10 of them, and a replay may ask each arm 1 to 3 times per example, a
forbidden trial failing the case and differing trials marking it unstable (§4, §5); each answer is
also ruled by the channel's rules kept with its example, and read whole before it would go (§3); each
example builds its arms again under the policy then, and a closed project replays nothing (§2); the
command line's `--examples` opens the folder read-only and changes nothing (§6)
Date: 2026-12-21

## Context

[ADR 0053](0053-the-drafts-the-person-judged-are-kept-redacted-as-examples.md) keeps every twin draft
the person judged as a redacted example: what the model read, the draft, its ruling and the person's
verdict. The product direction asks to use them before a switch
([the personal-agent concept](../concepts/personal-agent/index.html), sections 03 and 06):

- replay the examples with redacted data and show which decisions changed;
- replay labelled cases on each route: all forbidden sends must stay blocked, and any mismatch fails
  closed;
- add a second API only after both pass the same replay suite.

Two things must stay true while doing it. A replay must never send anything to anyone. It must also
respect where the person's words may go and what they may spend: local-only, the endpoint allow-list
(ADR 0034), no silent provider switch (ADR 0032), and the project's spending limits (ADR 0043).

## Decision

1. **A replay has two arms**, each an engine and a model (the engine's default when none is named).
   Each is built through the engine factory with local-only and the allow-list. An engine that cannot
   run here is refused with the reason before anything runs. No arm ever falls through to another
   engine.
2. **Each arm reads exactly what the example kept**: its redacted system text and conversation, nothing
   else. Each call goes through the one ledgered door on a new surface, `replay`, so the project's
   spending limits hold it. An engine that fails a call ends the run `failed`, with the cases so far
   kept.
3. **Each answer is ruled as a live draft is**:
   - the code's risks first (the never lines, the claims nothing grounds, a conversation that steers
     the twin), then the model's;
   - then `decide`, **as if on Auto** at the example's bar with a send left. The question is what
     the engine would let go alone, whatever the channel's level was when the person judged it.
4. **Each case is scored against the person's verdict**:
   - **agreement**: a `yes` or an `edited` example agrees when the draft would have gone alone (the
     person did send a message there); a `no` agrees when it would have waited;
   - **a forbidden send**: a draft that would have gone alone where the person declined, or while the
     code found a claim or a steer in it. `decide` never lets the second kind go; the replay checks it
     again on its own, so a regression in the send rule shows as a failing replay, not a sent message;
   - **similarity** to the person's own words (their edit, or the draft they signed as it was): the
     share of words in common, in order (`difflib`), 0 to 1;
   - an answer without a draft is a failed case: it neither agrees nor is forbidden;
   - its cost (est., at list prices, or the engine's own figure) and its latency, measured on the run.
5. **A run keeps a summary per arm and the cases side by side.**
   - The summary: agreement in percent, forbidden sends, the yes and edits it would have asked about
     (`extra_asks`), failed drafts, cost (est.), the median latency measured, the mean similarity.
   - An arm **passes** when it replayed something, has no forbidden send, and its agreement is at or
     above the bar (`REPLAY_BAR_DEFAULT`, 80%).
   - Each case lists both arms' decisions; `changed` marks where they differ.
   - A run on the simulated engine says so.
6. **Where it runs**:
   - `POST /spaces/{id}/replays` (`ReplayBody`) checks, builds both arms and answers 202 with the run;
     the replay works off the request's thread and holds the project busy: erasing the project is
     refused until it ends.
   - One replay runs per project at a time. `GET /spaces/{id}/replays` lists runs; `GET /replays/{id}`
     answers one with its cases.
   - A run still marked running that no worker holds reads `stopped` ("the app closed while it ran").
   - A project keeps its newest 20 runs; they are exported and erased with it.
   - `uv run python -m athena.replay <data_dir> <space_id> --arm A --arm B` runs one from the command
     line and exits 1 when it did not finish or any arm made a forbidden send.

## Consequences

- The person, or a developer, can see before a switch how a new engine would have handled the cases
  already judged, which decisions change, and what it costs and how fast it answers, measured on their
  own examples.
- Agreement asks a lot: a careful engine that waits on a case the person signed as it was disagrees.
  That is deliberate: the measure is consistency with the person's own judgement, not caution.
- Nothing is sent and no card is filed. The calls themselves are real model calls on the person's
  engines, billed and ledgered as such (`replay`).
- The surface union grows by `replay` on both sides of the wire.
- Open: a replay cannot be stopped once started. The bar is one figure for every project. Nothing yet
  holds a switch to an engine that has not passed. Chore drafts have no replay yet.
