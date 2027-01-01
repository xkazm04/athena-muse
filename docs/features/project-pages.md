# A page of its own for a project from a folder

Built 2027-01-01. Decision: [ADR 0240](../adr/0240-a-project-from-a-folder-has-a-page-of-its-own.md). The page Athena writes for a project that stands on
records of its own is another thing: [A page of her own](page-of-her-own.md). Both run in the same closed frame: [Pages](pages.md).

## What it does

A project added from a folder can open on a page made for it alone, over the data in its repository. The work view (roadmap, runs, how she works) is
one press away, and back. An app the person connected puts the page; nothing runs outside its frame.

- **Page | Work** stands at the same end of the head in both. "Open the project here from now on" is there on the one that is not first, and is kept for
  each project.
- **Quietly beside it:** from which app and when, "Take the one before" (or "Take it off", when there was none), with Undo. In the work view a page that
  was taken off can be put back.
- **Files it asked for and did not get** are counted there, and named with why on a press.
- **A page that fails** (it does not open within 15 s, shows nothing, hangs twice, floods, or the walls do not hold) leaves the work view, a line with why, and
  Try again.

## Putting one

Three tools, ticked and signed on the connection's card ([Connected apps](connected-apps.md)). A connection signed before them does not have them: what was
signed never changes, so the app is connected again.

| Tool | What it does |
| --- | --- |
| `project_page_put` | `html` and `files` take the place of what stands. Answers what the page is given, what was left out and why, and what in it will not run |
| `project_page` | which page stands, its files, the pages kept; with `with_page` its HTML too. Never what is in the project's files |
| `project_page_back` | the one before, page `n`, or none (`0`) |

From the command line, for a page that lies in two files: `athena-apps --data <dir> page --name "Claude Code" <project id> <folder>` with `page.html` and
`files.json` in the folder. That program reads them; Athena is never given a path.

**`files.json`** is `{"files": [{"path": "known/measured.json"}, {"path": "cases/*.json"}, {"path": "out/1/days/*.json", "from": "folder"}]}`. A path is from the project's
folder, with `*` inside one name. `.json` comes parsed, `.jsonl` as a list, `.csv` as a list of objects by its header, `.md` and `.txt` as text. `"from": "folder"` is for what
git does not keep.

**What the page reads** is one element, `<script type="application/json" id="data">`, which Athena puts first in the document:

```json
{"as_of": "...", "project": {"name": "..."}, "files": {"<path>": "<content>"}, "commit": {"id": "...", "waiting": true},
 "runs": [{"id", "goal", "title", "status", "started", "ended", "objections": [], "held_together", "waits", "waits_code", "needs_you", "summary"}],
 "goals": [{"id", "title", "done_when", "status", "priority", "mends", "by_her"}], "priorities": [{"id", "title"}], "left_out": [{"path", "why"}]}
```

- What is missing in a run is `null`. `mends` and `by_her` are there only when a goal has them. Dropped goals are not there, nor are runs of another computer.
- `commit.waiting`: the files are of the newest finished piece whose checks passed, and it has not gone into the project.
- `waits` says why a run waits, or why it came to nothing; `waits_code` is the code alone (`runs.waits_rounds`).
- `needs_you`: it waits, and nothing moves it on without the person. Decided in `runs/yours.py` and nowhere else; the work view groups by it and `project_show` names it.
- Of runs and goals, keys are held back and the person's own folder reads `~`. All runs that work or wait are there, and the newest others up to 300.

**What it may ask:** `parent.postMessage({type: "ask", kind, id}, "*")`, once for a real press. `run` with a run's id opens the signature that waits for it, over the whole window,
else the run in the work view; `goal` with a goal's id opens it there; `work` has no id. An id that is not this project's is refused in words.

**What is different in the frame:** no network, storage, link, form, window or `onclick` attribute; `data-theme` on the root says dark or light and changes while the page is open;
images and fonts only as `data:`. One page is 500 KB at most and holds at most 40 scripts.

## How it works

- `frontpage/declared.py`: what may be named. `frontpage/reading.py`: what is read. Names are walked and compared one by one, never resolved, so `..`, a short name, another
  case, a link, a junction, a hard link or a device leads nowhere. 400 files, 4 MB and 20,000 names looked at together. A search for keys that takes longer than 4 s leaves the file out
  (`reader.redact_long`): some tens of thousands of letters without a space could otherwise hold it up for minutes.
- `frontpage/store.py`: versions, the newest row standing. 20 pages are kept. They are in an export, and end with the project.
- `frontpage/show.py`: the data, the document and its headers, and where a press leads. `frontpage/bridge.js`: the page's side of the line.
- `lumen/front/`: `FrontStage.tsx` (page or work view), `FrontFrame.tsx` (the frame), `read.ts` (when it is asked again).
- **Fresh:** the page is asked about when the project changes (a run ended, work went in, the folder is another) and when the person comes back to the window, never by a clock. With other data it
  is opened anew behind the old one, which stands until then; where somebody has touched the page, "Show what is new" offers it.

## To try it

- `node scripts/front.mjs`: an invented bakery, walked with a real mouse in a headless browser; `--page <folder>` opens a page of yours (`page.html`, `files.json`, `data.json`) by night and day.
- `node scripts/look.mjs front --life front`: one picture. `ATHENA_FRONT_PAGE=<folder>` lays your page there.
- `node scripts/frame.mjs front`: the running app, every way out of the frame. Build the shell once before.
- `node --test tests/pages/front.test.mjs`: the frame's side with real presses, and a page that means no good.

## Known

- Measured 1 Jan 2027 on Windows 11 in the running app (`node scripts/frame.mjs front`): open 5.2 s after a cold start, the try of the walls with it; 50 ways out, each after a real press, and
  nothing arrived. Not tried there: a page that fills the memory, macOS, Linux.
- The page's own words are in its own language; the bar around it is in the reader's.
- A page put on one computer is not on the other.
- Athena designs no such page herself. Her way in is `store.put(..., by="Athena")`.
