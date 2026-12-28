# 0123 - She stands at home, and has a page where she is chosen

Status: accepted; points 1 and 2 (her portrait in the bar on home, and its keeper) gave way to
[0116](0116-there-is-one-of-her-in-the-app-at-home-and-in-the-corner-of-every-other-page.md): on home she stands large, the seal is in the bar
Date: 2026-12-27

## Context

After the first meeting nobody saw the form they had chosen, except as a small film in Settings (ADR 0109, the first
meeting's "Open"). The owner asked on 27 December 2026 for her avatar in the place of the logo on home, and for a page of
the app, like the first meeting, to choose who she is, with its button beside the settings.

## Decision

1. **On home she is the mark.** Her portrait stands in the bar's corner where the seal stands on every other page, alive: she
   breathes, looks, turns towards what is said, and her ring shows what the seal showed (working, waiting). It leads to her
   page. Until she is there, and wherever there is no graphics card for her, the seal stands in the ring.
2. **One portrait for the window.** She is made once and kept (`lumen/avatar/keeper.ts`), drawn only while she is seen, and
   given up when the graphics card takes her away.
3. **Her page is `#avatar`,** with three questions at `#avatar/form`, `#avatar/light` and `#avatar/colour`. It uses the first
   meeting's stage, line, places and daybreak, not copies of them. What is touched is worn by the whole window at once and
   kept at once; there is no "save".
4. **On the last question the line is the wheel:** a bead on it is the person's hue (ADR 0122), eight hues with a name hang
   from it, and three lines say what the colour, her form and her light each decide.
5. **Settings, Look keeps the same choices** in its own form and leads to the page.

## Consequences

- The bar on home is 120 px high at its corner (112 px in a short window); the head stands beside her and the panels start
  where they did.
- Home keeps one more drawing alive. It rests while home is not shown and while the window is hidden.
- With less movement asked for, she is drawn still and the light changes without a daybreak.
- Not done: the owner's other decision of the same day, that she lives in the bottom left corner of every other page.
- Rejected: a still picture on home (she would be a logo again); the choice inside Settings only (one column beside other
  settings is too small to see what is being chosen).
