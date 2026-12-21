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

## Open

- **Reuse** (a playbook from a delivered project, without its personal data) is not built.
- **Deleting copies on close, with the retention stated** is not built: a closed project keeps all
  its rows until it is erased.
- No window shows the phase, the delivery step or the three ways on.
