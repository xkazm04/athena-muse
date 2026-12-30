# 0107 - A screen that a program switches off ends no night, and a hand that wants sleep does

Status: accepted
Date: 2026-12-27

## Context

For a night's work Athena asks Windows to keep the computer awake ([ADR 0103](0103-a-nights-work-keeps-the-computer-awake-on-a-yes.md)).
The first whole night with that was 26 to 27 December 2026, on the trial computer, plugged in, with the lid open.
The request had been held for ten hours, the last five with nobody at the computer, when the screen went dark at
06:06:34. Five seconds later every program was paused, for three hours, with the request still held. In the
morning her report said "Closing the lid or pressing the power button does that". Nobody had done either.

What was found, on this one computer (Windows 11, only Modern Standby):

- The screen saver that came with the computer had switched the screen off, four and a half hours after its own
  start. Its log and Windows' agree to the second. It had done the same twice the day before, at 04:58 and 16:48,
  after the same time.
- Power was not the reason, though the adapter was a weak one and the battery fell under heavy work: it stood at 96
  percent, on mains, when the screen went dark.
- Windows logs each time it goes to Modern Standby, with a reason (event 506 of Kernel-Power). This was reason 3,
  in its header `winnt.h` `MonitorRequestReasonScMonitorpower`: a program switched the screen off. Windows takes
  that for somebody's wish and drops the requests made before it, as it does for the lid. Its documentation does not
  say so.
- When nobody has touched the computer for the time that is set, the reason is another one (12). For that case the
  documentation says that a request holds.
- What asks only after such a dark is heard. On 24 December the same program switched the screen off; 6.6 seconds
  later Windows' own maintenance began, and the computer stayed up in the dark for the hour it took.

## Decision

1. **At the dark the request is taken anew.** Windows tells at once when the screen goes dark. A held request is
   taken again in that moment, and 0.2, 1, 2, 4 and 8 seconds later, since requests may be dropped until the computer
   really sleeps.
2. **Then she reads what the dark meant,** from Windows' own log of that moment:
   - A program switched the screen off, nobody had touched it for a while, or nothing is written: she holds on, in
     the dark.
   - Somebody put the computer to sleep, with Sleep in a menu, or with a lid or a button that is set to do that: she
     lets go, and holds nothing until the screen has stayed lit for 28 seconds, counted from the light and not from
     her next look. By itself, for a notice, it was lit for 25.6 seconds at most; when somebody opened the lid and
     left, the lock screen went dark after 31.1 at the earliest (13 lights under 90 seconds since 28 November). A lid
     shut over a dark screen counts too, since no dark follows it that could tell. A lid set to do nothing is no wish
     to sleep.
   - Anything else, such as the heat, or a log that cannot be read: the request from before the dark stays and the
     new one ends. So it goes as it went before this decision.
3. **Nothing of this before a yes.** Without it no request is taken, and nothing is read.
4. **Only the service that runs hears of the screen and the lid,** and ends that when it ends. Windows calls into
   her at a bare address; an Athena opened for a moment, such as the one a chore's test run works in, would be gone
   by then, and the call would end the process.
5. **The morning names the cause she knows, and no other.** Somebody put it to sleep; a program switched the
   screen off; or it slept although she held it, and she could not tell why.

## Consequences

- When somebody puts the computer to sleep, she still holds it until she has read why, 0.3 to 0.5 seconds: she
  waits 0.2, and reading took 0.1 to 0.3 (60 readings). While nothing is written she goes on for up to 8 seconds.
- A computer that was put to sleep and wakes by itself is not held any more. ADR 0103 took the request again at the
  first look after any sleep; now somebody has to be back. It stays as it was on a computer without Modern Standby,
  which writes nothing of this, and after a restart of Athena, who forgets it.
- Her own request, made after such a dark, holds: on 30 December 2026 the screen went dark at 06:27:27 and the computer
  worked on for an hour, until the screen was lit again. The log called it "screen".
- **Open: in the dark it works at a fraction of its speed.** On the same night, on this computer, plugged in: the clock stood at
  35 to 40 percent of its rate and at 94 percent once the screen was lit. Eight programs that only count did 24 (behind other
  work, as agents run), 34 (as usual) and 56 (before other work) million steps a second in the dark, and 56, 69 and 68 lit. A project's
  4,000 tests that take 85 seconds took over 12 minutes, and a swarm of eight joined nothing for an hour. Asking Windows not to slow a
  program down (`ProcessPowerThrottling`) made it slower still. Only a lit screen helped, which this decision rejects. Whether a night with
  many agents is worth one is the person's to say.
- Windows only, like the request itself.
- Rejected: asking for a lit screen (it burns all night, and that program switches it off all the same); changing
  the power settings or the other program's (they are the person's); asking the person to switch their screen saver
  off (she cannot name which, and it is one more thing to know before bed); taking the request anew without
  reading why (it would hold a laptop awake that somebody has just closed).
