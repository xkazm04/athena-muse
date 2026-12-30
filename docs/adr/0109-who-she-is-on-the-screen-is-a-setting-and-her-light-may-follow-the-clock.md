# 0109 - Who she is on the screen is a setting, and her light may follow the clock

Status: accepted
Date: 2026-12-27
Amended 2026-12-29, point 4: what is unpacked of her films outlives the row, because people go to and fro between her form
and her light. A file is decoded once. Of one light the eleven files and the moments she rests at stay as long as the
window, 7 MB; the small films she comes into her seat with stay until none of them has run for 30 seconds, 40 MB; a film
as large as it was made is never kept (`lumen/meeting/seats/shelf.ts`).
Amended 2026-12-30, points 1 and 4: there are fourteen. Of six more that were made, the owner chose Paper, Constellation and
Ridge; 42 films, and 3 MB more in the app. "Stars", said to her at this step, means Constellation now, and no longer Sky.

## Context

Eleven looks for Athena exist as living beings that wake, speak, listen and think, each by night, at dusk and by day
(docs/concepts/athenas). They were a study outside the app. On 27 December 2026 the owner decided that the first meeting
has one step in which the person picks one, that all eleven are offered, and that some may be cut later.

The palette (Lumen, Pearl, Dune) was one choice for all hours.

## Decision

1. **`Look.form` is one of eleven ids, and `flock` is the default.** It is a setting of the person's, kept by the daemon
   and the same for every window. It can be changed in Settings, Look, in the same row.
2. **One step, all of them at once.** They hang in a row from the line, each a small moving picture. Touched or named,
   she becomes that one at full size and says one line in it. Nothing is decided until the person says so.
3. **The beings live with the window,** in `apps/desktop/public/athenas/beings/<form>/`, and are loaded one at a time. The
   papers, the contract and the notes stay in `docs/concepts/athenas/`; the tools are in `scripts/athenas/`.
4. **The row shows films, not beings.** Eleven beings at once are more than a computer draws in time, so each seat plays a
   short film of its being: 33 films, eleven forms in three lights, made by `node scripts/athenas/films.mjs <form>` and
   made again when the being changes.
5. **The list is data.** Taking a form away: its row in `lumen/meeting/forms.ts`, its id in `AthenaForm`
   (`contracts/settings.py`), its places on her (`stage/places.ts`), its three films with their rows. A stored form that is
   gone reads as the default and its row stays, so it is back when the form is.
6. **`Look.light_by` is `hand` or `clock`.** By the clock, each window goes by the time of its own computer: Pearl from 7,
   Dune from 17, Lumen from 21. The palette chosen by hand waits behind it, and choosing one by hand anywhere ends it:
   in Settings, in the meeting's question, and with the button at the top of the meeting, which keeps what it shows.

## Consequences

- The app grows by 48.7 MB (41.8 MB beings, 6.9 MB films), about 38 MB in a compressed installer. The largest are Stone
  (8.4 MB) and Frost (5.8 MB).
- Measured on the owner's computer (Windows, ARM64, its own graphics card, 27 December 2026): one being takes 0.3 to 1.0
  ms a picture at 1920 × 1080 and 1.0 to 2.4 ms at 3840 × 2160; of the row, 95 of 100 pictures come within about 17 ms.
  Without a graphics card she runs at 45 to 60 pictures a second and is drawn softer. A weaker graphics card and the
  app's own window were not tried.
- **After the meeting she is the mark on the line, and nobody sees the form they chose** except in Settings and when the
  meeting is opened again. The owner decided on the same day that she shall live at home, and on every other page in the
  bottom left corner. That is work of its own and not part of this.
- Her form does not colour the app. Whether it should is open, too. (Answered by ADR 0127: only the light behind the page.)
- Rejected: three forms in the meeting and the rest in Settings (the owner wants all of them seen first); a still picture
  in each seat (nobody can tell from it how she moves, and that is what they choose).
