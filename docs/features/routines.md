# Routines

What was added to a project's routines after business Phase 2.

## A routine says when it last worked

A routine on the wire (`Routine`) carries `last_success` beside `last_run`: the newest run whose outcome is `ran`. A partial run, a skip or a failure is not a success, and leaves it where it was. A routine that has failed quietly for a week therefore still shows when it last did all it set out to. It is omitted while no run has succeeded.

- **Kept however old.** Each routine keeps its newest `RUNS_KEPT` runs, and its newest success as well, even when that success is older than all of them. The history page (`/routines/{id}/runs`) stays `RUNS_KEPT` long.
- **Read, not stored.** It is computed on read from `routine_runs`, as `last_run` is, so routines from before it read their success from the runs they kept.
- **In the window.** "Run now" puts a `ran` run in as the routine's last success until the daemon sends the routine again; any other outcome leaves it as it was. No new view: a project's page draws `last_run` as before (Lumen's places, ADR 0099).
- **Code.** `src/athena/routines/store.py` (`last_success`, `SUCCESS`, the pruning in `write_run`) and `apps/desktop/src/main/store.ts` (`runRoutine`).
- **Tests.**
  - `tests/test_routines_last_success.py`: outcomes, pruning, a hosted run and a skip, and the wire.
  - `apps/desktop/src/lumen/places/places.test.tsx`: Run now on a project's page, with a ran run and with a failed one, on the daemon-made fixture.

## A routine's note in the reader's language

A run's note that is one of the daemon's set sentences (a skip: paused, already running, a conversation open, no engine), or a line of them, carries `note_code` on read, and the project's Routines drawer words it ([arabic.md](arabic.md#the-daemons-words-as-codes)). A note a routine's own kind writes reads as written. Code: `src/athena/routines/store.py` (`_run`). Tests: `tests/test_codes.py`.

## A routine admits it was asleep

Decision: [ADR 0051](../adr/0051-checks-admit-they-were-asleep-and-reconcile-on-waking.md).

- **Found.** The host reads the wall clock and the steady clock around every tick and the wait behind it. A wall clock that ran on more than `ASLEEP_MIN_S` (5 minutes) past the steady one, or past the time the tick worked (counted awake) and the wait took, is sleep. On starting, a heartbeat (`meta.alive`) older than that means the daemon was stopped.
- **Recorded.** Each span (`asleep` table, the newest `ASLEEP_KEPT`) keeps, per routine that was on in an open project, the runs its cadence would have started in it. Nothing is back-filled: an overdue routine still runs once.
- **Reconciled on waking.**
  1. Waiting signed twin sends that went unconfirmed are looked for in the conversation and in Sent mail. Found, the card ends approved ("It had gone already...") and nothing is sent again; otherwise the card waits as it was.
  2. The twins' routines run first on the next tick, due or not. Their missions read their conversations again and settle an automatic send whose answer never came before anything else.
  3. The windows hear `woke`, and each routine that missed runs is sent again.
- **On the wire.** `Routine.asleep` (`since`, `until`, `why`, `missed`) for a day after waking. Its row on the project's page says it in one line for that day: when, how many runs, and "checked again since" once a run after waking looked. `GET /status` answers `DaemonStatus`: the host's last start and heartbeat, and the newest spans with a plain line. The spans stay out of an export.
- **Code.** `src/athena/wake.py` (`slept`, `missed`, `Wake`, `record`, `status`), `routines/host.py` (`on_start`, `after_wait`, `woke`, the tick's first routines), `twins/missions.py` (`recheck`, `recheck_all`), `gate.py` (`settle`), `routines/store.py` (`asleep` on the routine).
- **Tests.** `tests/test_wake.py`:
  - the rules with pinned clocks: sleep on either kind of clock, in the middle of a long tick, a clock set back, the threshold, the slots inside a span;
  - a stopped daemon found by its heartbeat, and a host that looks back when it starts and beats when it stops;
  - the span recorded, said on the routine, on `/status` and as `woke`, with one catch-up run;
  - paused routines and closed projects, the day it is shown, the spans kept, an older database, the export;
  - waking runs the twins' checks first; an unconfirmed send found in Sent mail and never sent twice; one that cannot be checked, or did not go, waits.

## Who a routine writes to again

The outreach routine drafts a first message to a creator of a kept song only when they were never written to.

- **Written to.** A `thread` or an `agreement` record of theirs, or a web card of theirs that waits for a signature, was sent, or may have been sent (a receipt `ok` or `unknown`, or a signed card with no receipt saying it failed). Every card and record is looked at, however old.
- **Not sent.** A card set aside with nothing gone, and a signed card whose send surely failed, leave them to be offered again. A send that fails returns its card to waiting, where it can be signed again.
- **Declined.** A declined offer rests until the person keeps another song of theirs after declining. A song kept before, kept again, does not count.
- **Out of reach.** A creator the twin cannot reach (no channel of theirs on the twin, or nothing kept to reach them on) is named in the note and passed over; the others go on, and they do not use up the run's five. When none can be reached the run is skipped `no_channel`, saying what to add. A project with no live twin is still `no_twin`.
- **Code.** `src/athena/routines/outreach.py`, `src/athena/twins/web.py` (`NoChannel`, `Unreachable`).
- **Tests.** `tests/test_routine_kinds_outreach.py`: every card state with each receipt, a declined offer and a new song, creators out of reach, the real twin with no such channel, and records past a page.

### Decisions

- **ADR NEXT-s: who is written to again.** A first message is sent once. What cannot be known to have failed counts as sent, since writing to a person twice costs more than not writing. Only a decline can be undone, and only by the person's own act (keeping another song), never by time.

## No reply is lost, and every creator is read

- **Owed until drafted.** The inbox drafts a reply first and writes the thread record after it, so a run cut off in between leaves the reply for the next. A card that already answers that message (waiting, signed or declined) is not made twice. With no twin, or none on business mail, the thread is kept, the reply stays owed, the note says how many wait, and it is drafted when it can be, listed or not.
- **Mail with no date** is said in the note and told by its row's words, so it is not opened and paid for again until the row changes.
- **In turn.** The watch starts with the creators read longest ago, so all are read under any ceiling. One page that is signed out, unreadable or answered in the wrong shape is one unread page; the note says which and why, once. When every page asked to sign in, the run is skipped `signed_out`. A spending limit or a stopped engine still ends the run.
- **Kept without a table change.** What is owed, what need not be opened again and whose turn it is are digests in `standing_found` (`routines/marks.py`): no words, erased with the project. A card names the message it answers (`args.answers`).
- **Code.** `src/athena/routines/inbox.py`, `watch.py`, `marks.py`; `twins/web.py` (`reach`, `draft`).
- **Tests.** `tests/test_routine_kinds_inbox.py`, `tests/test_routine_kinds_watch.py`.

## Only what was signed runs

A project gets a default routine for the kinds of record it keeps. A build-up keeps `stat` whenever its evidence is numbers (a VAT return, bug triage, a database upgrade: 18 of the 50 golden paths, counted 2026-12-23), and each of those got a daily "Read the channel's numbers", on, asking for an analytics page no signature had mentioned. It now comes only to a channel. None of the 50 signed build-ups gets any default routine.

- **A channel.** A project that keeps `stat` and `creator` or `track`. Nothing marks a project as a channel; those two kinds are the ones only a channel keeps (a creator it follows, a song on a creator's channel), and no build-up asks for them.
- **What was already made.** A stats routine in a project that is not a channel stays as it is when it has a page address or has ever run to an end (ran, partial or failed). Otherwise the pass that makes the defaults retires it, saying nothing: removed when it never ran, else paused with its runs.
- **Code.** `src/athena/routines/store.py` (`ANY_OF`, `ensure_defaults`).
- **Tests.** `tests/test_routines_signed.py`: every golden path signed, the channel rule, and both ways an older one goes.

### Decisions

- **ADR NEXT-ac: a channel is told by what it keeps.** A page address or a finished run is the person's own act, so it outranks the kinds. No new field on a project: a flag would have to be set for every channel that exists, and the kinds already say it.

## Open

- No window shows `last_success` yet.
- No window shows the daemon's status yet.
- A send found on waking keeps its first receipt `unknown`; its card says it went.

## A schedule's page that cannot be read

A `fetch` run that read nothing of its page is `failed`, not `partial`, and is tried once more after `fetch_retry_minutes`. Other kinds keep their own words for a page they could not read. Its run also says when the page moved, or may have stopped listing anything ([standing.md](standing.md)). Code: `routines/fetch.py`, `routines/store.py` (`due_at`). Tests: `tests/test_standing_blind.py`.

A `fetch` run that found something new, or saw a figure change, is told once: its `routine` event carries `finds` while `notify_finds` is on ([standing.md](standing.md)). Tests: `tests/test_standing_finds.py`.
