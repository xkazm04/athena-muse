# 0212 - Athena brings herself up to date, on one yes, and goes on with her work

Status: accepted; the yes is gone since [0230](0230-a-copy-from-its-source-renews-itself-and-an-installed-one-never.md); an installed copy keeps [0184](0184-an-installed-copy-asks-once-a-day-whether-a-newer-one-is-out.md)
Date: 2026-12-30

## Context
She works for weeks while she is built herself. The person's two computers have to run versions that understand each
other, something always runs, and nobody is there to stop her, fetch, install and start again.

## Decision
1. **Only the folder she was fetched into renews itself:** a source checkout, the first working copy, on `main`, started by the
   shell on the person's own data. Anything else says why it cannot.
2. **One yes, for one address.** It lets code from there run on this computer, as the person, unasked, from then on: whoever can
   write to that address can. So it names the address that was read, counts for that one and this folder alone, is written by
   `POST /renewal` and nothing else, and takes no address whose answer could be changed on the way (`http`, `git`).
3. **She only goes forward,** by a fast forward to `origin/main`. Versions made here, or a file changed here that the newer one
   changes too, hold it; everything else of the person's stays, there and back.
4. **It is tried apart first:** a linked working copy, its packages, its window, its app when that changed, and its service on a
   copy of the data (`--try`: it opens, answers, and settles no run, card or folder, which belong to the Athena that works). It
   gets no key. That is no sandbox: it is the person's own code, run a little earlier. What fails is never tried again.
5. **Work gets `update_wait_min`, a live talk ten minutes more.** Then runs end as `runs.renewed`, keep what they did, and go on
   by themselves, once, by day too. "Something always runs" puts it off no longer than that.
6. **A helper outlives her** (`scripts/renew.mjs`, run from a copy in the data folder). Each step is written down before it is
   begun and can be done again; a crash is gone on with by the next start of either version, and one still going is not joined.
   Python and window code need only the service to start again; the shell, the packages and the dev server's own files need
   the whole app.
7. **The shell is asked, never tricked:** a file it reads (`renewal/hold`) says wait or end, and is true only while it is touched. A
   wait is none of its three restarts.
8. **Back** by `git reset --keep`, never `--hard`, with the packages, and with the copy of the data
   ([0174](0174-an-upgrade-is-copied-first-and-newer-data-is-refused.md)) when the newer one had upgraded it. What was added
   since is kept beside it and named. When the folder does not go back it is left, said (`held`), and waits for a person.
9. **She comes back with Windows,** on the same yes and only while it counts: an entry of her own (`Athena\Start`) starts the
   launcher hidden, a minute after this person signs in. It finishes a renewal that was cut off, and does nothing where she
   runs. The yes, or a project on another computer of the person's too, keeps her in the tray with nothing scheduled.

## Rejected
- **Pull and restart.** One version that does not start ends the weeks.
- **Two folders, switched between.** The person develops in this one; a second would run something else than they see.
- **A start at sign-in by the schedules' entry.** It starts the shell alone, which leaves its window blank in a source copy.
## Consequences
- While nobody is signed in to Windows she does not run. An entry Windows refuses is said, and stops nothing else.
- A version that passes its try can still be wrong: tests are the origin's business, and she runs none.
- After the whole way she has left the terminal she was started from; her output is in `renewal/app.log`.
- The try's copy of the data lives for the minutes of its last step. Words erased in that time are in it until it goes.
