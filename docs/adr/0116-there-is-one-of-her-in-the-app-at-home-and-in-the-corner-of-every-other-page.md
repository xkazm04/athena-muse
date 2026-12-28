# 0116 - There is one of her in the app, at home and in the corner of every other page

Status: accepted
Date: 2026-12-27

## Context

In the first meeting (ADR 0113) the person chooses who she is: one of eleven forms, her light and her voice. After it she
was gone. The app had panels, a question box and a seal beside its name. The owner decided on 27 December 2026 where she
goes: she lives at home, and on every other page her avatar stands in the bottom left corner.

A picture that moves all day beside somebody's work has a price: attention, a graphics card that never rests, and the
temptation to let it say what no word says.

## Decision

1. **There is one of her.** The frame makes her once, and she sits wherever a page has a seat for her: as large as the
   window at home, in a small round window at the start of the dock everywhere else. She is never loaded twice, and there
   are never two of her to be seen. Only the setup has no seat; it shows its own mark.
2. **She is the one from the first meeting:** the same stage, in the form and in the light the settings say (ADRs 0108,
   0109). There is no simpler picture of her for the small place.
3. **What she does is one of five words, decided in one place:** resting, listening, working, speaking, stuck. Everything
   that shows her reads it from there. Unless she rests, the word stands beside her: the picture is never the only sign.
4. **In the corner she is a door and a microphone.** A click leads home. Held down, she listens as the microphone in the
   dock does, and what was heard is written into the field; nothing is sent by it. The number on her is how much waits, the
   same number as at home, from the same read.
5. **She does not begin.** She never opens anything, never comes forward and never speaks first here. When she is asked,
   her answer stands beside her, or where the person has chosen that replies stand.
6. **She comes to rest.** She is awake while a hand is there or she has something to do. Then her time slows down until it
   stands, and nothing is drawn any more. Now and then she moves for a moment, as somebody does who waits. With less
   movement asked for, in the settings or by the system, she shows every state and stands still.
7. **Nothing waits for her.** Without a graphics card, or when her files are gone, the corner is still the way home with
   its number and its word, and every page is whole.
8. **Her lips and the line follow a copy of the sound.** A reply is played as it was before. When no copy can be had, it is
   heard all the same, and her lips are still.

## Consequences

- Rest is a choice about how she feels, and it has a price tag. On 27 December 2026, with nobody at the window and in her
  form Flock (Edge without a window, 1280 × 800, one Windows ARM64 computer, all processes of the browser together), Home
  took 0.2 to 1.7 % of one core while she stood still. One moment in which she moves takes 0.5 to 0.7 seconds of a core,
  which makes about 2 % on average at home and 1 % in the corner. If she never rested it would be 14 to 20 % at home and
  26 % in the corner. To let her breathe all the time is one number for each place (`PACE` in `her/scene.ts`).
- The corner takes the first cell of the dock. Replies that stand in the corner stand on her line, beside her.
- With the microphone's own rule (ADR 0096) nothing about hearing is new: held means heard, let go means written down.
- A page that wants to say something about her asks for her state; it does not work it out again.
- Rejected: a second, lighter picture of her for the corner (two of her to keep alike); film loops (eleven forms in three
  lights and five states, and no lips); a window of hers with a talk in it (the question box is there on every page); a
  greeting on every page (she would be in the way of the work).
