# 0080 - A project is built up from one sentence under one schema, and a route not built yet says so

Status: accepted
Superseded in part by [ADR NEXT-up](NEXT-up-every-question-is-asked-in-words.md): the kinds answered on material are gone.
Date: 2026-12-21

## Context

The Lumen prototype turns one sentence into a workspace: a few questions, each of which visibly
changes a blueprint, Athena's picture in plain words, and one read-only signature
([FRAMEWORK.md](../concepts/next-gen-ui/FRAMEWORK.md), [DESIGN.md](../concepts/next-gen-ui/DESIGN.md)).
The daemon has no such session; its interview (`drafts/`) shapes a chore. Three tracks build it in
parallel (buildup-engine in the daemon, buildup-stage on screen, develop for "grow"), so the shape
must be fixed before any of them starts, and a window must be able to tell a route that is not
built yet from one that failed.

## Decision

1. **One build-up session under one schema.** `BuildUp` holds the sentence, the plan once Athena has
   read it, the answers, and what the daemon computes from them: the blueprint, the picture, the last
   change, the signature and what carries into the workspace. `rev` grows with every change.
2. **Athena writes the plan; the daemon computes the rest.** The plan (`BuildUpPlan`) is the profile
   of FRAMEWORK §2, the questions in module order, the parts they choose between, the gates, locks,
   develop default and what done means. The budget (`2 + stakes + reversibility + unknowns +
   min(parties, 2) + sensitivity`, capped to 2 to 9) is computed, never written by a model, and
   carries its terms so the window can show why.
3. **The part rules are the golden engine's.** A part without `when` that no option adds is there
   from the first sketch; one with `when` while every condition holds; then each chosen option adds
   and drops, in question order; a locked option changes nothing. An option may also change a part
   that stays (`changes`). `tests/test_contract_buildup.py` reads the 50 golden paths as data, maps
   each onto the plan and back without loss, and checks these rules give the golden engine's
   blueprint for every single answer. Paths 1 to 5 are the prototype's five projects.
4. **Question kinds.** `choice`, `multi` (with required options), `scale` and `assume` are the
   engine's; `pick`, `calibrate`, `sort` and `place` are registered kinds for the intakes. A
   registered kind still resolves to the question's options, so the blueprint rules hold; its stage
   is `material` and what the person did there is the answer's `payload`, both typed for the four
   kinds and open through `extra` for a project's own.
5. **Answers say who answered.** `you`, `athena` (Decide for me), `assumed` (Not sure yet, listed in
   the signature to confirm later), `note` (the person's own words as Athena read them) and `memory`
   (an earlier build-up of the project being grown). Changing an answer prunes the answers whose
   question no longer applies, and `last.pruned` names them.
6. **Routes.** `POST /buildups` starts from a sentence (`grows` names a project to grow);
   `POST /buildups/{id}/say` streams her reading as NDJSON (start, text, the build-up after each
   step, done, error), with the same turn stamp as a chat turn; `PUT .../answers/{question}` answers
   or changes; `.../decide` and `.../assume` are Decide for me and Not sure yet; `/decide-rest`
   answers the rest; `/sign` takes the revision the person saw and creates or updates the project
   and its workspace spec, read again at `GET /spaces/{id}/workspace`. A stale revision is 409
   `review_stale`, as for a delivery review (ADR 0058).
7. **The showcase is labelled.** A scripted plan replays a golden path and carries it as `example`
   (its number, persona and research), and the build-up is `simulated`.
8. **A route the contract names before it is built answers 501.** The error word `not_built` maps to
   501 in the one error shape; its reason names the track that builds it ("Not built yet: the
   buildup-engine track builds Decide the rest."). The stubs live in one table (`routes_planned.py`),
   mounted after every built route and behind the same bearer. A track that builds a route deletes
   its line; a test fails while a route is both planned and served. The client's `isNotBuilt` lets a
   window draw the control as planned, with the reason, as the prototype does.

## Consequences

- The buildup-engine track builds these routes in the daemon (extending `drafts/` where it can) and
  takes them out of `routes_planned.py`; buildup-stage and develop build on screen against the
  stubs and fakes meanwhile.
- `recurrence` is `one_off` on the wire (enum values are word characters on both sides); the golden
  catalogue keeps "one-off" and the test maps it.
- Layout hints (`w`, `h`, `group`, `order`, `at`) are hints: an archetype places a part without
  them, so a model never has to draw.
- The golden paths' `when` is one condition; the contract takes a list, so a later path can need two.
