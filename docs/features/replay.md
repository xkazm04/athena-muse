# Replay before switching

The drafts the person judged are kept as a project's examples, redacted, so a new engine can be tried
on them before the project moves to it. Decision: [ADR 0053](../adr/0053-the-drafts-the-person-judged-are-kept-redacted-as-examples.md).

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
    messages, the addresses named, the recipient, the never lines.
- **Raw until judged, then redacted.** When a draft is held or played, what it read is kept as it was
  (`example_drafts`). Once judged, everything goes through one redactor and only the result is kept
  (`examples`):
  - a mission's raw copy goes when it is judged or set aside;
  - a rehearsal's raw copy goes when the next rehearsal starts;
  - an unjudged raw copy goes after 30 days.
- **The redactor** (`src/athena/replay/redact.py`, pure). It replaces:
  - addresses (Message-IDs too) with `contact1@example.invalid`;
  - amounts with `9001`, keeping the currency; "$1,200" and "1200 EUR" are one amount;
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

## Tests

- `tests/test_replay_redact.py`: each kind, table by table; dates, times and the fence untouched; one
  stand-in per value across fields, the same every time; the claim checker on redacted words.
- `tests/test_replay_examples.py`:
  - a mission's draft signed, signed with an edit, declined, set aside;
  - a rehearsal's marks, a changed mark, the next rehearsal;
  - a failed write never stops a draft;
  - the routes, erasing the project, the bundle, the cap, the 30 days;
  - a database from before examples.
- `tests/test_contract_replay.py`: the shapes, enums, cap and routes on both sides.

## Open

- A draft held again after an unconfirmed automatic send has no fresh context and is not kept.
- Web-channel drafts, a twin's Notion notes and a chore draft's kept or refused cards are not examples.
- The redactor reads patterns: a name in no header and after no greeting, an amount in words or a street
  address stays. Each example counts what was replaced.
- No window lists the examples yet.
