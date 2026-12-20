# Memory - what Athena keeps, where it reaches, and how to correct it

Built 2026-12-21. Decisions: [ADR 0003](../adr/0003-projects-are-walled-spaces.md) (projects are
walled), [ADR 0038](../adr/0038-core-chat-stays-in-core-and-a-project-chooses-core-facts.md) (core
chat stays in core). Daemon only: no window draws these controls yet.

## What it does

Athena keeps two kinds of memory, each stamped with the space it was written in (core is `""`):

- an **episode**, one exchange (the person's words and her reply), written after every turn;
- a **fact**, one line kept on purpose (her `remember`, or a project fact the person made core).

### Where memory reaches (ADR 0038)

| View | Sees |
|---|---|
| Core | core's episodes and facts |
| A project, `core_recall` on (default) | its own episodes and facts, and core's facts |
| A project, `core_recall` off | its own episodes and facts only |

Core's episodes (raw core chat) never reach a project: not its frame, not the `recall` tool, not an
outside agent's lease. A project's memory never reaches core or another project. `forget` filed in a
project, and the signed card, check the same scope.

## How it works

- `src/athena/memory.py`: `Scope(space_id, core_facts)` with `sees(space, kind)` and the SQL
  `where()`; `Memory.scope(space_id)` reads `spaces.core_recall`; `recall` and `seen` use it.
- `POST /spaces/{id}/core-recall {on: bool}` answers the project's `SpaceSummary`, whose
  `core_recall` is `false` when off and omitted while on.

## Verified

- `tests/test_memory_scope.py`: a full turn's prompt in project A never holds a core exchange or
  project B's memory, and with the switch off no core fact either (both recall branches, FTS and
  LIKE); core still sees core; the `recall` tool keeps the scope; `forget` aimed outside the view is
  refused when filed and when signed; `make core` from another project refused; replication rows
  unchanged; the route's refusals; a project stored before the switch reads as on.
- `tests/test_turn_recall.py::test_a_project_turn_never_sees_core_exchanges` replaces the test that
  held the old rule.

## Open

- No window shows the switch or the memory list's new controls yet.
