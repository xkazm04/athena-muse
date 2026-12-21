# Golden paths

A golden path is one realistic request run through the [onboarding framework](../FRAMEWORK.md) from
start to finish. It covers the sentence a person types, how Athena reads it, the questions she may
ask, what each answer changes in the blueprint, what needs a signature, and what happens after
delivery. The set holds 50 paths, from VAT returns and database upgrades to vegetable beds and a
wedding toast. The point is to show that one set of rules can produce very different build-ups.

Open [index.html](index.html) in a browser to explore them, offline. The page has three layers:

- **L0** is a grid of all 50 paths, filters, and a coverage grid of intake modes by archetypes.
- **L1** opens one path: the profile, the budget worked out, the questions, and a live blueprint.
  Click any option and the blueprint shows what it added and what it dropped.
- **L2** shows the research behind the path and the path itself as data.

People, companies and records are fictional. The research sources are real.

## Files

| File | Holds |
|---|---|
| [paths.js](paths.js) | The research sources and the 50 paths, as data |
| [engine.js](engine.js) | The rules: budget formula, blueprint evaluation, vocabulary, glyphs |
| [intakes.js](intakes.js) | Paths 2 to 5's questions answered by looking (pick, calibrate, sort, place) and the material each draws; folded into the daemon's copy, `src/athena/buildup/golden.json`, by `scripts/golden_buildup.mjs` (ADR 0098) |
| [check.cjs](check.cjs) | Checks every rule below; run `node docs/concepts/next-gen-ui/golden/check.cjs` |
| [index.html](index.html), [golden.css](golden.css), [golden.js](golden.js) | The catalogue page |

## Schema

```js
{
  n: 7, id: "db-upgrade", domain: "Software", title: "Upgrade a production database",
  request: "Plan the move of our Postgres 12 database to version 16 without downtime.",
  persona: "Ines, the only backend developer at a booking startup",   // fictional
  basis: ["anth-sep25"],                                              // ids in sources
  profile: { stakes: 2, reversibility: 2, unknowns: 1, parties: 1, sensitivity: 1,
             recurrence: "recurring", horizon: "weeks", expertise: "expert", evidence: ["text", "time"] },
  budget: 9,                       // 2 + stakes + reversibility + unknowns + min(parties, 2) + sensitivity, capped 2–9
  intake: "interview", archetype: "timeline",
  questions: [{
    id: "prod", module: "autonomy", kind: "choice",   // kinds: choice, multi, scale, assume (assume adds a statement)
    q: "Who runs the cutover?", why: "…", rec: "athena", because: "…",
    options: [
      { v: "you", label: "You run it, I watch" },
      { v: "athena", label: "I run the steps you sign", adds: ["cutover"] },
      { v: "auto", label: "Run it unattended at night", locked: "Production changes always need your signature …" },
    ] }],
  blueprint: {
    sources: [{ id, label, kind }],                // kind: app, file, mail, web, device, you
    tiles:   [{ id, label, glyph, when? }],        // glyph from the journey library
    outputs: [{ id, label, gate?, when? }],        // gate: true means it needs a signature
  },
  gates: ["Cutover in production", …], locks: ["…"],
  develop: { path: "reuse", why: "…" },            // grow, reuse or close
  done: ["Version 16 in production", …],
}
```

How the blueprint is computed from the answers (see `evaluate` in [engine.js](engine.js)):

1. Every source, tile or output that has no `when` and that no option adds is always there.
2. An item with `when` is there while its condition holds. The condition can be `{ q, is }`,
   `{ q, has }` or `{ q, not }`, or a list of them, all of which must hold. A condition on an
   unanswered question is false.
3. Then the answers apply in question order: each chosen option adds its `adds` and removes its
   `drops`.

The vocabulary comes from the framework: modules, intake modes, archetypes, evidence kinds, develop
paths, gates and locks. `engine.js` lists the vocabulary and `check.cjs` enforces it.

## Rules the check enforces

- There are exactly 50 paths, numbered 1 to 50, each with a unique kebab-case id.
- The budget equals the formula. A path asks at least 2 questions and no more than its budget.
- Questions follow the module order of the framework: outcome, evidence, method, quality, privacy,
  autonomy, audience, cadence, budget, after delivery.
- **Every option changes the blueprint.** For single choices, no two options give the same
  blueprint. In a multi choice, adding or removing any option changes it. Required options are
  always read, and locked options never take effect.
- `rec` names a valid option that isn't locked. Every reason given for a locked option appears in
  `locks`.
- Every `adds`, `drops` and `when` points to an item or option that exists, and every item shows
  up for at least one answer.
- A path that lists gates has an output that needs a signature, and the other way round.
- The develop path follows the default for the recurrence: one-off closes, recurring is reused,
  ongoing grows.
- Paths 1–5 are the five Lumen projects, with the mode, archetype, budget and develop path from
  section 11 of the framework.
- **Coverage:** each intake mode and each archetype is used at least 4 times, and there is at
  least one path for every budget from 2 to 9.
- No machine paths appear in the folder.

Current coverage, as counted by `check.cjs`:

- Intake modes, in paths:
  - interview 7, pick 7, calibrate 7, sort 7, place 7, converse 8, import 7
- Archetypes, in paths:
  - flow 7, pipeline 7, matrix 7, canvas 7, map 6, ledger 8, timeline 8
- Budgets, as budget: number of paths:
  - 2: 2, 3: 2, 4: 3, 5: 9, 6: 9, 7: 11, 8: 6, 9: 8
- Questions: 229 asked against a combined budget of 318.

## Adding a path

1. Write the sentence first, then score the profile honestly. The budget follows from the profile.
   Don't start from a budget you want.
2. Pick the intake mode from the dominant evidence. Pick the archetype from the shape of the work.
3. Draft the blueprint: sources, tiles (one glyph each) and outputs. Gate every output that sends,
   publishes, pays, files, merges, changes an external system, shares personal data or invites
   people.
4. Add questions in module order. If no option of a question changes the blueprint, the question
   doesn't belong; drop it or show it at L1. Lock options that cross a domain lock, and state
   the reason.
5. Add a research `basis`, and add the source to `sources` if it's new: verified, with what it
   measures and its link.
6. Run the check until it passes, then open the page and click through the path.

## After porting: paths become test cases

A ported Athena loads a path and runs its build-up with no code written for it. Each path then
measures what section 10 of the framework asks for:

- questions asked against the budget, and how many were answered with "Decide for me";
- answers changed after the workspace was built, a sign of a bad question or a bad default;
- time from the first sentence to the first useful overview;
- signatures declined or edited, a sign of a gate in the wrong place;
- the person's answer to "Did Athena understand what you need?".

The recommended answers (`rec`) give the reference blueprint for each path. Measured runs that end
somewhere else show where the defaults or the questions need tuning.

## Research sources

These measure what people bring to assistants and agents, and they shaped how the 50 paths are
spread across domains. The surveys differ in who they sampled and how they asked, so their shares
can't be compared with each other.

- [How People Use ChatGPT](https://www.nber.org/papers/w34255), NBER Working Paper 34255, 2025
  ([OpenAI summary](https://openai.com/index/how-people-are-using-chatgpt/)):
  - Method: 1.5 million conversations, classified automatically with privacy protection.
  - Practical guidance, seeking information and writing make up nearly 80% of conversations.
  - About 30% of consumer use is for work.
  - Of the messages, 49% ask a question, 40% ask for something to be done and 11% express
    something.
  - [The full paper](https://cdn.openai.com/pdf/a253471f-8260-40c6-a2cc-aa93fe9f142e/economic-research-chatgpt-usage-paper.pdf)
    breaks practical guidance down. Summaries of it put tutoring and teaching at about 10%,
    how-to advice at about 8.5%, and health, fitness and self-care at about 5.7% of
    conversations. Treat these shares as approximate.
- [Anthropic Economic Index, September 2025](https://www.anthropic.com/research/anthropic-economic-index-september-2025-report),
  shares of sampled Claude.ai conversations:
  - Coding is 36%.
  - Educational tasks rose from 9.3% to 12.4%.
  - Conversations that hand over a whole task rose from 27% to 39%.
- [Anthropic Economic Index, January 2026](https://www.anthropic.com/research/anthropic-economic-index-january-2026-report):
  - Correcting errors in software is 6% of sampled use.
  - The ten most common tasks are 24%.
  - Augmentation still leads automation on Claude.ai.
- [Anthropic Economic Index, geography](https://www.anthropic.com/research/economic-index-geography):
  software development is the most common use in every country the report tracks.
- [LangChain, State of AI Agents](https://www.langchain.com/stateofaiagents), 2024, as shares of
  survey respondents:
  - Research and summarization is the leading agent use case for 58%.
  - Personal productivity for 53.5%.
  - Customer service for 45.8%.
  - 51% of respondents used agents in production.
- [Zapier, AI agents survey](https://zapier.com/blog/ai-agents-survey/), uses reported by
  respondents:
  - Document analysis and summarization 41%.
  - Customer support triage 41%.
  - Report generation 36%.
- [PwC, AI Agent Survey](https://www.pwc.com/us/en/tech-effect/ai-analytics/ai-agent-survey.html),
  companies using agents or planning to within six months, by function:
  - Customer service 57%.
  - Sales and marketing 54%.
  - IT and cybersecurity 53%.
