# Her small window: what it is today, and what it could become

**Built**, see [her small window](../../features/her-window.md) and [ADR 0225](../../adr/0225-her-small-window-is-one-line.md); the owner took all three
proposed answers. What follows is the analysis and design of 31 December 2026 as it was decided on. *Read* comes
from the code of that day, *measured* from the build of 30 December, *general* is knowledge that was not tried here.

**In short.** Ctrl+Shift+Space opens a second, older Athena: another look, no Arabic, no voice, no face, and no way over
to the main window. Porting it as it is would keep two apps alive. The proposal is a much smaller thing: **one line over
whatever the person is doing**, which grows only as far as the answer needs, and hands over to the main window for
everything else. It is made of the main window's own parts, and about 2,500 lines of the old one go.

## Today (*read*)

| | |
|---|---|
| What it is | a window of 400×620, always on top, without a frame, made when it is first called and then kept |
| How it opens | Ctrl+Shift+Space, fixed in the code; and a row in Settings. Nothing the person sees mentions the shortcut, and when another program holds it only the log says so |
| How it goes | the same shortcut, Esc, or its close button; it stays when the person clicks elsewhere |
| What it can do | write and send, stop, try again, turn back through the conversation, choose a project, sign or decline a card, show parts of a report |
| What it lacks | everything since Lumen: the chosen look and light, Arabic, her voice and the microphone, her chosen form, words kept per project, the signature of [ADR 0218](../../adr/0218-the-signature-stands-on-the-line-in-the-pages-own-light.md), questions she asks with choices, reading an answer again after a lost connection |
| Its size | about 2,550 lines of its own and 890 of tests; 250 KB of script to load against 369 KB of the main window (*measured*, compressed) |

Three things weigh against leaving it alone:

1. **A card is signed there with one click.** In the main window a signature is a deliberate act with everything that
   crosses in sight. The same card is easier to sign where less of it can be seen.
2. **Every change is owed twice.** A new kind of card or part needs drawing in both, and has not been getting it.
3. **It answers in English** to a person who chose Arabic.

## What it is for

The main window is where one works. The small one has a different job, and only three moments:

- **Drop a thought** without leaving the program in front: *"the printer wants the files on Friday"*.
- **Ask one thing** and read a short answer.
- **See the one thing that waits**, and either deal with it or leave it.

Reading back, choosing among projects, pages, settings and everything with a table belong in the main window.

## The proposal: one line

```
 1  the line       ┌──────────────────────────────────────────────┐
                   │ ◦  Say anything                    🎙      ↵ │   640 × 64
                   └──────────────────────────────────────────────┘

 2  an answer      ┌──────────────────────────────────────────────┐
                   │ ◦  when does the printer want the files?     │
                   │────●─────────────────────────────────────────│   grows to at most
                   │ On Friday, before noon. It is in Exhibition  │   half of the screen
                   │ in Tábor.                                    │
                   │ Open in the window                           │
                   └──────────────────────────────────────────────┘

 3  one that waits ┌──────────────────────────────────────────────┐
                   │ ◦  Say anything                              │
                   │────●─────────────────────────────────────────│
                   │ Dr. Veselá is waiting for the second chapter │
                   │ Look at it                      Not now      │
                   └──────────────────────────────────────────────┘
```

- **It opens in the upper third of the screen the pointer is on**, ready to type. Her line is the one of Home: what waits
  is a bead on it. She is there as her small mark, in the chosen colour, and moves only when she listens or thinks.
- **The project is not asked for.** What is said goes where the main window would send it; the project she took it for
  stands in the answer and can be changed with one press.
- **It goes when the person goes on working.** A click elsewhere puts it away, except while she is still writing or
  words are typed and not sent. Those words are still there the next time.
- **Nothing is signed there.** "Look at it" opens the card in the main window, where all of it can be seen. *Not now*
  works here, because it changes nothing outside.
- **An answer longer than about six lines** shows its beginning and the way to the rest.
- **Voice** by holding the shortcut, if the person has turned the microphone on. Second step, not the first.

## How it would be built

1. **Its page stays a page of its own** (`athena.html`), so it opens quickly and never loads the main window's stages.
2. **It takes the main window's parts**, not copies. *Read*: the kept words (`shell/drafts.ts`), the two languages
   (`locale/`) and the drawing of an answer's parts (`shell/parts.tsx`) can be used as they are. The stream of a turn
   (`shell/turn.ts`) and her voice (`Voice.tsx`) hold on to the main window's store and have to be freed from it first.
   This is the real work, and the main window gains from it as well.
3. **Three commands in the desktop shell:** open the main window at an address; put the small one on the screen of the
   pointer; change the shortcut. The last one tells the person when another program already has it.
4. **The look comes from the same palettes.** [ADR 0108](../../adr/0108-every-place-wears-the-light-the-person-chose.md) left them out of this window on purpose, to keep it
   light; that record is amended.
5. **Then the old one goes:** `src/athena`, `src/spread` and their tests. *Read*: the main window still uses two small
   pieces of them (`spread/model.ts`, `addPart` of `athena/store.ts`), which move first, and the trial of an update
   (`renewal/trial.py`) looks for `athena.html`, which stays.

| Step | What the person has after it |
|---|---|
| 1 | The shortcut is shown in Settings and can be changed; signing moves to the main window. Useful even if nothing else follows |
| 2 | The turn and the voice freed from the main window's store. Nothing to see |
| 3 | The line with an answer, in both languages, in the chosen look; the old window is gone |
| 4 | What waits as a bead; voice while the shortcut is held |

## What could go wrong

- **The shortcut is taken.** Ctrl+Shift+Space is used by some editors. It has to say so and offer another.
- **A window that takes the keyboard** in the middle of a game or a presentation. It opens only by the shortcut, never by
  itself; what she has to say goes out as a notice of the system.
- **macOS and Linux.** See-through windows on macOS need a private interface that its store refuses, and a shortcut for
  the whole system does not work everywhere on Wayland (*general*). There a plain, solid window from the tray is enough.

## For the owner to decide

| Question | Proposed |
|---|---|
| Does anything of the old window have to stay, such as turning back through the conversation? | No: "Open in the window" leads there |
| Is it right that nothing can be signed there? | Yes, until somebody misses it |
| Is step 1 worth doing before the rest? | Yes. It is small, and it closes the one-click signature |
