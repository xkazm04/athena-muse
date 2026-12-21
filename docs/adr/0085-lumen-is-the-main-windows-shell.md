# 0085 - Lumen is the main window's view of a project, inside the booted app

Status: accepted
Date: 2026-12-21

## Context

The Lumen preview (2026-12-20) took the whole window over before the app booted and ran on one mocked
project. The port makes Lumen the real thing: the person's own projects, her real turns, the gate's real
cards. Several wave 1 tracks build its stages at once (the setup, a build-up, the Use workspace, Develop,
the showcase), so they need one frame to build into, not five.

The prototype offered three places for Athena's replies to compare (Floating, Header, Corner), and the
owner kept all three behind a setting. Some of the person's choices (the palette, the locale, the reply
placement) are not on the wire yet; the contract track is adding them.

## Decision

1. **Lumen renders inside `Shell`, after boot,** on the same stores and the same event stream as the
   older pages. The pre-boot takeover is gone; a project opens in Lumen from the projects list and from
   the bar's Lumen button.
2. **Its addresses:** `#p/<spaceId>/<phase>` (Build-up, Use, Develop) and `#setup/<step>`. `#lumen`
   opens the active project, else the first. The older pages (the surface, projects, a project's classic
   page, chores, twins, her book, devices, settings) stay reachable from the bar's Pages menu until each
   has a place in Lumen.
3. **The shell owns the frame; a track owns a stage.** The shell draws the bar, the stage head and panel
   grid, the dock, her voice, the lens and threads, the signature sheet, the keys and the routes. A
   track registers a `StageOwner` for its stage and uses `useLumen()` and the stage hooks
   (`apps/desktop/src/lumen/shell/README.md`). Until a track registers, the shell draws a stand-in that
   says the stage is planned and where its work is done today; the Use stand-in already reads the
   project's live report, each part a labelled placeholder with its figure and records.
4. **One keyboard owner:** Escape steps back one thing (sheet, popover, layer, pointing); B, U and D step
   the phases; `/` focuses the question box; Alt points. A stage's own key handler is asked first.
5. **Her replies have three placements behind the Replies chip,** Floating by default. A question streams
   `/run` with the open project's id into the chosen placement and honours `turn_id` and `seq`
   (ADR 0050).
6. **The trusted frame lists the project's waiting cards and decides them through `/decisions`** with a
   full hold. It says what was checked and that her words are simulated when the engine is scripted.
7. **Choices not on the wire yet are read through an adapter** (`lumen/prefs.ts`): the settings view's
   field once the contract carries it, else what this window kept, else the default. A choice is kept in
   the window and handed to `setPrefsPersist`, a no-op until the settings routes exist.

## Consequences

- A new project still lands on its classic page, where its records are chosen, until the build-up stage
  is built.
- The early preview's folder stays until the pages track retires it; only its takeover is gone, and its
  tests render it directly.
- Wave 1 tracks change `src/lumen/stages.tsx` and their own folders, not the shell.
