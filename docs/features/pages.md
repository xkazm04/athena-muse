# Pages - what holds a page of hers

The page itself and how it comes about: [A page of her own](page-of-her-own.md). The page of a project added from a folder runs in the same frame, with a smaller
bridge of its own (`frontpage/bridge.js`): [its page](project-pages.md).

## What holds a page

- **The door** (`src-tauri/src/pages.rs`, `pages/show.py`, `lumen/pages/frame/door.ts`): each showing has an address that opens once,
  within 30 seconds. The daemon composes the page (`pages/compose.py`: look, fonts, rules, bridge, records, then her code) and the
  shell hands it over only with every closing header on it (ADR 0170).
- **The frame** (`lumen/pages/frame/Frame.tsx`): no origin, no network, no camera, no clipboard. One private line, read by its shape
  (`line.ts`). A press is good for one act and one wish within 60 seconds, and counts only while the keyboard is at the page
  (`Keyboard.hers`): a press on Athena's own box is none of the page's. The window itself says which careful fields an act touches.
- **How a figure is said** (`pages/frame/spoken.js`, in the daemon `own/spoken.py`, both held to `tests/pages/spoken.json`): what
  comes out of a division, was signed without `round` and counts whole things (weeks, evenings, people, a kind of the project) is
  said with as few digits as leave it within a tenth: time that is left shorter (13.57 weeks are 13), what is needed in it as more,
  anything else as "about 14". What was entered (a half in a sum too), hours, shares, rates, money and what keeps somebody safe
  stands as it is, and so does a number that would change sides with another of its unit. The exact one is the figure's title.
  In the 105 kept sets of the study (simulated) 8 of 1292 figures read differently by it.
- **The bridge** (`pages/frame/bridge.js`) is all a page knows of Athena. Its head lists what a page may call. It is version 1: a
  change of a name costs every page ever written. What comes over the line is looked at after its event, never within it: until
  then `window.event` holds the line itself. It is strict code, so no stack hands her code its inner functions.
- **The levels** (`bridge.js`, `look.css`, `paper.css`; ADR 0171): a page names its views and papers, the bridge does the press, the way back,
  Escape, the focus, what was scrolled and typed, and the movement. `Frame` tells the window where the page stands (`onView`) and opens a view or
  goes back (`go`). A paper is shown whole on the page; Print, Copy or Save opens the window's own card before anything leaves. Print
  (`paper.ts`) opens the system's own print view with the sheet alone on A4. The sheet is the page's words, so it is built anew from what only
  draws, without code or an address, in a holder that is there while it is printed and never on the screen. The page is not told whether it was.
- **The shell** (`bridge.js`, `shell.css`, `pen.js`; ADR 0177): the line of places over every view, a plain view of any record, the writing line
  at the foot, and the scene drawn with the frame's pen from a file beside the page. All of it only where the page asks for it, and out of reach of a page's general rules.
- **What a page is told beside its records** (ADR 0177): what is new since the last visit (`pages/visits.py`), her words with what they rest
  on (`pages/live.py`, `held` and `standing`), and who must not know (`kept_from` of the promise, `frame/secret.ts` in the window).
- **What is kept** (`pages/versions.py`, `pages/store.py`): every version with its drawings, look and words; `act` holds a press against the
  promise, asks for `sure` where a field keeps somebody safe, and is one line of `page_changes`; `undo` takes a line back whole. A project
  without a page answers a press on version 0, the plain view. Tests and scripts of the frame put the kept example in its place (`kept.stand_in`).
- **Find** (`pages/find.py`, `lumen/pages/Find.tsx`): every record by any word in it; what is found opens in the page.
- **In its project** (`lumen/pages/here.ts`, `Page.tsx`, `Plain.tsx`, `own.css`; mounted by `lumen/use/LifeStage.tsx`): the page takes the place of
  the project's report and has the stage to its edges, no head over it. The window puts three things beside it: the project's name, Find, and the last
  thing done with its Undo, which goes to the service and is laid into the open page. Records put in from outside open it anew, once nobody is at it.
  Without a version it is the plain view: figures with their sentences, and every field to be changed by hand. Files and messages a page gives away are kept in "To take away".
- **What the frame draws itself** (`Over.tsx`, `frame.css`): the question before a careful field changes, a message to copy or
  keep, a calendar and a table shown before they are kept, the past of a record. The marks of what is assumed and the field for a
  day are put into the page by the bridge.
- **The keyboard** (`guard.ts`) goes back to where it was when a page takes it without a press or Tab, within a second, and a letter that went
  astray goes with it at once. Enter never does. That a hand pressed is said by the page's side of the line (`hand`): the window is not told of a
  mouse over a page of another process. A page that was busy says it late and has the keyboard then, if nothing was done out here since.
- **A page that hangs** (`alive.ts`) is opened again; the second time within ten minutes `onStuck` asks for the version before.
- **A page that calls without a pause** is closed (`line.ts`: 400 messages a second on the line, or more than 3 past it) and opens
  again only when the person asks. The line carries texts, and one over 1.5 million letters is not read. Once a minute at most it also says that somebody
  is in the page (`somebody`, without what was pressed or where), for what Athena does by herself ends when a person is there (ADR 0180).
- **The window's own requests** (`pages::keep_in`): the app, its protocols and the service, nobody else. A new
  address the main window needs has to be named in `pages::ours`. The browser saves a blob of the window (`pages::saves`, used by
  `saveFile` in Settings) and nothing else.
- **The walls are tried at every start** (`walls.ts`, `pages/frame/walls.js`), 8 seconds in. A page from somebody else opens only when
  they held.
- **A second press of an impatient hand does nothing to the next row**: the same place within 0.7 s, or Enter again within 0.4 s with the focus moved on, when another
  record stands there; a button beside its row belongs to that row. The same record, another place or another key in between counts as ever.
- **The checks** (`lumen/pages/frame/checks`, `pages/frame/checks.js`): a page is opened on trial copies of its records, under the one the
  person sees, and nothing it does there is kept. `look.ts` looks for at most 40 seconds: errors, words under 15 px
  and marks under 13, words cut, out of their box, broken or lying on each other, contrast, controls without a name, out of the keyboard's reach or under
  something unseen, writing without a press, width, signed lists and figures against their rules, numbers that are no figure, days beside the
  record's own, a number typed beside the name of a signed figure, Arabic laid from the left, drafts without a mark; with everything assumed, a field missing, no records and 300, three
  sizes, day and night, right to left, large letters. `use.ts` then uses it until everything was tried, for 240 seconds at most, on three copies at once: a press
  and its Undo, a second press after 0.02 and 0.3 s where the first did something, odd and empty
  entries, words half typed and then another choice or a refused press, presses that do nothing or add a record twice, the place of the keyboard, covers that do not close, 30 and 400 days
  later, what leaves, dragging and what only dragging reaches, then every control up to three presses deep.
  What was not reached or not answered in time is `not_tried`, never `yes`, whoever is to blame, and the line above the project tells the person.
  Whether a page may be shown rests on fewer of them (`opens`; [A page of her own](page-of-her-own.md)). They judge a page that means well; the walls
  hold the one that does not. Of 30 faults a reader had planted they named 15 (ADR 0171); what a page means, they do not read.

## To try it

- `node scripts/frame.mjs ways|walls|hang|memory|keyboard|press|save|drop|still|pictures|levels|real`: the running app under a name and a folder of its own.
  Build the shell once before (`cargo build` in `src-tauri`). What it found lies in `runs/frame/`.
- `node --test tests/pages/bridge.test.mjs tests/pages/walls.test.mjs`: the bridge and the walls in a headless browser. The second takes a
  wall down and shows that the try hears it.

- `node --test tests/pages/levels.test.mjs`: the levels, with real presses and keys. The three small pages of `pieces.mjs` and one more also
  stand among the clean pages of the checks.
- `node --test tests/pages/shell.test.mjs`: places, a record by itself, the writing line, the drawings, a list's own sentence.
- `node --test tests/pages/checks.test.mjs`: a page that is all right, and one planted fault for each check. For a page of your own:
  `check(w, "look" | "use")` in `scripts/frame_stage.mjs`. How long it takes is measured only with `ATHENA_TIMED=1` and nothing beside it.

## Known

- The words the frame puts inside a page exist in English and Arabic; a page in another language has them in English.
- A file dropped and a thing dragged were tried with the browser's own drag events in the running app, not with a hand on the mouse.
- A page with many controls may not be walked to its end in 240 seconds, and says so; of rows alike, and of buttons with one name, one is pressed.
- What only dragging reaches is found for a choice (one of a few words) that a control of the same row could write, not for a place in an order.
- The marks and lists of a kind nobody wrote down yet are looked at on records the trial makes up (`show.MADE`).
- A page can hold 1 GB in Blobs without being ended: the browser keeps them outside the page's process, and the watch looks at that
  process alone.
- Not tried: macOS, Linux, a touch screen, a screen reader.
