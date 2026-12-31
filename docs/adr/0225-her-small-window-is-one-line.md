# ADR 0225: Her small window is one line over what they are doing

Status: accepted
Date: 2026-12-31

## Context

A shortcut opens her small window from any program. It was the old design: a book folded to one page, a list of projects, words
in English only, neither the palette nor the form the person chose, no voice, and a signature of its own, which was the second
place in the app where one could be given. The shortcut was fixed. When another program held it, nothing said so.

The owner took the proposal of [the concept paper](../concepts/small-window/README.md) on 31 December 2026, with its three
answers: nothing of the old window stays, nothing is signed there, and the shortcut comes first.

## Decision

1. **One line, ready to type**, on the screen the pointer is on, over whatever the person is doing. It opens by the shortcut
   or from Settings, never by itself, and it is not a second app: whatever needs room leads to the main window.
2. **A signature exists in the main window alone.** What waits is named here with *Look at it*, which opens the main window at
   that card. The small window hands over an address and nothing else; the shell takes it as data and never as code.
3. **The shortcut is the person's.** Settings shows it, changes it and can do without. The shell keeps it, because it is
   asked of the system before there is any page. When another program has it, Settings says so among what needs the person and
   offers one that is free. A plain key, or one with Shift alone, is refused: it would be taken from every other program.
4. **The project is not asked for.** Words go where the main window sends them outside any project.
5. **It wears what the main window wears**: palette, colour, form, language and letters.

6. **Pressed, the shortcut brings the window or puts it away; held, she listens** while hearing is on. Speaking never sends.

## Consequences

- Amends [ADR 0108](0108-every-place-wears-the-light-the-person-chose.md), which left this window its own light or dark.
- The page may ask the shell for one thing the main window may not, to open that one (`capabilities/small.json`); the shortcut's
  two commands are the main window's alone.
- To say whether a shortcut is free, the shell asks the system for it and gives it back at once. There is no other way to ask.
- Rejected: signing here as well, one press shorter and a second place to keep safe; a menu in the tray, which has no field;
  the main window itself in small, which covers what the person looks at.
