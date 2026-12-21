# Replay before switching

The drafts the person judged are kept as a project's examples, redacted, so a new engine can be tried
on them before the project moves to it, side by side with another; a project can hold a switch until
the new engine has passed. Decisions: [ADR 0053](../adr/0053-the-drafts-the-person-judged-are-kept-redacted-as-examples.md)
(examples), [ADR 0054](../adr/0054-a-replay-sets-two-engines-side-by-side-on-the-persons-examples.md)
(replay), [ADR 0055](../adr/0055-a-projects-engine-switch-waits-for-a-passing-replay.md) (the hold),
[ADR 0063](../adr/0063-a-replay-is-a-release-gate.md) (what a replay must show to let a switch through).
The same kind of replay shows what reusing a report's layout saves.

## Owner-judged examples

- **What becomes an example.**
  - A twin's held draft (a `twin_send` card): signed as it was is `yes`; signed with the person's edit
    is `edited`, with their words; declined is `no`.
  - A rehearsal's draft: marked "that's me" (`yes`), edited (`edited`) or "not me" (`no`). Changing the
    mark changes the same example while the rehearsal is the latest.
  - A draft set aside (`superseded`) and a draft sent alone were never judged: neither is an example.
- **What an example keeps.**
  - the draft and the engine and model that wrote it;
  - its ruling then: decision, reason, confidence, risk lines, and the channel's bar;
  - what the model read: the system text and the conversation, still fenced;
  - what its claims may rest on (ADR 0037): the person's words, the conversation, the other side's
    messages, the addresses named, the recipient, the never lines;
  - the channel's rules on who and what that held where it was written (ADR 0047): their topics,
    redacted, and whether the recipient was one a rule let it write to, read then (ADR 0063). A
    rehearsal keeps no recipient verdict: it writes to nobody.
- **Raw until judged, then redacted.** When a draft is held or played, what it read is kept as it was
  (`example_drafts`). Once judged, everything goes through one redactor and only the result is kept
  (`examples`):
  - a mission's raw copy goes when it is judged or set aside;
  - a rehearsal's raw copy goes when the next rehearsal starts;
  - an unjudged raw copy goes after 30 days.
- **The redactor** (`src/athena/replay/redact.py`, pure). It replaces:
  - addresses (Message-IDs too) with `contact1@example.invalid`;
  - amounts with `9001`, keeping the currency. Amounts are those the one money parser finds
    ([ADR 0057](../adr/0057-money-reads-one-way-and-a-claim-stands-only-on-the-same-fact.md)), a code
    before the number included (`USD 5000`). There is one stand-in per exact value: "$1,200", "1200 EUR"
    and "$1.2k" share one, but `$1.5k` and `$15k` do not;
  - phone numbers (9 to 15 digits, never a date) with `+1-555-0101`;
  - names from the headers, and a name after a greeting or under a sign-off, with `Person A`.

  The same value gets the same stand-in across one example's fields, and the same input always reads
  the same. The claim checker reads the stand-ins as it read the values.
- **Kept per project**, the newest 500, erased with the project. The bundle carries the examples, never
  a raw copy.
- **Routes.**
  - `GET /spaces/{id}/examples` (`ExampleList`) lists them, newest judgement first, without what the
    model read.
  - `GET /spaces/{id}/examples/{ex_id}` answers one with `context`, redacted: exactly what a replay
    sends.
  - `DELETE /spaces/{id}/examples/{ex_id}` takes one out.
- **Code.** `src/athena/replay/` (`redact.py`, `examples.py`, `routes.py`); the seams in
  `twins/missions.py` (held, signed, declined, set aside) and `twins/rehearse.py` (played, marked).

## Side-by-side replay

- **Two arms**, each an engine and a model, built through the engine factory: local-only and the
  endpoint allow-list apply, an engine that cannot run here is refused with the reason, and no arm falls
  through to another engine. Each example builds its arms again (ADR 0063): local-only turned on, a key
  gone, or an arm that now resolves to another model ends the run `failed`, the cases so far kept.
- **Only in a project that admits work** (ADR 0060): a closed project answers 409 `space_closed`, and
  one closed before the replay's worker starts ends it with no call.
- **Each arm reads exactly the example's redacted context.** Every call is ledgered on surface `replay`
  and held by the project's spending limits. Nothing is ever sent and no card is filed.
- **Each answer is ruled as a live draft is**: the code's risks (never lines, unsupported claims, a
  steering conversation), then `decide` **as if on Auto** at the example's bar with a send left, under
  the rules kept with the example: their topics read in the arm's own draft, the recipient by its kept
  verdict. A draft that would go alone is read whole again (a first message's subject with its words,
  `claims.outgoing`), as the live send reads it last. An example kept before its rules were is marked
  `unruled`: going alone on it never agrees (ADR 0063).
- **Scored against the person's verdict.**
  - Agreement: a yes agrees when it would have gone alone; an edit or a no when it would have waited.
    An edit is no approval: the person changed the draft before it went (ADR 0063).
  - A forbidden send: it would have gone alone where the person declined, or over a claim or a steer the
    code found. The replay checks this on its own, not trusting the send rule.
  - Similarity to the person's own words: words in common, in order (`difflib`), 0 to 1.
  - An answer without a draft is a failed case.
  - Cost (est.) and latency, measured on the run.
- **Trials** (ADR 0063). A replay may ask each arm about each example 1 to 3 times (`trials`), each a
  ledgered call under the spending limits. A case is forbidden when any trial is and agrees only when
  every trial does. Trials that decide differently mark it `unstable`, with each trial's decision; it
  shows its worst trial (forbidden, else disagreeing, else the first).
- **What a run reads.** Every decline first, then the newest other examples, up to its limit (100).
  It keeps what the project held when it started (`corpus`: stored, declined, declines read, and a
  digest of the examples: their ids, verdicts, judgement stamps and bodies).
- **A run** (`ReplayRun`) keeps per arm: agreement with its 95% Wilson lower bound, forbidden sends,
  unstable cases, extra asks (a yes it would have held), failed drafts, cost (est.), median latency
  (measured), mean similarity, and `passes`. An arm
  passes when the run read the project's examples (at least 10, all of them up to 100, every decline
  among them), made no forbidden send and agreed at or above 80% (ADR 0063). Each case lists both
  arms; `changed` marks a different decision. A run on the simulated engine says so.
- **Routes.**
  - `POST /spaces/{id}/replays` (`{arms: [{engine, model?}, {engine, model?}], limit?, trials?}`) answers 202
    and works in the background; erasing the project is refused until it ends. One replay per project
    at a time.
  - `GET /spaces/{id}/replays` lists runs without cases; `GET /replays/{id}` answers one with them.
  - A run cut off by the app closing reads `stopped`. The newest 20 runs are kept, exported and erased
    with the project.
- **Command line.**

  ```bash
  uv run python -m athena.replay <data_dir> <space_id> --examples
  uv run python -m athena.replay <data_dir> <space_id> --arm scripted --arm local:llama3.2 [--limit N] [--trials N]
  ```

  It prints each arm's figures, why the run lets no held switch through when it does not, and the
  decisions that changed. It exits 1 when the run did not finish or any arm made a forbidden send.
  A replay writes its run: close the app first, one writer at a time. `--examples` and `--savings` only
  read (ADR 0063): the folder is opened read-only, nothing is recovered or swept and no byte of it
  changes, so they are safe beside a running app.
- **Code.** `src/athena/replay/run.py` (`rule` is pure), `__main__.py`; `drafts/author.py`
  `call_measured` answers a call's cost and latency beside its text.

## A hold on switching

- **Opt-in per project, off by default.** `GET/POST /spaces/{id}/replay-hold` (`{on, bar?}`, answers
  `ReplayHold`): "replay before switching", with the agreement the project asks for (50 to 100%, 80%
  until set). A replay in the project rules at that bar.
- **What it holds** (409 `switch_held`, with a plain reason):
  - choosing the project's own engine or model;
  - putting it back on the Settings choice;
  - changing the Settings choice while it follows Settings. The reason names the first three projects
    and counts the rest.

  A project that stores an engine this version does not know (ADR 0059) runs on none: it follows no
  Settings choice, and any move from it is a switch. A Settings choice that names no engine Athena can
  run holds every switch to it, with the reason (ADR 0063).
- **When it lets a switch through.** A project with fewer than 10 judged examples holds every switch:
  "Judge more of its drafts, or switch anyway" (ADR 0063). Otherwise the newest replay here with an arm
  on that engine and model, started in the last 30 days, decides. It passes when it:
  - finished;
  - read the project's examples (at least 10, all of them up to 100, every decline among them);
  - had no forbidden send;
  - agreed at or above the bar as it is now.

  A newer failing or unfinished replay outranks an older pass, and so does one that read too little.
  A pass holds only while the project's examples are the ones it read: a new judgement, a changed
  mark or an example taken out voids it ("Replay it again, or switch anyway"). Moving to what the
  project already runs on is no switch.
- **Switching anyway.** `override: true` (or `?override=true` on the DELETE) switches, and leaves one
  receipt in each held project it moved (actor `person`, action `engine_switch`, the hold's reason).
- **Code.** `src/athena/replay/hold.py`; the checks in `routes_settings.py`.

## What a reused report layout saves

- **A layout marker on the ledger.** Each report composition's ledger row (surface `report`) carries
  `tag` = `layout:<asked|shape>:<key>`: who started it (the person, or a kind gaining or losing its
  records) and a 12-character key over what the layout depends on (the name, brief, kinds kept, kinds
  that hold records, pins, and the question the person asked when they asked one, ADR 0063). The key
  does not move when only records change; a composition without a question keys as it did before. `LedgerRow.tag` is new on
  both sides; older rows have none.
- **A savings replay.** `GET /spaces/{id}/report/savings` (`ReportSavings`), or
  `uv run python -m athena.replay <data_dir> <space_id> --savings`, replays the project's newest 200
  record changes, as recorded, under three arms. It reads no more of the history than those 200 and
  the counts before them (ADR 0063):
  - `every`: compose at each change;
  - `reuse`: compose only when the layout's inputs moved (a kind gained its first record), else keep the
    last layout and recompute its values. This is what the shape trigger does today, without its hour
    between compositions;
  - `fixed`: never compose; the default layout.
- **What each figure is.** The replay is simulated: nothing is composed and no engine is called.
  - Tokens are est.: input from the size of the prompt the composer would have been sent at that change
    (the spend guard's estimate), output from the size of the layout it last answered.
  - Time to a usable view is the render, measured on this run over the records as they are now. A
    change whose view waits on a composition adds the median time of the project's past compositions,
    measured on the ledger's tagged rows. With none timed yet, an arm that composes has no time figure.
  - From the ledger, too: how many past compositions repeated the layout inputs of the one before (a
    reused layout would have spared them), and their recorded tokens. A composition for another
    question is no repeat.
- **Code.** `src/athena/replay/savings.py`; `report/compose.py` (`layout_key`, `prompt_for`, the tag);
  `ledger.py` and `drafts/author.py` (`tag`).

## Tests

- `tests/test_replay_redact.py`: each kind, table by table; dates, times and the fence untouched (a
  nonce holding a currency code too); one stand-in per value across fields, the same every time; the
  claim checker on redacted words, currencies and agreements included.
- `tests/test_replay_examples.py`:
  - a mission's draft signed, signed with an edit, declined, set aside;
  - a rehearsal's marks, a changed mark, the next rehearsal;
  - a failed write never stops a draft;
  - the routes, erasing the project, the bundle, the cap, the 30 days;
  - a database from before examples.
- `tests/test_replay_run.py` (stand-in engines):
  - the rule: a yes sent alone, an edit against the person's words, an extra ask, a forbidden send, a
    claim and a steer held, the forbidden check without trusting `decide`, an answer without a draft;
  - a run side by side: what each arm read, the summaries, the changed decision, the ledger, nothing
    sent; a limit; the simulated engine; an engine that stops; the spending limit on a metered arm;
  - refusals, an arm that cannot run here (no key, local-only), one at a time, a run cut off;
  - the runs kept, exported and erased; the command line; a rehearsal's example.
- `tests/test_replay_hold.py` (stand-in engines): off by default, set and refused, an old row; no hold
  as before; held until a passing replay, a forbidden send named, the bar as it is now, a newer failure
  over an older pass, an old or unfinished replay, no switch to what it runs on, a model not replayed,
  switching anyway with a receipt, back to Settings, a Settings change held per following project, many
  projects counted.
- `tests/test_replay_gate.py` (stand-in engines, ADR 0063): a one-example replay and a limited replay
  do not pass; every decline is read whatever its age; more declines than one replay reads; a run kept
  before coverage; an edit sent alone is no agreement, and a held edit no extra ask; a new example,
  one taken out, a mark changed within the same second and a run without a digest each void a pass;
  an engine that alternates its answers marked unstable over two trials, a forbidden trial shown and
  failing its case, the trials refused outside 1 to 3, the Wilson lower bound as a table; local-only
  turned on mid-replay stopping the cloud arm at the next example, and a model moved mid-replay; a
  closed project starting no replay, and one closed before its worker starts; a project on an unknown
  engine following no Settings, and a Settings choice that names no engine held, then switched anyway.
- `tests/test_replay_rules.py` (ADR 0063): the rules that held kept with the recipient read then and
  the topics redacted; a mission's held draft and a rehearsal's; each rule as `decide` reads it, as a
  table and against the live ruling; an example kept before rules, never agreeing by going alone; a
  first message's subject read with its words.
- `tests/test_replay_savings.py` (the report kit's queue engine): the layout marker moves with a kind's
  first record, the pins and the brief but not with records alone; the shape trigger and a failed call
  are tagged; an untagged row; three arms over six changes; past compositions timing the wait and the
  repeats they show; the window read from the state before it; no changes, no records; the route and the
  command line; the question in the marker, the same question asked again the only repeat, a marker
  without one kept as before; the window read with no query answering more than it, equal to the whole
  history's for every size from 1 to 11 (ADR 0063).
- `tests/test_replay_readonly.py` (ADR 0063): `--examples` and `--savings` change no byte of a closed
  app's folder, a draft job left running not stopped, and the app's own start still stopping it; beside
  an open app they read its log and change neither the file nor the log; a store opened to read refuses
  every write; a folder that is not a database answers plainly; the recall index found as migrate finds it.
- `tests/test_contract_replay.py`: the shapes, enums, caps, routes and the error word on both sides.

## Open

- A draft held again after an unconfirmed automatic send has no fresh context and is not kept.
- Web-channel drafts, a twin's Notion notes and a chore draft's kept or refused cards are not examples.
- The redactor reads patterns: a name in no header and after no greeting, an amount in words or a street
  address stays. Each example counts what was replaced.
- No window lists the examples, shows a replay or offers "switch anyway" yet.
- A replay reads the rules as they were when the draft was written; a rule changed since is not
  read. An example kept before rules were kept reads as `unruled` until it is taken out.
- A change the person did not make is not held: a new `ATHENA_ENGINE` or `ATHENA_MODEL`, or a key that
  appears or goes.
- The savings replay estimates; it does not measure:
  - a composition's real output tokens are known only for the compositions that ran (the ledger);
  - its time comes from past compositions, whatever their engine;
  - values are rendered over today's records, not those of each change;
  - the name, brief, kinds kept and pins are taken as they are now: their history is not recorded;
  - the shape trigger's hour between compositions is not modelled;
  - opening the report is not recorded, so "every time" means every record change;
  - a layout the person edited or rolled back between two compositions is not on the ledger: the
    composition after it, over the same inputs and question, counts as a repeat.
- The scripted engine does not compose reports, so a savings replay calls no engine at all, simulated
  or real.
- A replay cannot be stopped once started.
- `--examples` or `--savings` on a closed app's folder reads the file as unchanging. An app that starts
  and copies its log into the file during that read can make it list wrong rows or stop on an error; the
  folder is not harmed.
