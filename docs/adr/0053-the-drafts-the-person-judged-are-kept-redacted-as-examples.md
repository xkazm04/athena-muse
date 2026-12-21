# 0053 - The drafts the person judged are kept, redacted, as examples

Status: accepted; §4 amended by [0057](0057-money-reads-one-way-and-a-claim-stands-only-on-the-same-fact.md) on 2026-12-21 (amounts are those the one money parser finds, a code before the number included; one stand-in per exact value, so `$1.5k` and `$15k` no longer share one; digits that read two ways, one per notation); amended 2026-12-21 by [0063](0063-a-replay-is-a-release-gate.md) (an example also keeps the channel's rules on who and what that held where it was written: their topics, redacted, and the recipient's verdict read then, never the address)
Date: 2026-12-21

## Context

Before a project moves to another engine, the person should see how that engine would have handled
the cases they already judged ([the personal-agent concept](../concepts/personal-agent/index.html),
section 03: "Keep a local library of examples the owner has judged. Before switching models, replay
the examples with redacted data. Show which decisions changed.").

Athena already asks for those judgements. A twin's held draft is signed as it was, signed with the
person's edit, or declined ([ADR 0009](0009-one-send-rule-for-every-twin-draft.md),
[ADR 0035](0035-a-twin-send-is-checked-again-at-send-time.md)). A rehearsal's drafts are marked "that's
me", edited or "not me". Until now nothing kept them as labelled cases:

- a voice example kept only an edit's words;
- the card kept the draft, but not what the model read;
- the rehearsal kept only the latest run.

A replay needs the whole input: the system text and the conversation as the model saw them, and what
the draft's claims may rest on ([ADR 0037](0037-a-twin-drafts-claims-are-checked-in-code.md)). That
input holds addresses, phone numbers, amounts and names. A replay may send it to a cloud engine the
person has not used yet.

## Decision

1. **Every judged twin draft is one example of its project** (`examples`, erased with the project):
   - a mission's `twin_send` card signed as it was is `yes`;
   - signed with an edit, it is `edited`, and the person's words are kept;
   - declined, it is `no`;
   - a rehearsal's draft marked `me`, `edited` or `not_me` maps the same way. A changed mark changes the
     same example while that rehearsal is the latest.
   - A draft set aside (`superseded`) was never judged and is no example. Neither is a draft sent alone:
     the person never saw it.
2. **An example keeps the draft's facts.** It keeps:
   - the engine and model that drafted it, the kind of message and the channel;
   - the ruling it got: the decision, the reason it waited, its confidence, its risk lines and the
     channel's bar then;
   - what the model read (`context.system`, `context.user`, the conversation still fenced);
   - what its claims may rest on: the person's words, the conversation, the other side's messages, the
     addresses named, the recipient, the never lines.
3. **What the model read is kept raw only until the person judges it** (`example_drafts`). Then every
   field passes through one redactor, and only the redacted example stays:
   - a mission's raw copy goes when it is judged or set aside;
   - a rehearsal's raw copy goes when the next rehearsal starts;
   - an unjudged raw copy goes after 30 days;
   - raw copies are never exported; examples are.
4. **The redactor is pure and stable** (`replay/redact.py`). It replaces:
   - every e-mail address (Message-IDs too) with `contact<n>@example.invalid`;
   - every amount of money, as the claim checker reads money, with `9000+n`, its currency kept, one
     stand-in per bare value;
   - phone numbers (9 to 15 digits, never a date) with `+1-555-01nn`;
   - the names the headers give, each part of them, and a capitalised name after a greeting or alone
     under a sign-off, with `Person A`, `Person B`.

   Each distinct value gets one stand-in across all of an example's fields, numbered in a fixed field
   order, so the same input always reads the same. The stand-ins keep their kind's shape, so the claim
   checker reads a redacted draft as it read the real one: an amount the person gave still grounds the
   same amount, and an address the conversation never named is still flagged.
5. **Keeping an example never stops a draft.** A failed write is logged, never raised. A project keeps
   its newest `EXAMPLES_MAX` (500) examples.
6. **On the wire**: `GET /spaces/{id}/examples` lists a project's examples without what the model
   read; `GET /spaces/{id}/examples/{ex_id}` answers one with it, redacted, exactly what a replay would
   send; `DELETE` takes one out.

## Consequences

- The person's judgements accumulate as labelled cases without asking anything more of them.
- The redactor reads patterns, not meaning. A name that is in no header and follows no greeting, an
  amount written in words or a street address stays as written. Each example counts what was replaced,
  so the person can see how much was caught.
- Over-redaction is the chosen side: a capitalised word after "Hi" that is not a name, or a nine-digit
  order number, becomes a stand-in.
- A draft held again after an unconfirmed automatic send (ADR 0035 §4) has no fresh context and is not
  kept. Neither are web-channel drafts, nor a twin's Notion notes, whose words are composed by code.
- A chore draft's kept or refused cards (ADR 0007) are judgements too; they are not examples yet.
