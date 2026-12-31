# 0092 - The build-up is Lumen's build stage: one question at a time beside a blueprint that redraws

Status: accepted
Superseded in part by [ADR NEXT-up](NEXT-up-every-question-is-asked-in-words.md): the kinds answered on material are gone.
Date: 2026-12-21

## Context

ADR 0080 builds a project up from one sentence under one schema: the daemon reads the sentence, plans
the questions and the parts each answer adds, and holds one access signature at the end. Its screen was
the prototype's ("key to master", `docs/concepts/next-gen-ui/`). Lumen (ADR 0085) drew the build stage
as planned. This ADR decides how the desktop app draws it, and what it computes on the client.

The engine track landed two compatible additions to the contract after this was built:
`BuildUp.previews` (question id, option value, the change that option would make) and
`BuildUpSayBody.profile` (a corrected reading of the request, which re-plans and keeps the answers that
still fit). The stage reads both by name and does not edit the contract for them.

## Decision

1. **Addresses.** `#start` asks for the sentence; `#build/<id>` resumes a build-up; `#p/<id>/build`
   finds the project's build-up by `space_id` (or the one growing it) and otherwise offers to grow it.
   All three render in the Lumen shell's stage `build` (`lumen/journey/register.tsx`), and the stage
   reads its route from the store. A signed build-up's address leads to its project's Use.
2. **The daemon decides; the client draws.** The served build-up is the truth: a newer `rev` wins, and
   a stream is read only for its own turn and in order. The client computes nothing the daemon owns:
   the question shown is the daemon's `current`, the blueprint is the served one, and the hover preview
   is the daemon's own `previews` entry for that option. Only where the daemon sent no preview (a set of
   choices in progress, or an older daemon) does the client read the plan's own rules for the preview,
   so it never claims more than the rules give.
3. **Kinds and archetypes are registered by name.** A question's kind is `material.extra.view`, then
   its kind; an intake (interview, pick, calibrate, sort, place) registers its kinds and whether it needs
   the panel's width; an archetype (flow, pipeline, matrix, canvas, map, ledger, timeline) registers its
   drawing, and one with no drawing is drawn as a flow. A kind's picture is only an image the window
   already holds (`data:` or `blob:`), never a fetch.
4. **The ways out are the daemon's routes.** Decide for me, Not sure yet (assume, with "Not quite"
   for the alternatives), In my own words (`say` with the question) and Decide the rest. Changing an
   answer is answering it again; the daemon prunes what depended on it and the list says so.
5. **The whole blueprint is a focused panel.** B (or the panel's button) focuses the blueprint at L1
   beside Athena's full picture; a pill, Enter or Escape returns to the question. The picture's L1 holds
   how she read the request, each dimension correctable; a correction is sent as `say {profile}`.
6. **One signature.** A ready build-up offers one trusted-frame item: read-only access to the chosen
   sources, the checks, the steps that need the person and any assumptions, Simulated when the engine
   is. Holding signs `/sign` with the revision the person saw; a stale one (409 `review_stale`) reads the
   build-up again and says so. Signing admits the project, and the blueprint's tiles glide into the
   panels Use draws for them (none under reduced motion).
7. **States fail closed.** Reading, an error with Try again, an engine that cannot run (503
   `engine_unavailable`: its reason and the way to Settings, never another engine), and 501 `not_built`
   as a planned state with its reason.
8. **Laid out at the window's size** (ADR 0088). An interview keeps a center column between two wings;
   the other intakes take the panel's width beside the blueprint. Container queries step the layout at
   1380 and 1100 px of stage; no text is under 12 px.
9. **Fixtures are for tests only.** The prototype's five paths (`journey/testing/golden.ts`), the fake
   engine and its wiring are imported by tests and the browser walk, never by a production module.

## Consequences

- The build-up runs on whatever the engine track's daemon serves; where a route answers 501 the stage
  says it is planned.
- Until the daemon sends a kind's material for the paths other than the release one, those intakes draw
  their questions as plain choices; the registered kinds take over once material arrives.
- A part's file (a picture of a candidate, a scan) needs a route that serves it as a blob before a kind
  can show it; until then the kind draws a typographic card.
- The Use phase's panels carry the part's id (`data-lm-panel`) for the signing glide; a part with no
  panel fades where it stands.
