# 0129 - The main window draws its own frame

Status: accepted
Date: 2026-12-27

## Context

Above Lumen's bar stood the system's title bar: a second strip, in the system's colour, over a page that has three lights.
The owner asked on 27 December 2026 for a header that belongs to the app.

## Decision

1. **The main window has no system frame** (`decorations: false`). Minimise, fill the screen and close stand at the end of the
   app's own top strip, drawn from the palette's tokens (`lumen/shell/WindowControls.tsx`).
2. **Every page that fills the window carries them:** the shell, the first meeting and the page shown while the service
   starts. A window that cannot be closed must not exist.
3. **The strip is the handle** (`data-strip`): it moves the window, and a double click fills the screen. Whatever is used on
   it (a link, a button, a field) stays what it is.
4. **macOS keeps the system's frame,** set again at the start, since its buttons stand on the other side and do more.
5. **The window may do two things more** (`capabilities/main.json`): minimise and toggle filling the screen. Dragging and
   closing it could ask for already. Closing keeps going the way it went, so the tray and what still runs are treated as before.
6. A page in a browser, and any window that has a system frame, shows no controls: `lib/windows.ts` `ownFrame()` answers null.

## Consequences

- The bar gives 132 px at its end to the controls (`--lm-win`), and none where they are not drawn.
- Windows 11's menu of window layouts, shown over the system's maximise button, is gone. Win + Z and dragging to an edge
  still do it.
- If the page fails to load, there is no close button. Alt + F4, the taskbar and the tray still close it.
- Edges still resize: the shell keeps that part of the frame.
- Rejected: the system's buttons over the app's own strip (not offered on Windows by the framework used here); painting the
  system's title bar in the palette's ground (still a second strip, and not on every Windows).
