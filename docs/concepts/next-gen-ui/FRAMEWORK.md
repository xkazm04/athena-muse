# Onboarding framework

One philosophy, many executions. Athena should not script one onboarding path per kind of project.
Accounting, a software release and a garden need different questions, different interactions and
different workspaces. This framework fixes what never changes, names what varies and gives rules
for choosing it. The five Lumen projects use five different executions of it. The
[50 golden paths](golden/index.html) are the test set to check it against once it is ported.

Draft · 21 Dec 2026 · proposal, not yet validated with users.

## 1. Invariants

Every build-up, in every domain, keeps these promises.

1. **One sentence starts it.** The person needs a model subscription and a clear goal, nothing else.
2. **Every input changes something visible.** The blueprint redraws and Athena's picture updates.
   If an answer would change nothing in the blueprint, Athena doesn't ask it.
3. **Athena proposes, with a reason.** For every question the person can choose, let Athena decide
   ("Decide for me"), let her assume and mark it ("Not sure yet"), or answer in their own words.
4. **Rules show before they bite.** A locked option carries its reason, such as "Merging always needs
   your signature."
5. **Access is signed and read-only.** Anything that leaves the computer waits in the trusted frame.
6. **Layers, not density.** Each surface has an overview (L0), a focus (L1) and the record behind
   it (L2). See [section 7](#7-layers).
7. **What was checked is what gets built.** The approved blueprint turns into the workspace in place.
8. **Simulated and estimated are labelled** wherever they appear.

## 2. Project profile

Before the first question, Athena reads the sentence and scores a profile. The profile sets the
depth of the build-up, the intake mode, the blueprint archetype and the gates. It is shown to the
person at L1 ("How I read your request") and can be corrected.

| Dimension | Values | What it changes |
|---|---|---|
| Stakes | 0 low · 1 medium · 2 high · 3 regulated | Question budget, confirmations |
| Reversibility | 0 drafts only · 1 some outbound · 2 irreversible (money, filings, publication) | Gates, budget |
| Unknowns | 0 clear · 1 partial · 2 open | Budget, use of assumptions |
| Parties | 0 just me · 1 one other · 2 several · 3 public | Audience questions, gates |
| Sensitivity | 0 public · 1 personal · 2 special (health, money, minors, people decisions) | Privacy questions, model routing, locks |
| Recurrence | one-off · recurring · ongoing | Develop default |
| Horizon | hours · weeks · months | Timeline panels, check-ins |
| Expertise | novice · practitioner · expert | How much Athena decides, how much she explains |
| Evidence | numbers · documents · images · places · people · time · text | Intake mode, archetype |

## 3. Question budget

`budget = 2 + stakes + reversibility + unknowns + min(parties, 2) + sensitivity`, capped to 2–9.
The budget is a ceiling, not a target.

- A question earns its place only if one of its options changes the blueprint: a source, a panel,
  an output or a gate. Questions that only add colour move to L1 as optional detail.
- Experts get the same budget, but more questions start as "assume" statements they confirm with one
  click. Novices get longer explanations at L1, not more questions.
- Anything Athena can read from a connected source she reads instead of asking.
- Order: outcome, evidence, method, quality bar, privacy, autonomy, audience, cadence, after delivery.

## 4. Question modules

The library every build-up draws from. Each module names the part of the blueprint it changes.

| Module | Asks | Changes |
|---|---|---|
| Outcome | What does done look like? | Outputs, title, need |
| Evidence | Where can I read it? | Sources, links |
| Method | How should I estimate, read or compare? | Panels |
| Quality bar | How sure must the answer be? | Thresholds, review queue |
| Privacy | What may leave this computer? | Model routing, locks |
| Autonomy | What may agents do on their own? | Agent panels, gates |
| Audience | Who hears the result? | Drafts, gates |
| Cadence | How often does it run? | Schedules, develop default |
| Budget | What may it cost? | Spend cap, model choice |
| After delivery | Grow, reuse or close? | Develop path, memory scope |

## 5. Intake modes

How the person answers. Chosen from the dominant evidence and the person's expertise. All modes
share the invariants, the blueprint, the decisions and the three escape hatches.

| Mode | The person… | Best when | In Lumen |
|---|---|---|---|
| Interview | answers one question card at a time, previewing each option | the need is abstract and choices are discrete | Relay |
| Pick | reacts to candidates: chooses, ranks, marks what works | taste matters and examples exist | Eldervale |
| Calibrate | corrects Athena on a few real samples, then sets a trade-off | quality can be measured on examples | Papertrail |
| Sort | drags criteria or items into buckets and orders them | priorities and fairness rules decide | Forma |
| Place | confirms things on a map, plan or calendar, then checks what exists | the subject is physical or scheduled | Vinohrady |
| Converse | talks freely; Athena pins extracted facts as cards to confirm | nothing above fits | fallback |
| Import | drops a file or brief; Athena proposes the plan to confirm | a plan already exists elsewhere | — |

## 6. Blueprint archetypes

How the plan is drawn while it forms. All archetypes share sources, outputs, signature locks,
dashed guesses and the add, drop and change previews.

| Archetype | Shape | Typical domains |
|---|---|---|
| Flow | sources → panels → outputs | analysis, reporting, releases |
| Pipeline | items move through stages and routes | documents, bookkeeping, support |
| Matrix | criteria × evidence | hiring, vendor choice, grants |
| Canvas | candidates and references side by side | creative direction, design |
| Map | places and routes, with a timeline | property, travel, field work |
| Ledger | money or time by period | budgets, cash flow, schedules |
| Timeline | milestones and dependencies | events, studies, renovations |

## 7. Layers

Every surface in the workspace and the journey follows three layers.

- **L0 · overview.** One primary figure or graphic per panel and one line of text. No label is cut
  mid-word: if it doesn't fit, it belongs to L1. At most about 12 words besides the title. Smallest
  text is 12 px at a 1280 × 720 window.
- **L1 · focus.** Opens in place: the panel grows over the stage, shows the full component at a
  readable size, the explanation and the controls. The dock and the signature stay in view.
- **L2 · record.** The evidence behind a claim: the scan, the row, the message, the listing. It opens
  as a nested card with a breadcrumb. Escape steps back one layer.

## 8. Gates and locks

**Always signed:** sending a message, publishing, paying or moving money, submitting a filing,
merging or deploying, changing an external system, sharing personal data with a third party, and
inviting or scheduling other people.

**Locked by domain:** no automatic merging; no ranking or scoring of people; no diagnosis,
treatment or legal advice; money never moves without the owner; minors' data never leaves the
computer. A lock shows on the option it blocks, with its reason.

## 9. After delivery

| Profile | Default path | Memory scope |
|---|---|---|
| One-off, short horizon | Close: revoke access, delete copies, keep decisions and receipts | Decisions only |
| Recurring | Reuse: keep the playbook, not the personal data | Method, sources, thresholds |
| Ongoing or months | Grow: the next build-up asks only what changed | History, calibration, preferences |

## 10. Golden paths

A golden path is one realistic request run through the framework end to end. Each path records:
the request, the persona, the profile, the computed budget, the intake mode, the archetype, the
questions with their options and the blueprint parts each option adds or drops, the gates and
locks, the develop default and what "done" means. The format is declarative, so a ported Athena
can load a path and run its build-up without code written for it.

The [golden path catalogue](golden/index.html) holds 50 paths across a wide spread of domains. After
porting, each path becomes a test case. Measure per path:

- questions asked against the budget, and how many were answered with "Decide for me";
- answers changed after the workspace was built, a sign of a bad question or a bad default;
- time from the first sentence to the first useful overview;
- signatures declined or edited, a sign of a gate in the wrong place;
- the person's answer to "Did Athena understand what you need?".

Tune the budget formula, the mode choice and the module order from those results, not from taste.

## 11. The five projects

| Project | Profile | Budget | Mode | Archetype | After delivery |
|---|---|---|---|---|---|
| Relay · release lead | stakes 2, outbound 1, unknowns 1, parties 1, expert | 7 | Interview | Flow | Grow |
| Eldervale · art director | stakes 1, drafts only, unknowns 1, parties 1, expert, images | 5 | Pick | Canvas | Grow |
| Papertrail · bookkeeping | stakes 3, filing 2, unknowns 0, parties 0, sensitivity 2, recurring, documents | 9 | Calibrate | Pipeline | Reuse |
| Forma · hiring | stakes 2, outbound 1, unknowns 0, parties 2, sensitivity 2, people | 9 | Sort | Matrix | Reuse |
| Vinohrady · selling a flat | stakes 2, publication 2, unknowns 1, parties 3 (counted as 2), sensitivity 1, novice, places | 9 (10, capped) | Place | Map | Close |

The same profiles are paths 1 to 5 in the [catalogue](golden/index.html). Budgets come from the
formula and are ceilings. Where a flow asks fewer questions, Athena reads the
rest from sources or takes safe defaults and marks them.
