# 0130 - A page leaves as a picture, and the next one is real from its first frame

Status: accepted
Date: 2026-12-27

## Context

The first meeting (ADR 0113) moves as one thing: what comes, comes on one ease and in a short row, what goes, goes in
half the time, and nothing blinks. In the rest of the app a page was cut to the next one, an answered question was gone
before the next one rose, and only an opening panel moved. The owner asked for the meeting's quality everywhere, with
the Motion library.

Two things make a change of page harder than a fade:

- A stage registers its head, its prompts, its questions and its keys with the shell when it mounts, and the shell clears
  the ones before it in between. Two stages at once, as an exit animation in React needs them, would take each other's.
- A panel is glass over the aurora, and beside the stage the bar and the dock go on working.

## Decision

1. **The page that goes is a picture the browser takes of it; the page that comes is the real one.** A view transition
   whose scope is the stage (`<main class="lm-stage">`) takes the picture, so the bar, the dock and what moves in them are
   never part of it and never stand still. The names that make the picture stand only while it is taken: nothing of the
   new page is ever a picture, and it takes a click from its second frame on.
2. **The shell shows the old page until the picture is there** (one or two frames, never more than 100 ms), and then puts
   the new one in its place in one step. The last address wins: one given in between takes the place of the one before it,
   and nothing waits in a line.
3. **The parts of the new page come by the Motion library's small `animate`** (`motion/mini`, pinned at 15.0.3): the words
   over the page first, then its panels. It writes Web Animations and nothing else, and everything it wrote is taken away
   at the end. The library's larger door and its React components are not loaded.
4. **The way is read from the two addresses:** deeper, back out, onward or before among a project's phases, or across. No
   stage says anything about it, and a stage nobody told this about lies under home by its own address.
5. **On a page that stays, what goes is a dead copy** (a panel that gives the stage back, an answered question, a title):
   no click, no key, no word for a screen reader, no name, no film, and gone within a third of a second. A picture would
   come a frame later, and which panel is open is asked by the keys at once.
6. **One vocabulary** in `theme/tokens.css` and its twin `lumen/motion/tokens.ts`, read off the meeting: come 0.45 s, go
   0.2 s, take another place 0.46 s, settle 0.3 s, one part after the other 0.07 s. The page's tempo multiplies them.
7. **Where nothing should or can move, the page changes at once,** in the same moment as before: calm, less movement asked
   of the system, a window out of sight, a browser without such pictures, a test, and while the whole window is a picture
   itself (the meeting's daybreak).

## Consequences

- Two addresses are true for one or two frames: the window's and the shown one. A stage that reads its own address reads
  `useShownRoute()`, or it changes under the picture that is being taken of it.
- A page stands there 4 to 28 ms later than before (measured: `docs/features/lumen.md`, "How pages change").
- Built, the main script grew by 21.1 kB (7.9 kB with `gzip -9`) and the main sheet by 2.4 kB (0.5 kB); 8.6 kB (3.3 kB) of the
  script is the library, bundled alone and minified.
- A view transition on an element needs Chromium 147. WebView2 updates itself and is at 159 on the owner's computer; an
  older one gets the new page's entrance without the old one's fade.
- Chromium 159 draws the held picture squeezed into the stage's box when a shadow reaches over its edge. The stage clips
  while the picture is taken, and that line of `motion.css` can go when Chromium is mended.
- Rejected: both stages mounted (the library's `AnimatePresence`), for the reason above. A copy of the whole old stage:
  it costs a layout of everything and loses what is scrolled, drawn or playing. A view transition of the document: it holds
  the bar and the dock still, and only one can run in a window, which is the daybreak's. The library's full `animate`
  (31.1 kB gzipped) or `LazyMotion` with `m` (45.1 kB): springs and gestures no page change needs.
- Reversible: `usePassage` in `LumenShell.tsx` is one call; without it every page is cut to the next as before.
