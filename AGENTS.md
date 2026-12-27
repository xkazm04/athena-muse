# AGENTS.md - agent guidance for athena-muse

## What this is

Athena on Muse, for the Meta hackathon. What is built lives in `docs/features/` (chore onboarding,
ADR 0007; Twins, ADRs 0008-0010; outside agents working a project through Athena, ADR 0027, whose real-account run waits for the owner). Concepts in
`docs/concepts/` are designs not yet built: `blue-hour-onboarding/` (parked; its key paste and
probe stand) and `business-channel/` (phases 0-2 built, 3-4 next). A concept moves to `docs/features/` once built.
Chores are data under `playbooks/<id>/`, rehearsed on a headless bench (ADR 0005).

## Commands

```bash
node scripts/preflight.mjs   # toolchain
node scripts/check.mjs       # docs gate: links, and no machine path in any text file
uv sync && pnpm install      # dependencies
uv run ruff check src tests && uv run ruff format --check src tests && uv run mypy && uv run pytest -q
pnpm -C apps/desktop typecheck && pnpm -C apps/desktop lint && pnpm -C apps/desktop test
```

`node scripts/gates.mjs` runs all of these side by side and ends in one table, the Python tests dealt over
shards by each test's last time; `--only`, `--shards` and `--rust` narrow or widen it, and each part's
output stays in `runs/gates/`. On the way there `--changed` runs only what your change can reach since the last
run, and says what it left out ([features/dev-modes](docs/features/dev-modes.md)); a merge takes the full run.

`node scripts/where.mjs <name>` prints one type, function or constant with what it is made of and who uses it;
`where.mjs spaces/{id}/since` a route's two ends; `where.mjs night work` the parts of the app that match, with their
files, tests and feature pages, from `context-map.json` (36 parts, every source and test file in one). Ask it before
opening a long file or searching for a word.

`node scripts/look.mjs <place>` opens a place of the seeded app, waits until it is ready, writes its picture and
says what the console said and which words do not fit ([features/dev-modes](docs/features/dev-modes.md)): use it instead of a
browser script and a guessed sleep.

Dev modes ([features/dev-modes](docs/features/dev-modes.md), ADR 0065): `pnpm -C apps/desktop app:inspect`
stamps each element with its source (`;` then `i`, right-click copies `apps/desktop/src/...:LINE`);
`app:empty` runs on a fresh data folder and window storage, without the shell's model keys.

Chores (ADR 0005):

```bash
uv run python -m athena.senses build|prove|render|status <id> [--reader fixture|muse_code|meta]
uv run python -m athena.bench <id> [--engine claude_code|codex|claude_api|muse_code|muse|local|scripted] [--model M] [--no-write]
```

`senses build` writes `senses/sensed.json` (fixture builds are byte-identical), `prove` writes
`senses/proofs.json`; the bench writes `playbooks/<id>/bench.json` and a full report under `runs/`.
Settings picks Athena's engine in the app, and a chosen engine that cannot run stops the turn with
the reason: Athena never switches provider on her own. With nothing chosen there, `ATHENA_ENGINE`
pins it; with neither, Muse when a key is stored, else simulated. An installed CLI wrapper is offered
in Settings, never picked for the person (ADR 0006, ADR 0012, ADR 0032). `local` is a model on this
computer (Ollama's `/v1` by default); local-only in Settings refuses every engine whose words leave
the computer (ADR 0034). `claude_api` is Claude over Anthropic's API on the person's own key, run
only when chosen; each provider's key is sealed on its own (ADR 0033). `codex` is Codex on the person's
ChatGPT plan, run only when chosen, with every tool of its own off (ADR 0067). A project may choose its own
engine and model, which every surface of that project runs on, under the same stop-and-ask rule. Claude Code in
development, Muse Code before a submission, the Muse API for the submission itself.

Tests are hermetic (`tests/hermetic.py`, applied by `tests/conftest.py` before any product module
loads): no model key, engine choice, address or proxy from the shell reaches a test, nor the
system proxy, and `tests/test_hermetic.py` checks the list against every variable `src/athena`
reads. A test that needs one sets it. A lookup or connection past loopback fails the test that made
it and names where it tried to go; a subprocess is not guarded, only given the cleared environment.
On Windows the loopback pair under every asyncio loop (one per test-client request) is replaced by
one that leaves no TIME_WAIT and cannot hang a run when suites sharing the machine run its ports short;
`scripts/twin_fixture.py` installs it too (`hermetic.use_loopback_pair()`). `tests/quick.py` takes away the waits that say
nothing about the code (the disk's sync, a page settling, git's maintenance); a test about one of them sets it back.

What several test files share goes into `tests/<part>_kit.py`, never into a test file that another imports
(`tests/test_kits.py`, [features/dev-modes](docs/features/dev-modes.md)). Look for a kit before writing a fixture.
The desktop's is in `testing/` folders, `apps/desktop/src/testing/` first.

The gates are declared in `.ai/manifest.yaml` `capabilities`. Run them before claiming anything
works; report output faithfully. Architecture: [ADR 0002](docs/adr/0002-two-windows-over-one-loopback-daemon.md).
The wire contract is `src/athena/contracts/`, one file per part of Athena; every name is given out by
`athena.contracts` and imported from there. The desktop's `apps/desktop/src/lib/contract.ts` is
generated from it, comments included: change the Python side, run `uv run python scripts/contract_ts.py`
and commit both (`--check` and the parity test fail otherwise). What only TypeScript can say is in that
script's tables ([ADR 0100](docs/adr/0100-the-desktops-contract-is-generated-from-the-daemons.md)).

A connected app's words are stored under role `app`; whatever reads the person's words must read role
`person` (ADR 0068). An MCP answer with a structured part repeats its words there as `said`, because a
host may give its model that part alone.

Voice (ADR 0069) is `src/athena/voice/`, its pinned downloads in `voice/manifest.py`. The live check uses the
person's ChatGPT plan, so run it sparingly: `scripts/voice_seam.py chatgpt|device|lines`.

## Rules

- **One commit per feature.** Code, tests and the doc line together. Message `type(scope): sentence`.
- **One decision, one ADR.** `docs/adr/NNNN-slug.md` from `0000-template.md`, same commit.
- **Contracts first.** The Director commits the wire contract and compilable stubs before parallel packages start.
- **Every number carries its measurement.** Muse costs are estimates and tagged est.; Meta API facts are tagged measured / press / unverified in `docs/hackathon/meta-api-facts.md`.
- **No secrets.** Keys come from the environment; never log, commit or film one.
- **No machine paths** in committed files. Repo-relative only.
- **Simulated means labelled.** Fixtures and recorded runs say so on screen.
