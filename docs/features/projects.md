# Projects - a project's life: delivered, grown, closed

Built 2026-12-21. Walls and erase: [ADR 0003](../adr/0003-projects-are-walled-spaces.md). The
phases below are decided here (this track had no ADR number left; one should be given when the
design is reviewed). What a close stops and states: [ADR 0049](../adr/0049-closing-a-project-states-what-it-keeps-and-stops-what-it-ran.md).
Daemon only: no window draws the phase yet.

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

**Closing ends the access it had given and what it ran** (ADR 0049): every live agent is revoked
(token dropped, unattended calls stopped, row marked revoked) and every other lease on the project
ends; each routine that is on is paused (its runs stay); a live twin is paused ("The project is
closed."). Closing is refused while Athena works there (`space_busy`), like erase.

**Closing states what is kept.** The answer to closing is the `SpaceSummary` with `retention`: each
kind of row the project holds (facts, exchanges, deleted memories, messages, cards, record revisions,
files, drafts, receipts, routine runs, agents' notes, its twin), how many and how long each stays,
what this close stopped, what of it is on paired devices (nothing: only core's memory replicates) and
what erasing does. `GET /spaces/{id}/retention` reads it again; in a closed project `stopped` says
what stands stopped, in an open one it is `[]`. Nothing is deleted on close.

Everything else still reads (the conversation, memory, records, the report), and the person can
still tidy it (name, brief, memory corrections) before erasing it.

## How it works

- `spaces.phase` (column, NULL = active; a value that does not read is active), `Spaces.phase`,
  `Spaces.ensure_open(space, doing)` and `Spaces.set_phase` (`PHASE_NEXT`) in `src/athena/spaces.py`.
- `POST /spaces/{id}/phase {phase}` answers the `PhaseAnswer` (the `SpaceSummary`, whose `phase` is
  omitted while active). On closing, `retention.close` (`src/athena/retention.py`) runs
  `Agents.close_space` (which revokes the agents, and `Leases.drop_space` ends every lease of the
  project), pauses the routines and the twin; `retention.statement` counts what it keeps.
- Wire: `SpacePhase`, `PhaseBody`, `PhaseAnswer`, `Retention`, `RetentionLine`,
  `SpaceSummary.phase`, the error word `space_closed`.

## Verified

`tests/test_space_phase.py`: every transition and refusal, the same phase again, closing waiting
for a turn, a project stored before phases reads as active, a delivered project still takes a
turn, a closed one refuses turns (also over `/run`), signed cards (and still declines them), a
twin's mission and send, routine ticks (writing nothing) and Run now, agents and outside leases,
and closing revokes a live agent's and an outside host's token. `tests/test_space_retention.py`:
the statement from counts (none listed at 0, an exchange's days), what a close did in words, and a
close over a project with routines, a live twin, an agent, memory and messages: each stopped as said,
the statement read again, closing again stating nothing, erase still removing it.

## The review at delivery: what it keeps

Once a project is delivered (and still once it is closed), `GET /spaces/{id}/review` answers
`KeepReview`: its facts (newest first, at most 200) then its 20 newest exchanges, each a `KeepItem
{memory, suggest, reason}`, the twin's keep-or-drop slip for a project. The memory carries where it
came from (ADR 0039). `suggest` is code, not a model (`delivery.suggest`, pure): a fact is suggested
kept (an outside agent's with "check it"), an exchange dropped from her recall (the conversation
itself stays readable). The counts say how many of each it keeps in all, and `episode_days` how
long an exchange stays.

`POST /spaces/{id}/review {drop?, core?}` applies the person's calls: `drop` goes to the trash
(restorable for a day), `core` moves facts to core (ADR 0038: an exchange never goes there), the
rest is kept. Every id is checked first (this project's own; not in both lists), so a call that does
not read changes nothing. It answers `KeepApplied {dropped, made_core, review}`. An active project
(or one grown again) answers "deliver the project first".

Code: `src/athena/delivery.py`. Tests: `tests/test_delivery_review.py`.

## The rules that hold, shown before they bite

`GET /spaces/{id}/rules` (`core` for core) answers `SpaceRules`: one generated list of every rule that
holds in the project, each a `SpaceRule {source, covers, rule, reason, ref?}` in plain words. Code:
`src/athena/rulebook.py`: `gather` reads the daemon's state into a snapshot, `build` (pure) turns it
into rules. Nothing is invented: a source with nothing set adds nothing. The sources, in order:

| `source` | What it lists | Read from |
|---|---|---|
| `phase` | delivered or closed, and what that means | the project's phase |
| `catalog` | every action that waits for a signature, with why | `CATALOG` (gated) |
| `twin` | the twin paused or being set up; each channel's level (each side of a split), its bar and signed limit; its rules on who and what (ADR 0047); its never lines | the twin's channels and sketch |
| `agent` | each agent connected or waiting: when its access ends, its limits without asking (signed or not), its file cap | the agent leases |
| `spend` | the monthly and per-turn limits (est.) | ADR 0043 caps |
| `local_only` | only engines on this computer run | Settings (ADR 0034) |
| `core_recall` | whether core's facts come in; core sees only its own memory | ADR 0038 |

Tests: `tests/test_space_rules.py` (every signature has its words; a project with nothing set lists
the signatures and its memory rule only; each source appears when set and goes when cleared; the
twin's levels, limit, rules and never lines; an agent's time and its limits before and after they
are signed).

## Open

- **Reuse** (a playbook from a delivered project, without its personal data) is not built.
- **Deleting on close** is not built: a closed project keeps all its rows until it is erased (the
  statement says so). A paired device's app the project used stays wired until erase.
- No window shows the phase, the delivery step or the three ways on, nor the rules list or the
  review at delivery.
- The review covers the project's memory only: its records, files and twin's facts are not in it.
- The rules list leaves out what is not set per project: the engine a project runs on, the sites
  her browser trusts (ADR 0014) and a record kind's card floor are not listed yet.
