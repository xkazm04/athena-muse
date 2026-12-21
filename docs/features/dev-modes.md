# Dev modes - inspect an element's source, start empty as a first-time person

Built 2026-12-21 ([ADR 0065](../adr/0065-two-dev-modes-inspect-and-empty.md)). For developers only:
neither mode is in a build.

## Use them

```bash
pnpm -C apps/desktop app:inspect        # the app, each element carrying its source
pnpm -C apps/desktop app:empty          # the app on a fresh data folder, as a first-time person
pnpm -C apps/desktop app:empty:inspect  # both
pnpm -C apps/desktop dev:inspect        # the inspect dev server alone, for a browser
```

The launcher's words combine as `node scripts/app.mjs [inspect] [empty] [keep-keys] [plan]`, run from
`apps/desktop`. `plan` says what would start and starts nothing.

**Inspect.** In either window, press `;` then `i` to arm the inspector. Esc leaves it.

| Action | What it does |
|---|---|
| Hover | Outlines what a copy would take and labels it with its reference |
| Right-click | Copies the file that used the element, such as `apps/desktop/src/main/onboarding/FirstRun.tsx:117`. It passes over shared parts in `src/ui`, `src/theme` and `src/lib`. Paste the reference into Claude Code |
| Alt+right-click | Copies the element itself, often inside a shared part |
| Shift+right-click | Copies the same, with the element named: `...FirstRun.tsx:117 <button> "Connect Muse"` |
| Click a row in the panel | Copies that file of the chain |
| Left click | Still works the app while the inspector is armed |

**Empty.** The app starts on a new folder under the system's temp folder, `athena-empty/<run>`. The
terminal prints the folder's path.
- The data folder starts empty and so does the windows' storage, so the first run shows: welcome,
  connect, ready.
- The shell's model keys and engine choices (`META_API_KEY`, `ANTHROPIC_API_KEY`, `ATHENA_ENGINE` and
  the rest of that list) are left out, so the first run asks for a key. The terminal names the
  variables it left out, never their values. Add `keep-keys` to keep them.
- Your own data folder and flags are untouched. The run's folder stays after the app closes, and is
  cleared when the next empty run starts.

## How it works

- **The inspect pass.** `apps/desktop/scripts/inspect/source-loc.mjs` is a Babel pass, run as a Vite
  plugin on the dev server only.
  - It stamps each host element of `apps/desktop/src` with
    `data-loc="<path from the repo root>:LINE:COL"`. Components are left alone.
  - `apps/desktop/vite.inspect.config.mjs` extends `vite.config.ts` and puts the pass first, ahead of
    the React plugin's Fast Refresh pass, which reprints the module. It also sets
    `VITE_ATHENA_INSPECT`.
  - `src-tauri/tauri.inspect.conf.json` makes `tauri dev` serve through that config.
- **The overlay.** `apps/desktop/src/lib/dev/locate.ts` holds the pure reading of the stamped chain.
  `Inspector.tsx` is the overlay. `devModes.ts` mounts the overlay, called by each window's entry,
  only in inspect mode.
- **The empty run.**
  - `apps/desktop/scripts/app.mjs` is the launcher. Its `plan` is pure.
  - The Tauri shell reads `ATHENA_DATA_DIR` in place of the app's data folder
    (`src-tauri/src/daemon.rs`, `data_dir`).
  - `apps/desktop/src/lib/local.ts` suffixes window storage keys with the run's id (`@empty:<run>`) and
    drops what earlier empty runs kept.

## Verified

- **Desktop tests:**
  - `apps/desktop/src/lib/dev/sourceLoc.test.ts`: host elements stamped with their repo path, line and
    column; components and an element already stamped left alone; TypeScript kept; only the app's own
    source; the pass ahead of the React plugin.
  - `locate.test.ts`: the chain, the file that used a shared part, the copied reference.
  - `Inspector.test.tsx`: `;` then `i` arms and Esc leaves; nothing while typing; the chord's `i` kept
    from the app's keys; right-click, Alt, Shift and the panel's rows; a right-click untouched when
    disarmed.
  - `app.test.ts`: the launcher's plans and refusals.
  - `apps/desktop/src/lib/local.test.ts`: per-run keys and the pruning.
- **Shell:** `cargo test daemon::tests` checks that `ATHENA_DATA_DIR` replaces the data folder, and
  that an empty or missing value keeps the app's own.
- **Driven in headless Edge** at 1280 x 860, over the inspect dev server and a daemon on a fresh
  folder:
  - The first run's welcome showed with empty window storage, and 66 elements carried their source.
  - `;` then `i` armed the inspector, and Esc left it.
  - A right-click on "Connect Muse" put `apps/desktop/src/main/onboarding/FirstRun.tsx:117` on the
    clipboard, read back. Line 117 is that button's `<button`.
  - Every stamp the dev server put on the app's components was checked against its source: 3,180
    stamps in 95 component files, each `LINE:COL` the `<` of its element, with 0 mismatched.
- **Build:** a production build holds no overlay chunk, no `data-loc` and no inspect flag.

## Open

- `app:empty` has been checked through its parts: the launcher's plan, the shell's override, the
  windows' storage, and a daemon on a fresh folder in a browser. The whole Tauri app in empty mode has
  not been driven by a test.
