# 0065 - Two dev modes: inspect shows each element's source, empty starts as a first-time person

Status: accepted
Date: 2026-12-21

## Context

While the next design is prototyped, two things slow the work on the desktop app.

- **Naming an element.** A request such as "move this button" has to be turned into a file and a line
  by hand. React 18 keeps no source location on its fibers that a tool could rely on, so the running
  app cannot name an element's source by itself. The personas repo solved this with a dev-only inspect
  mode, and this decision follows its shape.
- **Seeing the first run.** Showing onboarding again means emptying the person's data folder. The
  windows also keep a "skipped the first run" flag in the webview's storage. That storage is shared by
  every dev run of the app, so emptying the data folder is not enough: the flag still hides onboarding.

## Decision

1. **Inspect mode stamps elements with their source at transform time, on the dev server only.**
   - A Babel pass (`apps/desktop/scripts/inspect/source-loc.mjs`) adds
     `data-loc="apps/desktop/src/.../File.tsx:LINE:COL"` to each host element of the app's own source.
     It skips components, which need not pass the prop on.
   - The path is written from the repo root, so a copied reference opens as it is in Claude Code
     started at the repo root.
   - The pass lives in its own config, `apps/desktop/vite.inspect.config.mjs`, which extends
     `vite.config.ts` and runs first. The React plugin's own Babel pass (Fast Refresh) also runs at the
     `pre` stage and reprints the module, so a pass after it would read the reprinted lines.
   - `vite.config.ts` is unchanged, and a plain `pnpm dev` pays nothing.
2. **The overlay is mounted only in inspect mode.**
   - Each window's entry calls `startDevModes()`. It mounts the overlay (`apps/desktop/src/lib/dev`)
     only when `import.meta.env.DEV` holds and the inspect config has set `VITE_ATHENA_INSPECT`.
   - `;` then `i` arms the overlay; it is captured on the window, so the stage's own `i` never sees the
     chord. Esc leaves.
   - Right-click copies the file that used the element (past `src/ui`, `src/theme` and `src/lib`).
     Alt+right-click copies the element itself, and Shift adds the element's name. Left clicks still
     reach the app.
3. **An empty run gets its own data folder, environment and window storage.**
   - The Tauri shell takes `ATHENA_DATA_DIR` in place of the app's data folder. The daemon already
     takes `--data`, so no Python changed.
   - `apps/desktop/scripts/app.mjs empty` names a fresh folder per run under the system's temp folder,
     and clears the folders of earlier runs when the next one starts.
   - It leaves the shell's model keys and engine choices out of the app's environment, so the first
     run asks for a key as it would for a new person. `keep-keys` keeps them.
   - Window storage keys get a per-run suffix (`apps/desktop/src/lib/local.ts`), and keys from earlier
     empty runs are dropped. The person's own flags are never read or changed.
4. **Neither mode reaches a build.** The stamping pass applies to the dev server only, and the
   overlay's import sits behind `import.meta.env.DEV`. A production build was checked to contain no
   overlay chunk and no `data-loc`.

## Consequences

- `@babel/core` is a declared dev dependency of the desktop. It was already installed through the
  React plugin.
- Inspect mode transforms every component twice, so the dev server is slower in it than in plain dev.
- An empty run still sees what this computer has: Muse Code or Claude Code on the path, and the
  operating system's own settings. It starts without data, not without a computer.
- An empty run's folder is kept after it closes, so what a first run wrote can be read. It goes when the
  next empty run starts.
- Every dev mode serves on port 1420, the Tauri dev URL the daemon admits. Only one runs at a time.
