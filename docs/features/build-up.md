# The build-up - one sentence becomes a project, question by question

Built 2026-12-21 (the port's wave 1, the build stage). Design: the Lumen prototype in
`docs/concepts/next-gen-ui/` ("key to master"). Decisions: ADR 0080 (the build-up and its schema), ADR
0092 (how Lumen draws it).

## What it does

- **Start.** `#start` asks "Tell me in one sentence what you need." Enter reads it: Athena says what she
  understood and how many questions decide what she builds, and a first sketch of the blueprint appears
  with question marks where the answers go. `#build/<id>` resumes; `#p/<id>/build` goes on with a growth
  still open, else shows the build-up the project was signed from (the one its workspace spec names)
  with a way to grow it, else offers to grow the project with one. A signed one's answers are read,
  not changed. An unsigned one is discarded there with a hold, with what goes said beside it.
- **Where shall I build it?** Asked before anything else when the sentence asks for software
  ([ADR 0104](../adr/0104-an-idea-for-software-gets-a-folder-of-its-own.md)). The card holds a name and the folder
  she would make, both to change (the path follows the name until the person writes one), and three ways on:
  **Make a folder for it**, **It has a folder already** and **Only plan it here**. A path typed at the dock is
  the second. Without git the first is off, with what to do and **Look again**; without a coding agent it says
  that building waits. The questions after it are about the idea. Its last card says how many pieces come one
  after another and in which folder, with **Change**. The signature starts with the person's own words; after it
  she says that the folder is there, that nothing is built yet, and what starts the work.
- **The question card.** One question at a time, with why she asks it and what she suggests and why.
  Kinds: a choice, a choice of several with the options that are needed kept, a scale, and an
  assumption ("Not quite" opens the alternatives). A locked option shows its rule. Hovering or focusing
  an option previews its effect: the parts it adds come in dashed, the parts it drops are struck, and
  her picture says what it would mean. Digits pick, Enter confirms.
- **The ways out.** Decide for me, Not sure yet (she assumes and says so), In my own words, and Decide
  the rest.
- **What is settled.** The answers, each changeable (changing one removes what depended on it and says
  so); a line with what the last answer put in the blueprint, and Show; the questions still to come;
  "✓ n of m".
- **Five intakes.** Interview (the center column between her picture and the blueprint), and pick,
  calibrate, sort and place, which take the panel's width for their material: candidates to pick,
  examples to grade on a scale, criteria to sort into rows, and a place on a map with its floor or the
  papers at hand.
- **The blueprint.** Drawn as the plan's archetype: a flow, a pipeline, a matrix, a canvas or a map
  (ledger and timeline drawn simply); it redraws with each answer, and an output that needs the person
  is marked with a lock. B opens it whole beside her full picture (what you get, when it is done, what
  she does and what you decide, what stays behind the scenes, and how she read your request, each
  dimension correctable); a pill, Enter or Escape returns to the question.
- **One signature.** When the plan is ready she summarises it and the trusted frame holds one item:
  read-only access to the chosen sources, what was checked, the steps that wait for the person, and
  what she assumed. Holding signs it; the tiles glide into the panels of Use, which stand empty until something
  goes in, and the signed build-up says "Set up", never "Built" (ADR 0106). A build-up that grows a
  project names that project in its head and its signature, not the plan it replayed; when the person
  changed that project's brief, it says the brief stays as they wrote it
  ([buildup.md](buildup.md#growing-keeps-the-persons-words)). The
  project opens a moment after signing, unless the person has gone to another page meanwhile.
- **What it keeps, and when its page is arranged.** The project keeps the record kinds its panels can
  be filled from, and calls no model for its report until a record arrives
  ([report.md](report.md#a-built-up-page-fills-as-the-first-facts-arrive)).
- **Whole words** (the golden walks, 22 Dec 2026; [golden-walks.md](golden-walks.md)).
  - Blueprint names and answer values wrap rather than end in an ellipsis.
  - The person's sentence beside the card's title steps aside whole when the head has no room.
  - What she understood reads whole.
  - A timeline in the narrow wing sets its milestones two to a row, each with its whole name.
  - A flow in the narrow wing keeps every tile's name whole: where a short window leaves less room than
    the names need (1280 × 720, the Ready card's blueprint), the wing scrolls rather than cutting the
    workspace's tiles to slivers (the parity walk).
  - The Ready card's steps and carried-over lines give way and scroll, so its action stays in view.
- **States.** Reading; refused, with Try again; an engine that cannot run, with its reason and the way to
  Settings; planned, while the daemon's routes are not built.

## How it works

- `apps/desktop/src/lumen/journey/`: the stage (`Stage.tsx`), the session against the daemon
  (`session.ts`), the card and its kinds (`Card.tsx`, `kinds/`), the answers and ways out (`Ask.tsx`,
  `Answers.tsx`), the blueprint and its archetypes (`Blueprint.tsx`, `archetypes/`), her picture
  (`Picture.tsx`), the signature (`sign.ts`), the registry of kinds, intakes and archetypes
  (`registry.ts`, `register.tsx`), and the plan's rules for previews the daemon did not send
  (`rules.ts`).
- The words are in `src/lumen/locale/en.journey.ts`. Her own lines at the end, on deciding the rest, on
  reopening a question, on why she asks and on what she reads have voice lines beside them (`.say`), said
  once speaking is on while the text shows whole ([voice](voice.md#decisions)).
- `journey/testing/`: the prototype's five paths, a fake engine and its wiring, for tests and the
  browser walk only.
- The daemon's golden paths (`src/athena/buildup/golden.json`) carry the intakes of paths 2 to 5 with
  their material, from `docs/concepts/next-gen-ui/golden/intakes.js` (ADR 0098). The scripted engine
  draws pick, calibrate, sort and place with the prototype's candidates, scans, criteria and map. A
  golden multi drawn by an intake says `material.extra.many`, and the daemon takes several values from
  it (`buildup/rules.py`, `many`).
- A material item whose `file` names a picture the project holds shows that picture
  (`journey/files.ts`). The picture comes from the project being grown, or else the one built, through
  `GET /spaces/{id}/files/{file_id}` (`space_file`, ADR 0098). Every other item stays a drawn plate.

## Verified

- `journey/journey.test.tsx`: starting from a sentence; hover previews, the daemon's own preview used
  when sent; answering, changing, reopening; a multi with needed options; decide, assume, decide the
  rest; the signature, signing and the stale revision; the whole blueprint with B, Enter and Escape; a
  profile correction sent as `say {profile}`; digit keys; planned (501), engine stopped (503),
  unreachable and refused answers.
- `openwork/idea.test.tsx`: where an app is built: the name and the path that follows it, each of the three ways
  and what the daemon refuses, a path at the dock, no git and no coding agent, the folder changed before the
  signature, what the signature shows, and what she says after it.
- `journey/kinds/*.test.tsx`: each intake's kind answers with values and payload, by mouse and by keys.
- `tests/test_buildup_golden.py`: each of paths 2 to 5's intake questions passes the daemon's door with
  its kind, material and view, and takes the golden question's suggestion. A drawn question takes
  several values, or required options, only when its material says so.
- `places/unfinished.test.tsx`: the unfinished build-ups on every project's page and the newest on
  Home, resumed, discarded from the list, from its own page and from a project's Build-up phase, and the signed build-up
  in that phase with no "no build-up on record" after signing. The fake lists what the daemon lists
  (the unsigned ones), so the old phase fails these.
- `journey/files.test.tsx`: only the names the window does not already hold are asked for, a picture
  the project holds replaces its plate, and a file that is not a picture, a build-up with no project or
  a refusal all leave plates. `tests/test_space_file.py`: a file comes back as its bytes with its media
  type (`.webp` included), and only from its own project while its bytes are kept.
- A browser walk of all five paths, start to signature, at 1280 × 720, 1366 × 768, 1440 × 900 and
  1920 × 1080, against a real daemon on loopback for the project the signature creates: no text under
  12 px, nothing clipped or overlapping, no console errors, no request beyond loopback.
