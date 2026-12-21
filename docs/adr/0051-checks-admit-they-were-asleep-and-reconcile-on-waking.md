# 0051 - Checks admit they were asleep, and reconcile on waking

Status: accepted
Date: 2026-12-21

## Context

The daemon's checks (its routines, the twins' missions) run only while it runs and the computer is awake ([ADR 0019](0019-routines-are-the-daemons-only-background-host.md)). A laptop that slept overnight, or a daemon that was quit, simply skipped those hours: the first tick after waking ran each overdue routine once (catch-up, no back-fill), and nothing said that the checks had stopped.

Two risks came with that silence:

- The person reads "next run in 6 hours" and "last success" and cannot tell that the routine was asleep for ten of them.
- A twin's send whose answer never came (ADR 0035, ADR 0041 `unknown`) could sit unconfirmed while the conversation went on, until a later check or signature happened to look.

The target product asks for "checks that admit they are asleep: the last success on the wire, a wake hook that refreshes and reconciles open actions, and the offline status".

## Decision

1. **Two ways to find a span the checks could not run in** (`athena/wake.py`):
   - **The computer slept.** The routine host reads both clocks around every wait it asks for. It is sleep when the wall clock ran on more than `ASLEEP_MIN_S` (5 minutes) past the steady clock, or more than `ASLEEP_MIN_S` past the wait asked for. The first catches sleep where the steady clock stops (Linux, macOS); the second where both clocks run through it (Windows). A wall clock set forward by hand reads as sleep; one set back never does.
   - **The daemon was stopped.** The host writes a heartbeat (`meta.alive`) after every wait and when it stops. On starting, a heartbeat older than `ASLEEP_MIN_S` is a span from it to now.

   The span runs from the last moment the daemon was known awake to its waking. Both clocks are passed in, so tests pin them.
2. **The span is recorded with what it cost.** `asleep` keeps each span (the newest `ASLEEP_KEPT`) with, for every routine that was on in an open project, the runs its cadence would have started inside it. Nothing is back-filled: the existing catch-up rule still runs an overdue routine once.
3. **Waking reconciles, in this order:**
   1. Every waiting signed twin send whose send went unconfirmed is looked for in its conversation and in Sent mail. Found, its card ends `approved` with the found-in-Sent-mail outcome and the mission records the message as sent (`Gate.settle`, which runs nothing). Not found, or when Sent mail cannot be asked, the card waits as it was, and its next signature looks again before sending.
   2. The twins' routines (on, in open projects) run first on the next tick, due or not. Their missions read their conversations again, and an automatic send whose answer never came is settled against Sent mail before anything else happens in it (as before, ADR 0035).
   3. The windows hear `woke` with the span, and each routine that missed runs is sent again as `routine`.
4. **On the wire.**
   - `Routine.asleep`: the newest span it missed runs in (`since`, `until`, `why`, `missed`), for `ASLEEP_SHOWN_S` (a day) after waking.
   - `GET /status` answers `DaemonStatus`: the host's last start and heartbeat (omitted when it never ran here), and the newest `ASLEEP_LISTED` spans, each with a plain line: "Asleep from ... to ... UTC (the computer slept). 9 routine runs missed; each caught up once, nothing was back-filled."
   - The app event `woke` carries `asleep`.
5. **The spans stay on this computer.** They describe this computer, not the person's work, so an export leaves them out and says why.

## Consequences

- A routine that slept through its runs says so for a day, beside its last run and last success.
- A send that went while nobody heard is settled as soon as the daemon wakes, not at the next signature, and is never sent twice.
- A wall clock set forward by more than five minutes is recorded as sleep.
- **Known gaps:**
  - The first try's receipt of a send found on waking stays `unknown`; the card's outcome says it went.
  - A span shorter than five minutes is not recorded. A twin's routine (every 5 minutes) is due again after it anyway.
  - No window shows the asleep line or the status yet.
  - Connected accounts that went offline while asleep are found by their next check, not by waking.
