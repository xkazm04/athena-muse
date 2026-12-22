# Lumen preview - the next design in the app, on one mocked project

Built 2026-12-20. Design: the Lumen prototype in `docs/concepts/next-gen-ui/`. A trial of whether the prototype's quality carries into the desktop app; nothing in it is wired to the service or to a real project.

Since 2026-12-21 Lumen itself is the main window's view of a project ([Lumen](lumen.md), ADR 0085): the bar's Lumen button and `#lumen` open the person's own project there, and this preview no longer takes the window over. Its fonts moved to `src/lumen/fonts/`. **Retired 2026-12-22** (ADR 0099): the bar's Lumen button and `main/lumen/` are removed with their tests; what follows describes the trial as it was, and its code is in git history.

## What it does

A **Lumen** button in the bar (beside the project pill and the engine lamp) opens `#lumen`: the whole window becomes the Lumen stage over Relay, a fictional release-readiness project asking *Can we ship 1.0 on 18 March?* The bar's exit, or the browser's Back, returns to the page the button was pressed on. The preview opens even when Athena's background service is down: it needs nothing from it.

On the stage, Athena:

- **reads her sources** (tracker, CI, beta, runbooks, mail chips light as she reads) and **composes five panels** into reserved outlines: the critical path, the forecast, the levers, the signals and the agents at work;
- **narrates** in the dock while her **lens** (a glowing point with a label) moves to what she is talking about, and **threads** tie a claim to its evidence (the 26% dial to the Sync node; a lever that backfires to the stream it moves the date to);
- **simulates 2,000 schedules**: drops fall into the histogram and the dial rolls to the chance of the target date;
- leaves **what leaves the computer** in the signature dock: a reply to the client, drafted to propose a date without promising one, and later a reviewed patch to merge. Each opens a **trusted frame** (its fields, an editable message, the checks it passed) and is signed by **holding** the button; the receipt says it is simulated and nothing was sent.

Levers re-forecast at once, with the change in points of chance beside each; prepared questions ("Apply descope + freeze", "Why does lending Diaz hurt?", ...) play as short scenes; point mode (or Alt and click) adds a labelled thing to a question; **Blueprint** shows each panel's saved component, binding and source; **Skip** finishes the opening at once and **Replay** starts it again. Every screen says **Simulated**.

## How it works

- `apps/desktop/src/main/lumen/relay.ts`: Relay's fictional records and the forecast, a seeded Monte Carlo over eight weeks of each stream's pace (2,000 runs; a lever selection is computed once). Lever impacts are measured on the same runs as the dial.
- `Lumen.tsx`: the frame (a 900 px design height scaled to the window, at least 1,280 design px wide), the bar, the head, the opening script, the prepared questions, the dock and the trusted frame. `RelayPanels.tsx`: the five panels. `parts.tsx`: the rolling number, sparkline, typed text and hold-to-sign.
- `stage.ts`: the lens, the threads and the typed narration as an imperative layer the script drives, so light moves over React's panels without a render per frame.
- `lumen.css`: the prototype's sheet, every class `lx-` and every rule under `.lx`, so it and the app's own primitives never meet. Geist and Geist Mono (SIL OFL 1.1, licences beside the files in `src/lumen/fonts/`).
- `entry.tsx`: the bar's button, which now opens the project in Lumen.

## What did not carry over as is

- **Type scale.** Lumen sets text as small as 10.5 px (mono labels) and its own px sizes; the main window holds to `--fs-*` tokens and a 12 px floor (ADR 0016). The preview keeps Lumen's scale inside its own sheet; adopting the design would mean reconciling the two.
- **Theme.** Lumen is night only, with each project's accents; the app's Look setting does not reach it.
- **Copy.** The prototype's opening said "59 points left" in the tracker; the records sum to 41, and the preview now says so from the data.

## Verified

- `lumen/lumen.test.tsx`: the model (26% as planned, the sync engine critical, descope and freeze above 85%, lending Diaz lowering the chance and moving the date to Storage, impacts on the forecast's own runs, a reply that never promises an uncertain date); the preview needing no service and Skip laying out all five panels; a lever re-forecasting and saying by how much; nothing signed until the hold, then the receipt; its exit.
- Driven in Chromium at 960 x 640, 1280 x 720, 1280 x 800 and 1920 x 1080: no errors, no requests beyond the dev server, no panel clipped, the bar fits.
