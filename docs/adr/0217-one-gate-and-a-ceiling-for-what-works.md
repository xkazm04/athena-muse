# 0217 - One gate before anything begins, and a ceiling for what works

Status: accepted
Date: 2026-12-31

## Context

Several projects are to be worked on at once, for hours, with nobody there. The owner wants memory at 60 to 80 % and
the processors at no more than 80 %. Only a swarm's tries asked whether there was room. The gate read this computer only
while other devices were allowed, its lines were fixed, and it knew nothing of an agent that had just begun.

## Decision

1. **One gate, `daemon.room.held()`**, for runs, tries and help for a paired computer. It holds new work back and never
   pauses or ends what works. It reads the computer whenever Athena is served. What is unknown holds nothing.
2. **The person sets the lines** (`room_ram_pct` 92, `room_cpu_pct` 90). Work goes on again below 85/92 and 70/90 of them,
   the gaps the old lines had. A changed line counts at once and forgets what the old one held.
3. **A start is charged** what an agent of its kind took with all it started: the largest of its last five, 2,000 MB before
   one was seen. What it has by now comes off. The charge ends once it had that much, or after ten minutes. The start that
   is asked for is not charged itself, so memory may pass the line by one agent.
4. **A ceiling, `work_cpu_pct`**, on all agents' programs together: one Windows job with a hard rate around the job each
   program has already. At 100 there is no such job.
5. **A row a minute** (`work_load`, 14 days, figures only) for the window and `scripts/load_report.py`.

## Other ways

- **A cap for each program.** Five at 16 % leave the computer idle while four of them think.
- **Lower priority alone** (as before, and kept): it gives way to the person, but uses all that is left.
- **Charging what agents reserve, not what they hold.** Reserved memory is far more than what is in use, and the gate's own
  reading is of what is in use.
- **Pausing work when memory is full.** It gives no memory back, and its time runs on.

## Consequences

- Measured on 20 cores, Windows on ARM, with two programs and as many busy processes as cores: asked 50, got 50.2 %; asked
  30, got 32.4 %. A reading of five agents with 155 processes costs 0.94 ms every 5 s, 0.02 % of one core.
- What Codex starts in its sandbox is inside. A program that asks to leave its job is refused, or leaves an inner one only.
  **What a Windows service starts for an agent is outside** (seen with WMI), as it is for a Stop; the sandbox is what
  keeps an agent from it.
- A job cannot be put around a program that runs. When the limit is lowered from 100, those at work get a part of it each,
  by their number, so until they end the whole may be used less than allowed.
- What agents took is forgotten when Athena closes; the first ones after a start are charged the 2,000 MB again.
- A battery under 30 % or less than 1 GB free on the disk now holds runs too, not only tries.
- On other systems than Windows the ceiling does nothing, which the log says, and the agents' memory is unknown.
