# Projects - a project's life: delivered, grown, closed

Built 2026-12-21. Walls and erase: [ADR 0003](../adr/0003-projects-are-walled-spaces.md). The
phases below are decided here (this track had no ADR number left; one should be given when the
design is reviewed). Daemon only: no window draws the phase yet.

## What it does

The vision: "Treat delivery as a phase, not an ending... offer three ways on: grow, reuse or close",
and "closing revokes access". A project (`space`) has a `phase`:

| Phase | Means | Next |
|---|---|---|
| `active` (default) | the work is going on | `delivered` |
| `delivered` | the outcome is handed over; everything still reads and runs | `active` (grow), `closed` |
| `closed` | finished: kept to read, nothing new starts | none; only erase removes it |

A project is closed after its delivery (active to closed is refused with "Deliver the project
first"). Asking for the phase it is already in changes nothing.

**A closed project refuses**, with the error word `space_closed` (409) and a plain reason naming
what was refused:

- a new turn of any kind (chat, a draft's design turn, a twin's setup turn, a chore's portal):
  `turn.validate`;
- a signed card filed there (a twin's send included): `turn.execute`; the card can still be
  declined;
- a twin's mission, new or worked (`twins/missions.create`, `missions.run`), so its twin sends
  nothing alone either;
- a routine run: a tick passes the project by without writing a run; the person's Run now is
  refused (`routines/host.py`); no default routines are added;
- an agent connecting (`agents/store.connect`) or an outside host's lease (`POST /mcp/lease`).

**Closing ends the access it had given:** every live agent is revoked (token dropped, unattended
calls stopped, row marked revoked) and every other lease on the project ends. Closing is refused
while Athena works there (`space_busy`), like erase.

Everything else still reads (the conversation, memory, records, the report), and the person can
still tidy it (name, brief, memory corrections) before erasing it.

## How it works

- `spaces.phase` (column, NULL = active; a value that does not read is active), `Spaces.phase`,
  `Spaces.ensure_open(space, doing)` and `Spaces.set_phase` (`PHASE_NEXT`) in `src/athena/spaces.py`.
- `POST /spaces/{id}/phase {phase}` answers the `SpaceSummary`, whose `phase` is omitted while
  active. On closing, `Agents.close_space` revokes the agents and `Leases.drop_space` ends every
  lease of the project.
- Wire: `SpacePhase`, `PhaseBody`, `SpaceSummary.phase`, the error word `space_closed`.

## Verified

`tests/test_space_phase.py`: every transition and refusal, the same phase again, closing waiting
for a turn, a project stored before phases reads as active, a delivered project still takes a
turn, a closed one refuses turns (also over `/run`), signed cards (and still declines them), a
twin's mission and send, routine ticks (writing nothing) and Run now, agents and outside leases,
and closing revokes a live agent's and an outside host's token.

## Results land in place; a draft per project

Decision: [ADR 0050](../adr/0050-late-results-are-refused-and-a-draft-is-kept-per-project.md).

- **A turn's events are numbered.** Every event of a chat, design or setup turn carries its `turn_id` and `seq` (1 for `start`). A window drawing a turn drops an event of another turn, or one at or below the last `seq` it applied.
- **A project has one revision** (`spaces.rev`). It grows by one at every `records_changed` telling and every arrangement of the report (a compose, a pin change).
  - `records_changed` and `report` carry `region` (`records`, `report`) and `region_rev`, the revision after the change.
  - `GET /spaces/{id}/records` and `GET /spaces/{id}/report` carry `region_rev`, read before the rows.
  - Report parts in a reply (`blocks`) carry the records revision their figures were counted at. They are never refused; a newer revision means their figures have aged.
- **The window's rule.** Per project and region, keep the revision drawn last and refuse a result older than it; the same revision again may be drawn. `regions.late` and `regions.turn_late` in Python; `isLate` and `isTurnLate` in `apps/desktop/src/lib/regions.ts`.
- **The composer's draft per project.** `GET /spaces/{id}/draft` answers `ComposerDraft`: the words, the selection (references the window made, opaque to the daemon) and when it changed. Core's is under `core`.
  - `POST` replaces what it names and keeps the rest. No words and nothing selected clears it.
  - Refused in plain words, never cut: more than `TEXT_MAX` characters, more than `SELECTION_MAX` references, a reference longer than `SELECTION_REF_MAX`, a field it does not know.
  - A closed project keeps no new draft (`space_closed`), but its draft can still be read and cleared.
  - Erased with the project; carried in an export (`composer_drafts`).
- **Code.** `src/athena/regions.py`, `src/athena/composer.py`, the stamp in `turn.run_turn` and `peer/setup.run_setup_turn`, `Records._publish`, `report/compose._arranged` and `_view`, `report/chat.act`.
- **Tests.** `tests/test_regions.py`: numbered events over `/run`, a stream left early lets go of its project, the window's rules, revisions across records and the report and per project, parts in a reply, a restart, an older database, and the draft per project, its bounds, a closed project, erase and export. `apps/desktop/src/lib/regions.test.ts` checks the mirrored rules.

## Open

- **Results in place, in the windows.** The desktop's stores keep one draft and do not apply the rule yet. A card filed or decided does not move the revision.
- **Reuse** (a playbook from a delivered project, without its personal data) is not built.
- **Deleting copies on close, with the retention stated** is not built: a closed project keeps all
  its rows until it is erased.
- No window shows the phase, the delivery step or the three ways on.
