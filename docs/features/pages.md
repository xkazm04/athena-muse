# Pages - what holds a page of hers

The page itself and how it comes about: [A page of her own](page-of-her-own.md). No place in the app shows one yet.

## What holds a page

- **The door** (`src-tauri/src/pages.rs`, `pages/show.py`, `lumen/pages/frame/door.ts`): each showing has an address that opens once,
  within 30 seconds. The daemon composes the page (`pages/compose.py`: look, fonts, rules, bridge, records, then her code) and the
  shell hands it over only with every closing header on it (ADR NEXT-fr).
- **The frame** (`lumen/pages/frame/Frame.tsx`): no origin, no network, no camera, no clipboard. One private line, read by its shape
  (`line.ts`). A press is good for one act and one wish within 60 seconds.
- **The bridge** (`pages/frame/bridge.js`) is all a page knows of Athena. Its head lists what a page may call. It is version 1: a
  change of a name costs every page ever written.
- **What the frame draws itself** (`Over.tsx`, `frame.css`): the question before a careful field changes, a message to copy or
  keep, a calendar and a table shown before they are kept, the past of a record. The marks of what is assumed and the field for a
  day are put into the page by the bridge.
- **The keyboard** (`guard.ts`) goes back to where it was when a page takes it without a press or Tab, and a letter that went
  astray goes with it. Enter never does.
- **A page that hangs** (`alive.ts`) is opened again; the second time within ten minutes `onStuck` asks for the version before.
- **The walls are tried at every start** (`walls.ts`, `pages/frame/walls.js`), 8 seconds in. A page from somebody else opens only when
  they held.

## To try it

- `node scripts/frame.mjs ways|walls|hang|memory|keyboard|drop|still|pictures`: the running app under a name and a folder of its own.
  Build the shell once before (`cargo build` in `src-tauri`). What it found lies in `runs/frame/`.
- `node --test tests/pages/bridge.test.mjs tests/pages/walls.test.mjs`: the bridge and the walls in a headless browser. The second takes a
  wall down and shows that the try hears it.

## Known

- The words the frame puts inside a page exist in English and Arabic; a page in another language has them in English.
- A file dropped and a thing dragged were tried with the browser's own drag events in the running app, not with a hand on the mouse.
- Not tried: macOS, Linux, a touch screen, a screen reader.
