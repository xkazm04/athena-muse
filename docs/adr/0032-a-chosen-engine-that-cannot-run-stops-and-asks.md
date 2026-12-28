# 0032 - A chosen engine that cannot run stops and asks

Status: accepted; the amendment's unknown stored engine amended by [0059](0059-engines-fail-closed.md) on 2026-12-21 (kept, and the turn stops on it); amended by [NEXT-co](NEXT-co-a-consult-asks-once-on-the-persons-press-and-applies-nothing.md) (a press may ask other makers once)
Date: 2026-12-21

## Context

ADR 0012 as amended let a stored Settings choice that stopped running (the key removed, the program
uninstalled) fall through: to `ATHENA_ENGINE`, else to Muse with a key, else to the first installed
CLI wrapper (Claude Code, then Muse Code), else to Simulated. Settings named both engines, but the
turn ran on the other one.

That is a silent provider switch. The person chose where their words go and who bills for them: a
fall-through from a Muse key to Claude Code moves their project to another company on another
bill, and a fall-through to an installed CLI that nobody chose here sends it to a program the
person may only have installed for something else. The product direction
([the personal-agent concept](../concepts/personal-agent/index.html), sections 04-05) says the routing must never silently send data to another destination; if
the chosen route fails, the task stops or asks.

## Decision

1. **The chosen engine is the engine.** `engine.decide(keys, stored)` returns a stored Settings
   choice (source `setting`) whether or not it can run here. Building it when it cannot raises an
   `EngineError` whose reason names the engine, why it cannot run, and that Settings is where to fix
   it or choose another, and says Athena does not switch on her own. Every surface that builds an
   engine (turns, the probe, drafts, the report, routines, twins, the peer and setup turns) already
   turns that into `engine_unavailable` with the reason, so all of them stop the same way.
2. **`ATHENA_ENGINE` is a pin for when nothing is chosen.** With no stored choice, the variable
   picks the engine (source `env`) for the bench, the seams and a fresh data folder; a pinned engine
   that cannot run stops with its own reason, as before. A stored choice still beats it.
3. **The default picks only what the person gave Athena.** With nothing chosen and nothing pinned:
   Muse when a Meta key is stored (typing the key into Athena is the choice), else Simulated,
   labelled. An installed CLI wrapper is listed in Settings as ready and is never picked for the
   person.
4. **The problem is shown, not raised, where the person fixes it.** `engine.blocked(keys, stored)`
   gives the reason or nothing. `GET /settings` answers it as `SettingsView.blocked` and
   `GET /engine` (and the `engine` event) as `EngineStatus.blocked`; both still answer when the
   chosen engine cannot run. Only a bad `ATHENA_ENGINE` value still fails them, with how to fix it.
5. **Choosing is unchanged.** `POST /settings/engine` still refuses an engine that cannot run here
   (no key, program not on PATH), so a choice that cannot run is only reached when something changes
   after it was made.

This replaces the fall-through of ADR 0012's amendment (its decision 4 bullet "A stored choice that
stops running falls through") and the "else an installed CLI wrapper" step of its default. ADR 0006's
choice function stays the one place the engine is chosen.

## Consequences

- A person who removes their key, or uninstalls the CLI they chose, sees their next turn stop with
  the reason instead of answering on another provider. Settings shows the same words on the Engine
  tile.
- A developer with only `claude` on PATH and no key gets Simulated until they choose Claude Code in
  Settings or set `ATHENA_ENGINE=claude_code`. The bench (`--engine`) sets the pin, so a chore run
  names its engine as before.
- The contract grows by one optional key on each of `SettingsView` and `EngineStatus`. The desktop's
  engine fact shows the daemon's reason; its "X runs her turns until it can" line is gone.

## Amendment: a project may choose its own engine and model

A project (wire: space) may carry its own engine and model (`spaces.engine`, `spaces.model`; empty
follows Settings). On every surface of that project (its turns, its report's compose, its routines,
its twin, its drafts) `engine.for_daemon(daemon, keys, space_id=...)` builds the project's engine,
over the Settings choice and over `ATHENA_ENGINE`; its model, when set, wins over `ATHENA_MODEL` the
same way. The core (space `""`), the probe, and the peer and setup turns stay on the Settings choice.

The rule above holds per project: a project's engine that cannot run stops that project's turns with
the reason, worded for the project ("Claude API is chosen for this project but cannot run here: ...
or choose another engine for this project; Athena does not switch engines on her own"). Neither the
Settings choice nor any other engine takes them, and the rest of Athena keeps running. Local-only
(ADR 0034) refuses a project's cloud engine as it refuses the Settings choice.

On the wire, `SpaceSummary` carries `engine` and `model` when set, `POST /spaces/{id}/engine`
(`SpaceEngineBody`) sets them with the same refusals as `POST /settings/engine` (an engine that cannot
run here is refused, the simulated engine takes no model), and `DELETE /spaces/{id}/engine` puts the
project back on Settings. A stored engine this version does not know is no longer read as no
choice: since [ADR 0059](0059-engines-fail-closed.md) (2026-12-21) it is kept, and the turn stops on
it with the reason, in Settings and for a project.
