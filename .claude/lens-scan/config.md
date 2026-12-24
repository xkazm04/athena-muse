---
context_map: context-map.json
standard_lenses: .claude/lens-scan/lenses
store: .ai/lens-scan/scan.db
structure_out: .ai/lens-scan/app-structure.json
project_slug: athena-muse
project_name: "Athena"
default_lens: performance
trust_start: technical=0,product=0
---

# lens-scan overlay

There is no declared product tree here, so contexts are features 1:1. The store and the generated map stay in
`.ai/lens-scan/` (git-ignored); this folder is what is shared.

`trust_start` is 0: the owner decides every item, here and when it is merged. Nothing is approved or built by the skill.

Two lenses are this project's own, in `lenses/`:

- **Running cost** (`com.xkazm04.run-cost`): what Athena takes from the computer while nobody touches her, and what her
  reads take. The built-in performance lens has no figure for processor time at rest, which is where her cost is.
- **Agent work** (`com.xkazm04.agent-dx`): what a coding agent pays to change this repository.

## Gates

node scripts/check.mjs
node scripts/gates.mjs

## Probes

Every probe is `scripts/perf/probe.mjs`: the seeded showcase behind the real daemon on the scripted engine, the
production build in a headless Edge or Chrome. It costs nothing and touches neither the person's app nor their data.
Readings are one computer's: compare two runs made on it with nothing else running.

lumen-shell startupMs: node scripts/perf/probe.mjs --lens lumen-shell:startupMs
lumen-shell blockingMs: node scripts/perf/probe.mjs --lens lumen-shell:blockingMs
lumen-shell idleWakeups: node scripts/perf/probe.mjs --lens lumen-shell:idleWakeups
lumen-shell memoryMb: node scripts/perf/probe.mjs --lens lumen-shell:memoryMb
project-use-ui startupMs: node scripts/perf/probe.mjs --lens project-use-ui:startupMs
project-use-ui blockingMs: node scripts/perf/probe.mjs --lens project-use-ui:blockingMs
