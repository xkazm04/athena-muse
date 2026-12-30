# Build-up - one sentence becomes a project

Built 2026-12-21. Contract: [ADR 0080](../adr/0080-a-project-is-built-up-from-one-sentence-under-one-schema.md). How it asks, locks and
prunes: [ADR 0091](../adr/0091-the-build-up-engine-asks-locks-and-prunes-by-rule.md). Daemon only: the
desktop's build-up stage draws it. Design: `docs/concepts/next-gen-ui/` (DESIGN.md "Build-up",
FRAMEWORK.md).

## What it does

The person says what they need in one sentence. Athena reads it into a profile and a plan, asks at most
a budget of questions, each of which changes the blueprint the person sees, and builds the project on
one read-only signature.

| Route | Does |
|---|---|
| `POST /buildups` `{sentence, grows?}` | keeps the sentence (`reading`); `grows` names a project to grow |
| `GET /buildups` | the build-ups not signed yet, newest first |
| `GET` / `DELETE /buildups/{id}` | the build-up as the wire carries it; abandon one not signed |
| `POST /buildups/{id}/say` | NDJSON (`start`, `text`, `buildup`, `done`, or `error`): with no body she reads the sentence and writes the plan (again after a stop); `{profile}` reads it again under the person's correction; `{question, text}` reads the person's own words at that question ([The talk](#the-talk)) |
| `POST /buildups/{id}/folder` `{how, name?, folder?}` | where software is built (`make`, `have` or `none`), asked when the sentence is a request for it ([below](#an-idea-for-software)) |
| `PUT /buildups/{id}/answers/{question}` `{values, note?, payload?}` | an answer, or a change to one; what no longer applies is pruned |
| `POST .../answers/{question}/decide` / `.../assume` | Decide for me; Not sure yet (flagged, and shown again in the signature) |
| `POST /buildups/{id}/decide-rest` | every open question takes her suggestion |
| `POST /buildups/{id}/sign` `{rev, twin?}` | builds the project on the revision seen; another revision is `409 review_stale`. `twin: false` takes the proposed twin off the paper; the answer's `twin` is the id of the one it made |
| `GET /spaces/{id}/workspace` | the workspace spec the signature built; a project built up is listed with `built_up`, and the window asks only of those |

## How a build-up runs

1. **Reading.** The engine writes the plan under a strict schema (`buildup/reading.py`), with one repair
   round. The door (`buildup/plan.py`) checks it and applies the framework's rules: the budget by formula
   (2 to 9), the intake and archetype the evidence admits, the develop path by recurrence (the person's
   answer about afterwards replaces it, Decisions below), the §8 locks
   and the gates, a question that changes nothing dropped, the budget as a ceiling (Athena answers the
   rest herself and says so), and what a connected account reads made required: read, not asked. The
   questions stand in module order, and the intake's own questions lead (Decisions below).
2. **Asking.** Each answer carries its source (`you`, `athena`, `assumed`, `note`, `memory`). A changed
   answer prunes the answers whose question no longer applies. Each build-up carries the blueprint
   (sources, panels, outputs, each with its state, and their links), what the last answer changed, what
   each option would change (`previews`), and Athena's picture: the need, what you get and when, what she
   does and what you decide, what happens behind the scenes, and her understanding, counted from the
   answers by source (ADR 0091 §4), not a model's score. A locked option is refused with its rule.
3. **The signature.** Once every question that applies is answered, the build-up is `ready` and carries
   one access signature: a read-only grant per source, the checks, the assumptions, the outputs that still
   wait for a signature. Signing creates the project (or updates the one it grows), keeps its brief,
   record kinds and workspace spec, makes it active (`space_changed`, `active_space`), and on a real
   engine composes the report when the project already keeps records (a growth); a new project's is
   composed by its first record ([report.md](report.md#a-built-up-page-fills-as-the-first-facts-arrive)),
   and a simulated engine keeps the default layout at signing. The workspace spec
   carries the plan's title, its key words (`title_key`, which the door keeps only as they stand in the
   title, for the stage's head to accent) and its domain (the head's role).
   **A twin on the paper ([ADR 0205](../adr/0205-twins-belong-to-projects.md)).** When the project
   means writing to people as the person again and again, the plan carries `twin` (`why`, `channels`); any
   other plan leaves the key out, and so does a growth of a project that has a twin. She says it in one
   sentence and asks nothing about it. The signature makes it in the same step, still to be set up. If it
   cannot be made, the project is signed all the same and a card in it proposes the twin again.
4. **Growing.** A build-up that grows a project carries the earlier plan and answers; the answers that
   still hold come back as `memory`, and only what changed is asked.

A build-up is kept in the daemon's store (`buildups`, `workspaces`), erased with its project and
included in the export.

## The talk

Built 2026-12-28 (ADR [0138](../adr/0138-a-project-begins-with-a-talk-and-no-words-are-refused.md)). A new project is begun as a talk: she says what she understood
and asks one question at a time.

- **She asks for what only they know.** A question of the kind `words` asks for days, amounts and names. It changes
  what is counted, not the blueprint, and nothing is suggested. A plan of a new project holds at least two of them
  (one repair round asks for them), at most three, and never three in a row. "You decide" answers with "not told yet".
- **Words that pick nothing are an answer.** `say {question, text}` keeps every fact it tells in `heard` (name, value,
  their own words), also one that belongs to another question, and answers later questions it settles. She then says
  what she took (`says`) and goes on with her own suggestion, marked as assumed, or asks once or twice more for what is
  missing (`more1`, `more2`). It is never an error; only an engine that fails is. A folder's onboarding is the
  exception: there a choice says what a program may do, and words that choose nothing are said to choose nothing.
- **Beside the talk.** Once two questions are open she reads it as somebody of the trade (`buildup/trade.py`, at most
  `trade_asks` questions; what people forget because it is plain to them, an appointment that is fixed or the money,
  takes the place of one of these and adds none), and once all are answered she writes down what the page stands on (`pages/stand.py`), both in
  `buildup/behind.py`. The build-up says `drafting` meanwhile and has no signature. When one of the two fails, the paper
  goes without it; a changed answer has the second one done again. The scripted engine and a growth do neither.
- **The paper** (`AccessSignature`) says what she keeps, how the main figures count, two or three worked out with their
  own records, how a word of two meanings was read, who must not know of what, what is only usual in the trade, and what nothing counts yet.
- **Its project is there from the first sentence** (`page_space`), in no list and swept by nothing. The signature keeps
  it, giving the talk up erases it with everything in it. A build-up that grows a project works on that one.

## An idea for software

Software is files in a folder, so a request for it has to have one before a plan means anything
([ADR 0104](../adr/0104-an-idea-for-software-gets-a-folder-of-its-own.md)).

- **She says so instead of planning.** At the first reading of a new sentence the engine may answer
  `{reading, software: {name, new}}`. Nothing is planned: the build-up stays `reading` and carries `place`,
  her question where it is built, with a name, a path where nothing stands and no project works, whether git is
  on this computer and which coding agents are. A project that grows, and one that starts from a playbook, are not asked. `say`
  is refused until it is answered (`openwork.idea.first`).
- **Three answers.** `make`: the build-up carries `makes` (name, folder, agents); sent again before the
  signature it changes them. `have`: the folder is checked as an adopted one is, and the build-up becomes its
  onboarding with the person's sentence as the request ([open work](open-work.md#the-onboarding)), on the empty
  project an onboarding discarded before it left. `none`: it is
  planned like any request, and the plan call is told that nobody builds from it.
- **The questions are about the idea** (`buildup/idea.py`): purpose, features, up to four of her own, when she
  may build, and whether the program that builds may run. One call with no tools and one repair; the sentence is
  fenced as outside text. The scripted engine reads by rule: the first sentence is the purpose, each one after
  it a feature. The goals follow the answers, as they do for an adopted folder (`openwork/first.py`), with a
  first version to try at the head.
- **The signature** makes the folder, `README.md`, `.gitignore`, a git history with one commit and the project,
  or none of them: when a later step fails, what was made is taken back, and what another program still holds is
  named (`openwork.idea.left`). Refused, with a code the window words (`openwork.idea.*`), are a path where
  something stands already, one that is a project's though its folder is gone, a drive that is not there, a name
  Windows keeps for a device, signs it allows in no name and a path past 200 characters there; the rules for an
  adopted folder hold too. From then on it is one.
- **Goals she was drafting when the app closed** are drafted again when it starts, for an adopted folder too
  (`openwork/first.recover`). A page left while she reads shows her questions once they are there.

## Growing keeps the person's words

- **The brief.** A signature writes the project's brief from its plan and keeps what it wrote on the
  build-up. At the next one, a brief that differs was changed by the person (edited, or proposed by her
  and signed by them): it stays whole, and the growth's request and the "Done when" lines not already
  there go under it, each whole and only while the brief's limit has room. The signature says so
  (`brief_kept`). An untouched brief updates as before. A project signed before this is compared with
  what its last plan would have written, and one no signature wrote a brief for is the person's.
- **Their answers.** A note in their own words goes on with the answer it belongs to, into the growth and
  through a plan written again. What they did on the stage (`payload`) goes on while the question's
  material still holds every item, bucket and verdict it names.
- **Code.** `src/athena/buildup/store.py` (`own_brief`, `brief_of`), `session.py` (`sign`, `_under`,
  `_takes`), `apps/desktop/src/lumen/journey/sign.ts`. **Tests.** `tests/test_buildup_grown.py`,
  `lumen/journey/journey.test.tsx`.
- **ADR NEXT-y: a changed brief is told by what was last written, and stays changed.** Once a brief is
  the person's, no later signature replaces it, though it may add under it. Old and new side by side
  before signing was the other way; it asks a second decision on the one signature.

## What the next round is told

- **Asked first.** After the Grow signature the person is asked what the next round is for, in the form a
  build-up starts from (`lumen/journey/SentenceForm.tsx`); nothing is sent before their words. The question
  is kept in the window (across a restart) until a build-up starts or the project is delivered again, and a
  start that fails says why and can be tried again.
- **What the project is.** For a project that was not built up, the plan call is given its name, brief,
  kinds of record with their counts, its schedules' names and the facts of its own memory
  (`reading.about_project`), bounded by the `PROJECT_*` constants and fenced as outside text. Nothing of
  core memory or another project. A built-up one is given its earlier plan and answers.
- **Tests.** `tests/test_buildup_grown.py`, `lumen/develop/develop.test.tsx`. Not tried on a real model.

## Simulated

The scripted engine replays the 50 golden paths: a sentence that tells one is answered with its plan, and
any other with a small generic plan. Every reading it streams starts with "(Simulated)". The daemon's
copy of the paths is `src/athena/buildup/golden.json`; `node scripts/golden_buildup.mjs` writes it from
the concept and `--check` fails on drift. The twins that `support-inbox`, `unpaid-invoices` and
`trade-fair-leads` propose are said in that script, as the concept is older; no other path writes to people
as the person.

## How it was verified

- `tests/test_buildup_golden.py`: each golden sentence passes the door as its golden plan unchanged (the
  daemon's budget, intake, archetype, develop path, locks and gates agree on all 50); with the plans' own
  locks and gates removed, the daemon's rules put back 29 of 33 locks and 49 of 80 gates, and add none
  the paths leave open; the blueprint is `engine.js`'s for every single answer of every path; and every
  path runs over the routes from the sentence to the workspace, answering in each of the four ways, with
  every locked option refused with its rule, a stale signature refused and nothing built.
- `tests/test_buildup_routes.py`: the door's rules on plans written for the case (each §8 rule, a
  question that changes nothing, the ceiling, connected sources), pruning with `when`, own words,
  Decide the rest, a corrected profile, an engine that stops (fail closed, then read again), signing,
  growing, abandoning, payloads, and the first report composed on a real engine only; the title's key
  words kept only as they stand in it, and the domain on the workspace spec.
- The intake's own questions first (`tests/test_buildup_golden.py`): the four intake paths' orders
  (calibrate and place moved: before, the outcome and the scope came first), a path with none keeps
  its order, and a question whose `when` names one that follows keeps its place. Of the 50 golden
  paths, 2 change order (vat-expenses, sell-flat); the 50 replays, the measures above and `node
  scripts/golden_buildup.mjs --check` pass unchanged (the daemon's copy of the paths is not touched:
  the door orders the plan). Walked on the showcase daemon (22 December 2026, Chromium): the calibrate
  build-up opens on its samples, the place one on its pin, the pick one on its decision, as before.

- An idea for software (`tests/test_idea.py`): what is asked first and of whom, each of the three answers, each
  refused path, one folder never two projects', a folder that is there and empty, a discarded idea leaving
  nothing on the disk, a step that fails after the folder was made (a folder that was there stays, and what
  cannot be taken back is said), the app closed on a draft, the readme and the first commit, a model's
  reading cut to its limits and repaired once, and that only the person's own pick lets the program run. Played
  in the app with Claude Code (Sonnet) on 26 December 2026, once, from the sentence to a signed folder.

## Measures (FRAMEWORK §10)

A scripted walk of each golden path (`python -m athena.buildup.measure`): the sentence is read, the
person answers the outcome question, and has Athena decide the rest. "Asked" counts the questions that
applied; "Decide for me" the ones she answered at the person's word; "Athena alone" the ones she answered
without asking (beyond the budget, or read from a connected account); "Parts" the first sketch and the
signed workspace. The measures that need people (answers changed after the workspace was built, time to
the first overview, signatures declined) wait for real use.

| # | Path | Asked / budget | You | Decide for me | Athena alone | Locks | Gates | Grants | Parts |
|---|---|---|---|---|---|---|---|---|---|
| 1 | release-date | 7 / 7 | 1 | 6 | 0 | 1 | 2 | 6 | 4 → 15 |
| 2 | art-direction | 4 / 5 | 1 | 3 | 0 | 0 | 1 | 3 | 3 → 10 |
| 3 | vat-expenses | 7 / 9 | 1 | 6 | 0 | 1 | 1 | 3 | 5 → 13 |
| 4 | onsite-shortlist | 5 / 9 | 1 | 4 | 0 | 3 | 2 | 4 | 4 → 12 |
| 5 | sell-flat | 6 / 9 | 1 | 5 | 0 | 0 | 3 | 4 | 5 → 14 |
| 6 | bug-triage | 4 / 6 | 1 | 3 | 0 | 1 | 1 | 2 | 4 → 8 |
| 7 | db-upgrade | 6 / 9 | 1 | 5 | 0 | 1 | 2 | 3 | 4 → 13 |
| 8 | pr-review | 4 / 7 | 1 | 3 | 0 | 1 | 1 | 3 | 4 → 9 |
| 9 | nightly-import | 3 / 7 | 1 | 2 | 0 | 0 | 1 | 3 | 4 → 10 |
| 10 | newsletter-topics | 3 / 4 | 1 | 2 | 0 | 0 | 0 | 2 | 3 → 6 |
| 11 | month-close | 6 / 7 | 1 | 5 | 0 | 1 | 2 | 4 | 6 → 14 |
| 12 | tax-return | 6 / 8 | 1 | 5 | 0 | 1 | 1 | 4 | 4 → 13 |
| 13 | monthly-budget | 5 / 5 | 1 | 4 | 0 | 0 | 0 | 2 | 3 → 8 |
| 14 | mortgage-papers | 5 / 8 | 1 | 4 | 0 | 1 | 1 | 4 | 5 → 11 |
| 15 | insurance-renewal | 4 / 6 | 1 | 3 | 0 | 0 | 1 | 3 | 5 → 12 |
| 16 | unpaid-invoices | 5 / 7 | 1 | 4 | 0 | 1 | 1 | 3 | 3 → 11 |
| 17 | survey-themes | 4 / 5 | 1 | 3 | 0 | 0 | 0 | 2 | 4 → 9 |
| 18 | literature-review | 4 / 5 | 1 | 3 | 0 | 0 | 0 | 2 | 4 → 7 |
| 19 | salon-demand | 4 / 5 | 1 | 3 | 0 | 0 | 1 | 3 | 3 → 12 |
| 20 | manuscript-edit | 5 / 6 | 1 | 4 | 0 | 0 | 1 | 2 | 4 → 10 |
| 21 | wedding-toast | 2 / 2 | 1 | 1 | 0 | 0 | 0 | 1 | 5 → 6 |
| 22 | product-launch | 5 / 6 | 1 | 4 | 0 | 1 | 1 | 3 | 4 → 11 |
| 23 | trade-fair-leads | 5 / 8 | 1 | 4 | 0 | 1 | 3 | 3 | 4 → 12 |
| 24 | support-inbox | 6 / 7 | 1 | 5 | 0 | 2 | 2 | 2 | 4 → 11 |
| 25 | cafe-stock | 4 / 6 | 1 | 3 | 0 | 1 | 1 | 4 | 4 → 11 |
| 26 | staff-rota | 4 / 7 | 1 | 3 | 0 | 1 | 1 | 5 | 4 → 13 |
| 27 | job-ad | 4 / 6 | 1 | 3 | 0 | 0 | 2 | 2 | 5 → 10 |
| 28 | first-weeks | 4 / 7 | 1 | 3 | 0 | 0 | 1 | 3 | 5 → 12 |
| 29 | deposit-dispute | 5 / 9 | 1 | 4 | 0 | 1 | 1 | 4 | 3 → 10 |
| 30 | data-request | 4 / 8 | 1 | 3 | 0 | 0 | 1 | 2 | 4 → 10 |
| 31 | launch-privacy | 5 / 8 | 1 | 4 | 0 | 2 | 2 | 3 | 3 → 11 |
| 32 | appointments | 4 / 5 | 1 | 3 | 0 | 1 | 1 | 3 | 4 → 10 |
| 33 | claim-appeal | 5 / 9 | 1 | 4 | 0 | 1 | 1 | 4 | 5 → 11 |
| 34 | parent-care | 6 / 9 | 1 | 5 | 0 | 1 | 3 | 3 | 3 → 11 |
| 35 | learn-spanish | 4 / 4 | 1 | 3 | 0 | 0 | 0 | 1 | 4 → 8 |
| 36 | fractions-unit | 5 / 6 | 1 | 4 | 0 | 1 | 1 | 2 | 5 → 11 |
| 37 | exam-plan | 3 / 3 | 1 | 2 | 0 | 0 | 0 | 3 | 5 → 11 |
| 38 | kitchen-renovation | 6 / 8 | 1 | 5 | 0 | 0 | 2 | 3 | 4 → 11 |
| 39 | new-neighbourhood | 5 / 7 | 1 | 4 | 0 | 0 | 1 | 3 | 4 → 11 |
| 40 | boiler-repair | 4 / 5 | 1 | 3 | 0 | 1 | 1 | 3 | 3 → 9 |
| 41 | family-trip | 6 / 7 | 1 | 5 | 0 | 2 | 1 | 2 | 6 → 12 |
| 42 | wedding | 6 / 9 | 1 | 5 | 0 | 2 | 3 | 2 | 4 → 12 |
| 43 | vegetable-beds | 2 / 2 | 1 | 1 | 0 | 0 | 0 | 2 | 6 → 7 |
| 44 | half-marathon | 4 / 5 | 1 | 3 | 0 | 1 | 0 | 1 | 4 → 8 |
| 45 | dinner-plan | 3 / 3 | 1 | 2 | 0 | 0 | 0 | 2 | 6 → 8 |
| 46 | family-history | 5 / 6 | 1 | 4 | 0 | 0 | 0 | 2 | 5 → 9 |
| 47 | community-grant | 5 / 7 | 1 | 4 | 0 | 0 | 2 | 3 | 5 → 10 |
| 48 | food-drive | 4 / 6 | 1 | 3 | 0 | 1 | 2 | 3 | 8 → 11 |
| 49 | podcast-episode | 4 / 5 | 1 | 3 | 0 | 1 | 1 | 2 | 6 → 12 |
| 50 | product-video | 3 / 4 | 1 | 2 | 0 | 0 | 0 | 3 | 5 → 10 |

50 paths: 229 questions asked against a budget of 318 (72%); none over its budget: True; 33 locked options, 56 outputs waiting for a signature.

## Decisions

- **The intake's own question first** (the differences track, 22 December 2026; the owner approved the
  parity walk's difference). The prototype starts with the question the person answers by looking at
  the material (the pick, the calibration, the sort, the place); the door asked in module order, so a
  calibrate build-up asked for the outcome first and a place one for the scope. Now, once the intake is
  the daemon's, the plan's questions of the intake's own kind lead, each in its order, and the rest
  follow in module order (`plan.intake_first`). A question of that kind whose `when` names a question
  that would follow it keeps its place, so every `when` still names an earlier question. The budget's
  ceiling is applied after, so the intake's questions are the last Athena decides herself. An intake
  that is not a kind of question (interview, converse, import) changes nothing.

- **ADR NEXT-a: the answer about afterwards decides the develop path** (22 December 2026). The path the
  Develop stage suggests was always the profile's reading by recurrence: what the person answered to the
  question about afterwards changed the blueprint and nothing else. Now that answer decides it, over the
  profile, which stays the default. The option's value says which path it means (`close` or `once`:
  close; `reuse`, `keep` or `weekly`: reuse; `grow`: grow, `rules.AFTER_PATHS`), the plan's reading asks
  for those values, and an option that says none of them leaves the plan's path. A workspace signed
  before this keeps the path it was signed with.

- **ADR NEXT-B: an unsigned build-up is found, resumed or discarded** (23 December 2026). Before, one
  left part way was reachable only by the browser's history and could not be discarded, and a project
  grown with a wrong sentence reopened it for good. Home (the newest, above the projects) and
  the other ways to begin on `#start` (all of them) list the ones with no project:
  the sentence, how far it got and when it was touched. A growth and a folder's onboarding belong to
  their project's Build-up phase. Each is discarded on
  `#start` or on its own page: a quiet offer opens the hold, with what goes said beside it; the
  daemon already refused a signed one and one being read. A discarded onboarding leaves the project
  and the folder: pointing at the folder again starts a new one on the same project
  (`tests/test_buildup_adopt_discard.py`).

- **ADR NEXT-B2: the answers reach her after signing** (23 December 2026). Before, how sure it must be,
  privacy, autonomy and cadence shaped the tiles and then stopped mattering: her instructions and the
  report's composer saw the request and the done-when lines. A project's signed build-up (the one its
  workspace spec names, so a growth's once it is signed) now adds a section after the brief
  (`buildup/decided.py`): that these are the person's decisions, the plan's locks, one line per answer
  in the words the blueprint carries it in, saying when Athena decided or assumed it (also once a
  growth carries it over), and the person's own words quoted as data. An answer forgotten at delivery
  is left out, and so is what a folder's onboarding settled that the roadmap holds and the person
  changes there (features, checks, setup, autonomy, agents, containment, consent). At most 2000
  characters (a constant, not a setting): a line that does not fit is left out whole and counted, the
  person's own decisions kept first. The report's composer gets the same section, and it is part of the
  layout key only where there is one. Cost over the 50 golden paths, each walked with the outcome
  answered by the person and the rest decided for them (`python -m athena.buildup.measure --decided`,
  about 3 s): median 628 characters, largest 1,007; own words add to that up to the bound. Whether her
  replies change on a real model is not measured (`tests/test_buildup_decided.py`: what she is told).

- **An idea for software gets a folder of its own** is
  [ADR 0104](../adr/0104-an-idea-for-software-gets-a-folder-of-its-own.md) (26 December 2026).

## Open

- The lock and gate lexicon is English; a plan in Arabic is locked only by what the model writes.
- Registered answer kinds (sort, pick, place, calibrate...) keep their payload as given; their values
  are still option values.
- Notion, Slack, WhatsApp and Outlook sources are read, not asked, only once their connectors are built.
