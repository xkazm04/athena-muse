# 0091 - The build-up engine: the model writes the plan, the daemon's rules decide what it may ask, lock and keep

Status: accepted
Date: 2026-12-21

## Context

ADR 0080 fixed the build-up's wire: one sentence becomes a project through a short series of questions,
each of which changes something the person sees, then one read-only signature. FRAMEWORK.md (in
`docs/concepts/next-gen-ui/`) gives the rules: nine profile dimensions (§2), a question budget by
formula, capped 2 to 9 (§3), intake modes and archetypes (§5, §6), the locks no answer may open (§8), and
50 golden paths with a deterministic engine (`golden/engine.js`) that computes each blueprint.

A model writes good questions. It does not reliably count, nor hold a rule because it was asked to. A
build-up that lets the model pick the budget or decide which option may send a message would put the
person's safety in a prompt.

## Decision

1. **The model writes; the daemon decides.** The engine writes a plan under a strict schema (profile,
   questions with options and their effects on parts, parts, gates, locks, done, and a short reading).
   The daemon reads it through one door (`src/athena/buildup/plan.py`): a plan that fails the schema goes
   back once with its problems in a developer's words, and a second failure stops the reading (fail
   closed, as every engine does: ADR 0059). On a plan that passes, the daemon computes:
   - the **budget** from the profile by §3's formula, and the **develop path** from recurrence (one-off
     closes, recurring reuses, ongoing grows);
   - the **intake mode and archetype**: the model's proposal stands when the evidence admits it (a place
     intake or a map needs places, a ledger numbers or time), else the evidence's default;
   - the **locks**: every option that would merge, deploy, file, move money, publish, send, invite or
     change another system on its own, rank or score people, diagnose or treat, give legal advice, let
     children's data leave this computer, or share personal data in a privacy question is locked with its
     rule's words (`rules.lock_rule`). A model's own lock stays, in its words. Locks are only added. A
     plan that suggests a locked option, or locks every option, goes back for repair;
   - the **gates**: an output whose words say it goes out (sent, published, booked, merged, paid...) waits
     for a signature. Gates too are only added;
   - **a question that changes nothing is not asked** (§1.2): one whose choosable options draw no two
     different blueprints and on which nothing depends is dropped;
   - **the budget is a ceiling**: questions past it, counted in module order with the ones that depend on
     an answer, are answered by Athena herself (source `athena`), and her picture says so;
   - **read, not asked**: an evidence option whose sources a connected account already reads is
     required; a question every option of which is read that way is answered by her.
2. **Answers carry their source** (`you`, `athena` for Decide for me and Decide the rest, `assumed` for
   Not sure yet, `note` for the person's own words read by the engine, `memory` for an answer carried
   from the round before). A changed answer prunes every answer whose question no longer applies, to a
   fixed point, and a question Athena decides is answered again whenever an answer brings it back. Each
   change is kept as `last` (added, dropped, changed, pruned).
3. **The blueprint is computed, never written.** `blueprint.py` ports `engine.js`: parts without `when`
   and added by no option stand, parts with `when` while it holds, then each chosen option adds and drops
   in question order; a locked option changes nothing. States: `ghost` before any answer, `assumed` where
   an assumed answer drew it, `needs_signature` for a gated output, `warm` for a part that leaves this
   computer, `set` otherwise, and `live` once signed. The previews per option (`BuildUp.previews`) are the
   same computation on the answers as they would be.
4. **Her understanding is a count, not a model's score**: 12 % from the sentence, then 88 % shared over
   the questions that apply, each answer weighted by its source (yours, your words and memory 1, hers
   0.85, assumed 0.55), as the prototype's meter does.
5. **One signature, on the revision seen.** Signing a ready build-up on another revision is `409
   review_stale` and builds nothing. Signing creates the project (or updates the brief of the one it
   grows), sets its record kinds (requests and commitments always, files when a source is a file, readings
   when the evidence is numbers), keeps the workspace spec (`GET /spaces/{id}/workspace`), makes the
   project active, and on a real engine composes the first report off the thread; a simulated one keeps
   the default layout.
6. **Growing asks only what changed.** The earlier round's plan and answers go to the engine, which names
   under `keep` the questions whose answers still hold; those carry over as `memory` and are not asked.
7. **The scripted engine replays the golden paths.** The daemon keeps a copy of the 50 paths
   (`src/athena/buildup/golden.json`, written by `scripts/golden_buildup.mjs`, which `--check`s for drift).
   A sentence that tells a golden path is answered with that path; any other gets a small generic plan.
   Every answer it gives says it is simulated.
8. **Two compatible contract additions**: `BuildUp.previews` and `BuildUpSayBody.profile` (the person's
   correction of how she read the request, which reads it again under that profile, keeping the answers
   that still fit).

## Consequences

- Each golden sentence read by the scripted engine passes the door as its golden plan unchanged: the
  daemon's budget, intake, archetype, develop path, locks and gates agree with the framework on all 50.
- With the golden plans' own locks and gates taken away, the daemon's rules lock 29 of the 33 locked
  options again and gate 49 of the 80 gated outputs, and lock or gate nothing the golden plans leave open.
  The four locks it misses are the paths' own rules, not §8's (masked receipts, years of experience,
  gut feeling, issuing refunds yourself); the gates it misses are mostly notes and letters to someone.
  So the model's own locks and gates still matter, and the prompt asks for them; the daemon's are a floor.
- A model cannot raise the budget, unlock an option, or make a question that changes nothing count.
- The lexicon is English. A plan written in Arabic is locked only by what the model writes.
- FRAMEWORK §10's measures that need people (answers changed after the workspace was built, time to the
  first overview, signatures declined) wait for real use; a scripted walk measures the rest.
