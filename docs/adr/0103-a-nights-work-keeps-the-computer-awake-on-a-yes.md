# 0103 - A night's work keeps the computer awake on a yes, and sleep is no time worked

Status: accepted
Date: 2026-12-26

## Context

Athena works on a project at night, and nothing runs on a computer that sleeps. In one night of trial (25 to
26 December 2026) the computer went to sleep at 04:58, two hours before the night's end. The run under way
was failed for having taken more than its 30 minutes, after six minutes of work, because the hours asleep
were counted. Nothing in the morning said that the computer had slept.

What Windows does, from its documentation and from this one computer (Windows 11, a laptop that knows only
Modern Standby, 26 December 2026):

- Desktop programs are paused soon after it goes to sleep: 20.6 seconds after nobody had touched it for a
  while, 7.6 seconds after the lid was closed (one look each).
- A program may ask for the system and its own execution to go on
  ([PowerSetRequest](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-powersetrequest)).
  On mains such a request holds the pause back without end, on battery for up to five minutes
  ([Modern Standby](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/prepare-software-for-modern-standby)).
  The power button, a closed lid and Sleep in the menu end it at once. With the lid closed and the request
  held, programs were paused after 10 seconds.
- The steady clock programs measure with runs on through the sleep. One clock stands still, the "unbiased
  interrupt time".

## Decision

1. **She asks once.** Before a night's first work the project's page asks whether she may keep the computer
   awake while she works. `keep_awake` knows three answers: not asked, yes, no. Nothing is held before a yes,
   and a no is kept. It is a setting like the others, so it can be changed there and in a chat.
2. **Held only for work, and only on mains.** While a run works or a signed merge is checked; and for a night
   from `awake_before_h` hours before it begins (4) until nothing more can start in it. It is not let go
   between two runs of a night, and not taken for work that could not start as things stand (no program of an
   agent's, the folder gone, no branch checked out). The request is Windows' own, listed by `powercfg /requests` under Athena's
   words. It leaves the screen alone, changes no setting of the computer's and ends with her process. Windows
   drops it when somebody puts the computer to sleep, and tells nobody. So a held one is taken anew at the first
   look after any sleep, and every three minutes for a lid that was closed too briefly to leave a gap. Until
   then nothing says that it is held.
3. **Only time awake is time worked.** What a run may take, and how long it took, are read from the clock that
   stands still.
4. **What the sleep broke is not judged.** An agent that ends with an error after the computer slept in its
   turn, or is not heard of again until its time is up, is stopped with that reason. Its goal waits in the queue
   and goes on from what was done, by itself too. ADR NEXT-ab ([open work](../features/open-work.md#decisions))
   refuses that for work that was judged bad; here nothing judged it. A command that did not pass across a
   sleep is run once more, and one that waited until the time was up ends the run the same way. Such a run is
   none of the night's runs, for as many of them as the night has.
5. **The morning says how long the night was.** The night's report keeps each time in which nothing could run,
   with why (slept, slept on battery, slept although held, Athena not running), and what was left of the
   night. A night slept through whole is told as well. It is told where it took work from: a run was broken off
   or had to wait, or another could have started. A sleep after the night's work was done is not mentioned.

## Consequences

- For a night the computer is left plugged in with the lid open. On battery, before a yes and after a no it
  sleeps as it always did, and the report says so.
- It stays awake for hours before a night when something is queued, which costs power. `awake_before_h` at 0
  leaves only the night itself.
- A lid closed in the few seconds in which the request is taken anew may leave the computer awake while she
  works. That is on mains only: once it is unplugged she lets go within a minute. Where Windows writes down why the
  screen went dark she lets go at once ([ADR 0107](0107-a-screen-a-program-switches-off-ends-no-night.md)).
- A whole night with the request held was tried from 26 to 27 December 2026. It held for ten hours, five of them
  with nobody at the computer, until a program switched the screen off: that and what follows from it is
  [ADR 0107](0107-a-screen-a-program-switches-off-ends-no-night.md). The time worked, going on after the sleep and what
  the morning says of the time lost were as decided here.
- Windows only. Elsewhere nothing is asked; what the sleep broke is told apart there too, and the morning
  says it.
- A wall clock set forward by more than a minute while an agent fails reads as a sleep: the goal waits in the
  queue instead of failing.
- Rejected: changing the computer's power settings (they are the person's, and would outlive Athena); holding
  on battery (it ends after five minutes and empties the battery); waking the computer with a timer (switched
  off on the trial computer, on mains and on battery); taking the yes for granted from "she picks" (letting
  her work is not letting her keep a laptop warm all night).
