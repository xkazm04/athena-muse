# The background service

The desktop shell starts Athena's service, watches it and ends it (`apps/desktop/src-tauri/src/daemon.rs`; ADR 0002). An
installed copy starts it with the Python that came with it, a development build with `uv run` in its checkout
([the installers](packaging.md), ADR 0183).

## What the person sees

- **The first picture is her line**, across the middle of the window, where the first meeting has it, in the light the
  person has. A light runs along it while the service starts, and the app or the meeting takes over from it without a
  cut (`apps/desktop/src/lumen/service/`: `Waking.tsx`, `first.ts`; ADR 0113).
- **A slow start** is waited for as long as the process lives. After 20 seconds the starting screen says it is
  taking longer than usual.
- **A start that fails** says why and shows the service's last lines. Try again starts a new one.
- **A service that ends by itself** is started again, at most three times in ten minutes, after 1, 5 and 15
  seconds. After that the window says it stopped, with its last lines, and offers Try again.
- **While the window is not hearing it** for more than 3 seconds, a [notice](lumen.md#notifications) that stays says Athena is being
  reconnected and that what is shown may be old. It goes by itself. What is being typed stays.
- **A request that failed** because the service was away says so and is not sent again.
- **After an update of Athena** the first start brings the data up to date and makes a copy of it first, in `copies/` in
  the data folder. The copy goes after 20 good starts and 30 days, whichever is later, and at once when a project or
  a memory is erased for good or a source is forgotten, because it holds those words too.
- **When the data cannot be opened** the starting screen says why and that nothing was changed: a newer Athena used it
  last, there is no room for the copy, the copy did not hold, or a step of the upgrade failed.
- The starting screen reads in the last language used, English or Arabic, kept in the window's own storage.

## Decisions

- **ADR NEXT-Q: the shell brings its service back, and never runs two.** One thread does every start. Before one,
  the old child and its process tree have ended; if they cannot be, nothing is started and the window says so. A
  service that already answers this data folder's `daemon.json` with its token (a dev run, or one an app that
  crashed left behind) is used and not ended at quit; one that holds the port and does not answer blocks a second
  start. A launcher that ends while the service still answers is not a stop. The daemon takes no lock of its own,
  so this holds only for starts the shell makes.
- **ADR 0174: an upgrade copies the data first, and newer data is refused**
  ([decision](../adr/0174-an-upgrade-is-copied-first-and-newer-data-is-refused.md)).
- The waits, the three restarts and the two window delays are constants, not settings: the settings are read from
  the service that is missing.

## How it works

- A new service has another port and token. The window forgets its connection when a request cannot reach it,
  refuses its token, or the event stream drops; her browser's relay asks for the connection before every poll;
  the tray asks when it needs it. A new service answers an old event id with `resync`; a window that had heard no
  event asks for the same itself.
- `daemon_info` waits only through the first start. After that a window is told at once that the service is away,
  so no request is held and sent later.

- `athena.store` counts the data's version and runs the steps; `athena.copies` makes, keeps, drops and puts back the
  copy. A service that does not open the data ends with the line `athena-refused: {code}`, which the window reads off
  the shell's last lines (`src/lib/daemon.ts`).
- To go back to the copy, close Athena and run `uv run python -m athena.store restore <data folder>`. It says what it
  would put back; `--yes` does it, and what it replaces stays in `copies/`. Then start the older Athena: a newer one
  brings the data up to date again.

## She renews herself

A copy that runs from its source brings itself up to date and goes on with its work; nobody switches it on
([ADR 0230](../adr/0230-a-copy-from-its-source-renews-itself-and-an-installed-one-never.md),
[ADR 0212](../adr/0212-athena-brings-herself-up-to-date.md)). An installed copy never does. `src/athena/renewal/` finds and tries a newer
version and waits for work to end; `scripts/renew.mjs` moves the folder, starts her again and goes back when she does not stand.

- **What is in the way** is said and looked at again: versions made in her folder, or files changed there that the newer one
  changes too. What the person changed otherwise stays as it is.
- **Only the service** starts again for a change of Python or of the window's code (`checkout.WHOLE` names the rest). For the
  shell, the packages or the dev server's files the app ends too, and comes back in the tray when it was there.
- **In `renewal/` in the data folder:** `renew.log` (each step), `try.log` (the last try), `app.log` (the app she started),
  `aside/` (files that were neither version after a cut), `target/` (the app's build, kept for the next try).
- **Settings:** `update_look_min`, `update_every_h` (another computer of the person's that speaks a newer language, or Look now,
  does not wait for it), `update_wait_min`. How long each step may take is a constant (`LIMITS` in the script).
- **After Windows starts again** she comes back by herself: an entry of her own in the Task Scheduler
  (`Athena\Start`, `src/athena/renewal/at_sign_in.py`) starts `app.mjs --background` a minute after the person signs in, without a
  window. It is made once, so removing it in Windows is for good. If Windows does not make it, Settings says so and the rest works as before.
- **What she cannot do:** run while nobody is signed in to Windows. After a restart by night, such as one for a Windows update,
  nothing goes on until the person signs in.
- **She stays in the tray** with nothing scheduled where she renews herself, or while a project here is on another computer of the
  person's too (`renews` and `both` of `GET /standing`).

`node --test scripts/renew.test.mjs` walks each step with the helper or the whole computer dying at any two points;
`tests/test_renewal_orders.py` walks the orders of events on her side; `scripts/renewal_seam.py` does it for real on a folder of
its own, with a stand-in for the shell. One run of it on 2026-12-30 (Windows 11, ARM, other builds beside it): a try took 81 s, she
was back 32 s after a light change and 31 s after a whole one, 20 s of each being the look whether she stays; a version
that did not start was undone, its data too, in 209 s. Not tried: the real app starting itself again, and the entry after a
real sign-in: Windows was only asked whether it reads one.

## Verified

`tests/test_upgrade.py` runs on the database an Athena of `de0b5e6f` left (`tests/fixtures/data_de0b5e6f.sql`). Measured
on 2026-12-28 with the processor at 100 %: opening the database with nothing to upgrade took 18.5 ms before and
16.2 ms after, a start of the daemon's parts 162 and 139 ms (medians of ten each, in turn; the spread is wider than the
difference). Bringing a database of 183 MB up to date took 3.3 s, 2.4 s of it the copy (medians of five). `de0b5e6f`'s own daemon opened the copy and
answered the same projects, conversation and settings. Not tried: the installed app after such an update.

`cargo test` in `apps/desktop/src-tauri` runs the supervisor against a fake child;
`apps/desktop/src/lib/daemon.service.test.ts` and `apps/desktop/src/lumen/service/service.test.tsx` cover the
window.
`the_real_service_comes_back_and_quits_whole` (ignored by default) runs the real service on a new folder: on
Windows, 2026-12-23, killed outright, it was back in about 5 seconds on another token, and quitting ended its whole
tree. Not tried: the windows, the tray and her browser's relay in the running app after such a restart.

The first picture was filmed on 2026-12-27 in Edge 159 without a window, on an empty folder and on one with projects:
from the second start on the chosen light is there in the first frame, and the waiting line and the drawn one are equally
bright in the three lights. A window that has kept nothing yet is dark for about 0.7 s before a light by day. Not seen:
the installed app's own window, whose ground before the page is there is set in `tauri.conf.json`.
