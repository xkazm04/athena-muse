# 0038 - Core chat stays in core, and a project chooses whether core's facts come in

Status: accepted
Date: 2026-12-21

## Context

[ADR 0003](0003-projects-are-walled-spaces.md) walls projects from each other but lets core into
every project: "a project sees core and itself". Core holds two kinds of memory. A **fact** is
kept on purpose (Athena's `remember`, or a project fact the person made core). An **episode** is
every exchange of core chat, written whether or not anyone meant to keep it. So a private remark
in core chat could surface in a work project's prompt, and a project the person shares with an
outside agent (ADR 0027) could read it through `recall`. The product vision names this as working
against it: "Today memory.visible_spaces includes core memory in projects", and "Scope memory to
the project and the role".

## Decision

- **A view's scope** (`memory.Scope`, read through `Memory.scope(space_id)`) replaces
  `visible_spaces`. Core sees core, episodes and facts. A project sees all of its own memory and,
  from core, **facts only**. A core episode never reaches a project's recall, its frame, the
  `recall` tool or an outside agent's lease. A project's memory never reaches core or another
  project (unchanged).
- **A per-project switch** `core_recall` (column `spaces.core_recall`, NULL or 1 on, 0 off; on by
  default, so today's projects keep core's facts) decides whether core's facts come in. On the
  wire it is `SpaceSummary.core_recall`, `false` when off and omitted while on, set by
  `POST /spaces/{id}/core-recall {on}`. Core has no switch (404).
- **Acting on memory follows the same scope.** Filing `forget` checks `Memory.seen(space, id)`;
  the signed card checks it again (`forget(id, seen_from=space)`), so a card filed for a core fact
  is refused (and waits) if the switch went off before it was signed. `make core` still moves only
  a fact of the project it is asked from.
- **Unchanged:** replication (ADR 0017) still carries core's episodes and facts between paired
  computers; a turn's history is still its own space's conversation; the action catalog is the
  same everywhere.

## Consequences

A project no longer remembers what was said in core chat; to carry something across, the person
(or Athena with `remember`) keeps it as a fact in core, and the project can still say no. A project
whose recall leaned on core exchanges recalls less. A project with the switch off sees only itself,
which is what a shared or sensitive project wants. Tests: `tests/test_memory_scope.py`.
