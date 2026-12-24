---
product: "Athena on Muse"
stack: "Python 3.12 daemon (uv, Starlette, SQLite) + Tauri 2 / React 18 / TypeScript desktop"
vault: []                      # -> <main checkout>/.perfect/, git-ignored; never inside a worktree, which is removed
vault_subdir: Perfect
base_branch: port/integration  # until the Lumen port reaches main; then main
wave_size: 3
lot_caps: {}
pool_target: 10
round_shape: round
cooldown_rounds: 2
commit_format: "type(scope): sentence"   # AGENTS.md; the scope is the area, never the word perfect
context_map: context-map.json
active_runs_ledger: ""         # none; read `git worktree list` and each live tree's `git status` instead
locale_count: 2                # English and Arabic
---

# /perfect overlay for Athena on Muse

## Gates

- always, parts that do not depend on each other side by side: `node scripts/gates.mjs` runs them all; one by one: `node scripts/check.mjs`; `uv run ruff check src tests`; `uv run ruff format --check src tests`; `uv run mypy`; `uv run pytest -q` (split by test file into shards run side by side; five shards took 7 minutes on 2026-12-23, their times summing to 17); `pnpm -C apps/desktop typecheck`; `pnpm -C apps/desktop lint`; `pnpm -C apps/desktop test`
- when `apps/desktop/src-tauri` changed: `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`
- when files are added, moved or removed: `node <registry>/scripts/personas-door.mjs contexts refresh`
- builder: the static gates for the side it touched, plus the test files of its write set and of every caller it changed; the Director runs the whole suite once at the end of the wave
- visual: `pnpm -C apps/desktop app:showcase:browser` in the wave's tree on a port of its own; Lumen and Pearl, English and Arabic, 1280x720 and 1920x1080. Say so when a wave that changed rendering was not looked at.

## Class B

- `apps/desktop/src/lumen/locale/en.*.ts` and `ar.*.ts`: one pair per area; anchored inserts only, and every key in both
- `docs/features/*.md`

## Class C

- The git index; `context-map.json`; `.ai/registry-map.json`; this overlay
- `src/athena/contracts.py`: changed by the Director before the builders start, and `apps/desktop/src/lib/contract.ts` generated from it in the same commit
- Generated: `apps/desktop/src/lib/contract.ts` (`uv run python scripts/contract_ts.py`); `apps/desktop/src/lumen/locale/en.codes.ts` and `codes.json` (`uv run python -m athena.codes`)
- ADR numbers: a builder writes `ADR NEXT-<letter>`; the number is picked when the work reaches main

## Repo law

- AGENTS.md is the authority; read it first. `.claude/spark/config.md` "Repo law" also binds.
- One commit per feature with its tests and its doc line. One decision, one ADR.
- A threshold is always a setting with a range and a default, changed on a screen and in a chat.
- A chosen engine that cannot run stops the turn with the reason; nothing falls back to another provider.
- Simulated data is labelled on screen. Untried means written down as untried.
- Every string the window shows has an English and an Arabic key; a daemon sentence the window shows travels as a code.
- No text under 12 px, colours through tokens, a reduced-motion rule in each sheet.
- A fake of an outside program is made from a captured real answer.
- No spending on any API key, no real send, and no coding-agent run on this repository: the owner starts those.

## Context sources

- `context-map.json`: a session scan of 2026-12-23 (36 contexts, every source and test file in exactly one). The Personas app does not know this repository, so no `.personas/` outbox is written.

## Smoke

- `pnpm -C apps/desktop app:showcase:browser`: the seeded showcase in a browser, without the Tauri shell.

## Opportunity arcs

- The owner's priority is the design of projects and the golden paths, not connectors.
- Open lists already waiting for the owner: `docs/concepts/next-gen-ui/PORT.md` ("Open for the owner", "Not tried").

## Vetoes

- None recorded yet.

## User taste

- Full scope and real behaviour when a tested rule holds the risk; name the rule.
- An app is reached through its own surface, not through a wrapper.

## Skill improvement log

- 2026-12-23 (perfect 2.11.0): overlay and context map written by init.
- 2026-12-23, round 1: 12 directions proposed, 8 accepted and shipped by three builders and the Director on contracts committed first; no write set was crossed. The Director's review found four defects that passing tests had not, the full gate two more, and the look in a browser three.
- 2026-12-23: give builders `pytest`, not `python -m pytest`: the second puts the repository on the path, so an import that works for them fails in the gate.
- 2026-12-23, friction: 3 builders reporting, 2 lines from one of them, 3 causes with the gate's own, 1 seen twice, 1 fixed. The table is in the vault of the main checkout, which git ignores.
- 2026-12-23, round 2: 12 directions proposed, 8 accepted (13, 14, 16, 17, 19, 20, 21, 22) and shipped on one contract commit. No write set was crossed. What tests had passed and the Director's review found: a seam between two lots (the window sent a count the signing route dropped, so 20 of 27 exchanges went), a second signing surface nobody owned (her window's card), and a title that named what signing no longer sets. The browser look found three more (a four-line box for a long memory, a card name wider than the sheet, a page that still said the old rule).
- 2026-12-23: where one lot's window calls another part's route, the contract commit carries the field through every hop, not only the types; give each seam a test before the builders start.
- 2026-12-23: a browser script closes each page before it opens the next: every open window holds an event stream, and at six the browser queues the rest, which looks like a hang of the app.
- 2026-12-23, round 3: 12 directions proposed, 8 accepted (25, 26, 27, 29, 30, 33, 34, 36) and shipped. The browser look and the seam review found four defects every lot's tests had passed: a reloaded stop in English and drawn as a failure, the line saying why a reply ended scrolled out of sight, a stopped reply read aloud, and a heading counted as an item. The full gate found one: outside text read in a moved function is named in `taint.FENCES`.
- 2026-12-23: a builder who moves a function that reads outside text runs `tests/test_taint_fences.py`; put it in the brief beside `tests/test_codes.py`.
- 2026-12-23: look at a changed reply with a LONG text, not only a short one: what stands under it can be out of sight.
- 2026-12-23, round 4: 12 directions proposed, 10 accepted (37, 38, 39, 41, 42, 44, 45, 46, 47, 48) and shipped on one contract commit. The Director's review found three defects the lots' tests had passed: a list of cards that made every later fact need a signature, a growth that called the first brief the person's, and a project in a subfolder called no repository. The browser look found one: a signature that takes minutes looked frozen. The full gate found one: a shown list joined with an English comma.
- 2026-12-23: a builder with a window change runs `src/lumen/gates` as well as the files of its own part; put it in the brief.
- 2026-12-23: before the full gate, look whether `port/integration` has moved, and merge it in first.
- 2026-12-23: a gate command chained with `echo` or `tail` reports the last command's exit; read the gate's own last line.
- 2026-12-23, round 5: 13 directions proposed, 10 accepted (49, 50, 51, 53, 54, 55, 57, 58, 60, 61) and shipped on one contract commit. The Director's review found three defects the lots' tests had passed: a page that moved told everything on it as new, a small window that kept old cards after the service came back, and "You declined" said of a project the person closed. The browser look found four: a moved page counted twice, a figure that crushed its title, an arrow that pointed back in Arabic, and a line lying over the projects. The full gate found one: a test that held a sentence just corrected.
- 2026-12-23: after changing a shown sentence, search the tests for the old one before the full gate.
- 2026-12-23: a new part of the window is drawn inside `[data-lumen]`, with Lumen's tokens; outside it takes the old light ones.
- 2026-12-24, round 6: 12 directions proposed, 9 accepted (62, 63, 64, 65, 66, 68, 70, 71, 72) and shipped on one contract commit. The Director's review found four defects the lots' tests had passed: a setup phase that a late answer moved on, an erase that said nothing was left when its order could not be written, a playbook that kept when each answer was given, and a twin's cost that still counted plan use. The browser look found six: a form drawn over the whole panel, a signature that named the playbook before the person renamed it, a button under the fold at 720 px, a cost cut off, a warning pushed out of its panel, and a count that did not add up. The full gate found none.
- 2026-12-24: a part moved from a page into a panel is looked at inside the panel: its old rules may place it over everything.
- 2026-12-24: two lots never hold pending edits in one shared file (a catalog, a feature doc): a whole-file commit takes the other's half. Give each its own catalog block and commit in turn.
- 2026-12-24: a filter that ends processes names the program too, or it matches the shell that runs it.
