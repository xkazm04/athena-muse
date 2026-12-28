# The interview - a project begins by talking

Built 2026-12-28. Decision: [ADR 0138](../adr/0138-a-project-begins-with-a-talk-and-no-words-are-refused.md). It runs on
[the way she talks](talk.md) and on the daemon's [build-up](buildup.md#the-talk).

## What a person can do

- **Say what they want** at `#start`, or what should change in a project they have. She has the window to herself, as in
  [the first meeting](first-meeting.md).
- **Answer one question at a time**, by hand, by typing, or by speaking where a voice is set up. She says first what she
  understood of the last answer. Words that choose nothing are kept as well: she says what is still open and what she
  goes on with.
- **See what an answer changed.** Beside the question stand the page's title, what the last answer told by its name, and
  what the page will show, large enough to read in passing. *Everything so far* opens the whole of it, each fact with
  the words it came from, and any answer can be given anew.
- **Leave it to her.** *You decide*, *I don't know yet* and *That is enough* work at every question, and so does asking
  other makers' models ([consult.md](consult.md)).
- **Come back later.** The talk is kept in the daemon: the same question stands there, and nothing is asked twice, nor a
  part of a question they have told already.
- **Sign one paper.** What they told, how it counts, what she keeps, what she may read, what always waits for a signature,
  how she read words with two meanings, and what is not sure yet. Each opens as a view of its own. After the signature
  what they told stands in the project's brief.
- **Go away while she writes it.** What is there can be read at once. The paper says that how it counts is still being
  written and that this mostly takes one to two minutes. *Go home meanwhile* leaves it to her: Home shows the paper among
  what waits once it can be signed, and a notification says so to whoever does not have it open.

A build-up about software in a folder, and one whose questions have something to touch, keep the older stage
([build-up.md](build-up.md)).

## How it works

`apps/desktop/src/lumen/interview/`: `Room.tsx` alone says how the room is laid out, and another arrangement is another
version of that one file. `steps.ts` turns a question of the daemon into a step of the talk and an answer back; `course.ts`
sends it and waits for the next; `Beside.tsx`, `Told.tsx` and `Paper.tsx` are what stands beside and over the talk. She
sits in a seat of the frame (`her/scene.ts`, `talk`), never a second picture of her. Where words stand, nothing of her is
drawn behind them: `her/written.ts` tells the place, for the first meeting too. While a talk is on the stage the
frame draws no head and no dock.

What they told is put into the page before the signature, on a line of its own (`fill.put`, [filling.md](filling.md)). What others
rely on, such as "paid", waits until a second reader found the person's own sentence for it after the signature; without
one it is kept as a question (`Fill.sure`). Each answer is handed on as one line, so that all of it stays the person's.

## What it came to

Eight invented people (simulated) talked to the real model on 2026-12-28, up to the paper. *Before* is the build-up as it
was, with the same people; an act is one answer, and pressing an option after a refused answer is a second one. Facts are
those a checker finds word for word on the paper, without the person's own sentences quoted back.

| Person | Acts before | Acts now | Facts on the paper before | Now |
|---|---|---|---|---|
| told "I've got sugar" | 7 | 5 | 0 | 5 |
| shares a flat and pays first | 6 | 5 | 0 | 3 |
| migraines, an appointment | 5 | 5 | 0 | 3 |
| twins, seven weeks old | 6 | 5 | 0 | 3 |
| stops smoking | 8 | 5 | 0 | 4 |
| theory test, works nights | 6 | 5 | 0 | 2 |
| flooded cellars | 8 | 5 | not counted | 4 |
| a nurse who washes floors | 6 | 5 | not counted | 1 |

No answer was refused. The migraine talk was held a second time after the last change to what the model is told, and that is
the one in the table: the person told four facts, three are found word for word, and the fourth, how often it comes,
stands there as "Attacks a month: two or three". The first time it was five of five. The others were not held again. A talk took five to seven calls and 110 to 150 seconds of the model's time.

## Known gaps

- What waits to be asked after the signature is kept and served, and nothing shows it until the page does.
- Every sentence of how it counts stands on the paper, the first one in sight and the others behind "and N more": nothing
  that counts is signed unseen.
- How it counts is written once all is answered, and the signature waits for it: 55 to 111 seconds
  in eleven talks with the real model.
- Three lines of hers over many cards in a low window still touch the chin of the form made of birds: she stands on the line
  and cannot be moved up.
- After the signature the project opens on the page it had before. Drawing one from this talk is
  [a page of her own](page-of-her-own.md).
