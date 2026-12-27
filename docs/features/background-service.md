# The background service

The desktop shell starts Athena's service (`uv run athena-daemon`), watches it and ends it
(`apps/desktop/src-tauri/src/daemon.rs`; ADR 0002).

## What the person sees

- **The first picture is her line**, across the middle of the window, where the first meeting has it, in the light the
  person has. A light runs along it while the service starts, and the app or the meeting takes over from it without a
  cut (`apps/desktop/src/lumen/service/`: `Waking.tsx`, `first.ts`; ADR 0113).
- **A slow start** is waited for as long as the process lives. After 20 seconds the starting screen says it is
  taking longer than usual.
- **A start that fails** says why and shows the service's last lines. Try again starts a new one.
- **A service that ends by itself** is started again, at most three times in ten minutes, after 1, 5 and 15
  seconds. After that the window says it stopped, with its last lines, and offers Try again.
- **While the window is not hearing it** for more than 3 seconds, one line above the field says Athena is being
  reconnected and that what is shown may be old. It goes by itself. What is being typed stays.
- **A request that failed** because the service was away says so and is not sent again.
- The starting screen reads in the last language used, English or Arabic, kept in the window's own storage.

## Decisions

- **ADR NEXT-Q: the shell brings its service back, and never runs two.** One thread does every start. Before one,
  the old child and its process tree have ended; if they cannot be, nothing is started and the window says so. A
  service that already answers this data folder's `daemon.json` with its token (a dev run, or one an app that
  crashed left behind) is used and not ended at quit; one that holds the port and does not answer blocks a second
  start. A launcher that ends while the service still answers is not a stop. The daemon takes no lock of its own,
  so this holds only for starts the shell makes.
- The waits, the three restarts and the two window delays are constants, not settings: the settings are read from
  the service that is missing.

## How it works

- A new service has another port and token. The window forgets its connection when a request cannot reach it,
  refuses its token, or the event stream drops; her browser's relay asks for the connection before every poll;
  the tray asks when it needs it. A new service answers an old event id with `resync`; a window that had heard no
  event asks for the same itself.
- `daemon_info` waits only through the first start. After that a window is told at once that the service is away,
  so no request is held and sent later.

## Verified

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
