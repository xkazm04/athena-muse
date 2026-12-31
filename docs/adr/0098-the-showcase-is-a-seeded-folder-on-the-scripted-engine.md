# 0098 - The showcase is a seeded folder on the scripted engine, not a separate front end

Status: accepted
Superseded in part by [ADR NEXT-up](NEXT-up-every-question-is-asked-in-words.md): the kinds answered on material are gone.
Date: 2026-12-22

## Context

The prototype (`docs/concepts/next-gen-ui/lumen/`) shows five projects: Relay, Eldervale, Papertrail,
Forma and Vinohrady. The owner wants them as a labelled showcase in the desktop app, for demonstrations
and for comparing the port with the prototype.

There are two ways to build it. A separate front end, with mock data in the window, would drift from
the product: its panels would not be the product's panels, and its figures would come from no records.
The other way is the product itself on data made for the purpose. That way needed three gaps closed:

- Golden paths 2 to 5 in the daemon's copy (`src/athena/buildup/golden.json`) had no material. Their
  pick, calibrate, sort and place intakes fell back to plain choices.
- A material item can name a file, but no route served a file's bytes.
- The scripted engine never called `show_blocks`, so a simulated turn showed no reply parts.

## Decision

1. **The showcase is the product on a seeded folder.** `scripts/showcase_fixture.py <folder>` keeps
   the five projects through the daemon's own code: spaces, build-ups, signature cards with the
   executor the app uses, receipts, files, records, and reports arranged through the composer's door.
   Each project is at one phase:
   - Relay, Forma and Vinohrady are in Use, each built up from its golden path and signed.
   - Eldervale waits at the first question of its build-up. The pick intake draws three frames, which
     the project holds as files.
   - Papertrail is delivered, with three signed cards and their receipts, so Develop has an outcome.
2. **Its data comes from the prototype and says simulated.** Names and figures come from the
   prototype's `shared/data-*.js`, and every project, person and party is named "(simulated)".
   Relay's forecast is the prototype's own Monte Carlo, ported bit for bit with the same generator and
   seed: p 0.257, median ship day 18 and promise day 20, as in a browser. Each simulated schedule is
   kept as a reading.
   - Times are counted from the moment Relay was first made, so a second run changes nothing.
   - The past is dated by moving the times of rows the seed itself made. Papertrail was made weeks
     ago and its batches ran on two days; the daemon stamps everything "now".
3. **The scripted engine plays it** (`src/athena/engine/showcase.py`). The engine recognises a
   showcase project by its name and by the mark "Showcase project, simulated." in its brief.
   - To the composer, it answers with the project's arranged report.
   - A chat turn is routed by its words to the dock's three prompts: where it stands, what waits, what
     next. The engine answers with a line, one `show_blocks` call of one to three parts from the chat's
     kit, and a closing line.
   - The parts add what the report does not already show.
   - Every reply begins "(Simulated)". No line holds a figure: the daemon counts every number from the
     records. Any other project gets the scripted engine's usual answers.
4. **The intakes carry their material.** `docs/concepts/next-gen-ui/golden/intakes.js` holds paths 2
   to 5's material, ported from the prototype's flows and the journey's test fixtures.
   `scripts/golden_buildup.mjs` folds it into `golden.json` as each question's `intake`, and the golden
   engine's own copy keeps its four kinds. The daemon draws each question with its kind, material and
   words.
   - A golden multi drawn by an intake says `material.extra.many`. A sort does too. The door then
     takes several values from it and allows required options (`rules.many`).
5. **A file is served whole.** `GET /spaces/{id}/files/{file_id}` (`space_file`) answers a project
   file's bytes with its media type, found by the file's id within that project. The journey shows a
   material item whose `file` names a picture the project holds (`journey/files.ts`); any other item
   stays a drawn plate.
6. **It starts apart from a person's data.**
   - `pnpm app:showcase` makes a fresh folder under the temp directory and seeds it. It then starts
     the app on the scripted engine, with no model key in its environment.
   - `pnpm app:showcase:browser` serves the folder to a browser at `?daemon=&token=`.
   - The seed refuses a folder that holds any project it did not make.
   - A showcase window (`VITE_ATHENA_SHOWCASE=1`, dev only) opens on the projects rather than the
     first run. The bar's Simulated chip and the build-up's kicker label it, as they label any
     simulated engine.

## Consequences

- The showcase is only as rich as the report kit. Where a generic panel reads sparser than the
  prototype's bespoke one, that gap belongs to the Use workspace's design, not to the showcase's data.
  Two examples: Relay's critical path, and Vinohrady's map of the listings.
- A change to the kit, the composer's door or `show_blocks` reaches the showcase at once, and
  `tests/test_showcase.py` fails if a part no longer passes the door or has nothing to show.
- The scripted engine now shows reply parts, but only in a project the showcase seeded. ADR 0022's
  rule that the simulated engine never calls it still holds everywhere else.
- `golden.json` is written from `paths.js` and `intakes.js` together. Changing either means running
  `node scripts/golden_buildup.mjs`, and `--check` fails until it is run.
