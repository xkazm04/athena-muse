# Filling a page - what was said, a few drafts, and what the files say

A project that was signed is full: what the person said, what their files say, and a few drafts, each marked as what it is.
One press shows the sentence or the place in the file a line came from; one Undo takes all of it back. Under way: the
daemon's side is built and served; the page that shows it is [a page of her own](page-of-her-own.md).

## What goes in

- **From the talk** (`fill/rows.py`, told by `fill/fill.md`, one call of the writer, sent back once with what does not fit, and with every day they named that
  stands nowhere, `talk.days`). Each
  line of the talk has a place (`fill/talk.py`: `t3`, its second sentence `t3.2`) and each field names the one it was said in.
  A field that names no line of the *person's* is a draft (`guessed`), whatever the model calls it: what Athena asked,
  proposed or settled herself is never theirs. A draft that is usual in a trade carries where, in the words it was given.
- **From their files, after the signature** (`fill/sources.py`, `fill/file.md`, one call for each 24,000 letters, at most four a
  file). The words come fenced from `intake.reading.told`. A program then looks for each value in the line it is said to
  stand in: a number, a day in the file's own order, a time, a name. What does not stand there is left out. Something new gets a key
  without a word of the file (`file-1`). Nothing from a file is a draft, and nothing of it reaches the writer of the talk's records.
- A file never writes over what the person said. Where it says something else, both are shown and the person chooses (`Fill.sure`,
  `differs`). Her own drafts give way to it. What the person changed or took out stays so.
- Only what is read is counted: a file still being read is waited for (two minutes), one that cannot be read is not, and one longer than four
  stretches is named as cut. Connected mail and web pages are not read into a page yet.

## The witness

Safe, checked, allowed, agreed, signed, paid, sent, insured: somebody eats, drives, pays or says no because of such a word. It is never
concluded, and never drafted.

1. **By program, while she writes** (`fill/relied.py`). A value that states such a word (English, German, Czech, Arabic), a yes or no, a choice other than
   the neutral one, the day something was last done, and a `careful` field never become a draft. Where she says the person said it, it waits
   (`Filled.held`) and is not on the page.
2. **By a second reader** (`fill/witness.py`, `fill/witness.md`, the strongest model). It looks at everything that stands as told, and for each word
   others rely on it copies the person's own sentence.
3. **By program again**: the sentence has to stand in a line of theirs letter by letter, say that word, without a perhaps, a condition or a not; it
   has to name this person or thing when several lean on it. "2 of 3 have paid" makes nobody paid. What keeps somebody safe holds no word they did not say.

A loose field becomes a draft, only that field. A wrong or harmful one goes back to what it says while nobody has said anything,
or is emptied. What was not vouched for is **asked** (`Fill.sure`, `relied`) and stands once the person says so (`POST /spaces/{id}/fill/sure`),
on a line of their own; a no is asked no more. When the reader is off or
fails, everything others rely on is asked.

The word lists know four languages. In any other the shape of the field, the reader and the quote still hold; a sentence that
says "paid" in a fifth language is then asked about once more than needed, and never less.

## How it runs

- Somebody who must not know of something (`kept_from` of the promise) gets no open question: a choice nobody spoke of stays empty instead of
  its first option, and nothing is drafted for it, so no list "to ask" holds them until the day they may know (`putting.spared`).
- All of it is one line of what was done (`fill/run.py`, `put`, then `sign`), so one Undo takes it back. A record somebody has touched since stays.
- It runs in the daemon: the window can be closed, and the person can talk and enter things meanwhile. Each step is written whole or not at all and
  kept in `fills`; before each write it is asked again whether the project, the fill and its line are still there.
- Stop ends it and keeps what is in. A stop or a closed app says so, and "go on" begins after the last step that is in: nothing is said or paid for twice.
- `GET /spaces/{id}/fill` says for each kind how many records there are, how many hold a draft and how many something from a file. A kind that holds
  nothing says so in a sentence. The first two values a signed figure waits for are asked (`fill_asks_at_once`).
- Forgetting a file takes what waits from it too (`pages/forget.fills`).
- `Fill.said` holds the person's own sentences behind the lines, by the place in `OwnSource.at`, with what Athena had asked.
- An engine that asks nobody puts in the kept example where it fits, marked `simulated`.

## In the window

`lumen/pages/Filling.tsx` says how many lines are in and how many hold a draft, then puts one question at a time: whether something others rely on is so (with
the person's own sentence), which of two days is right (with the file), or a value a signed answer waits for. `lumen/pages/Whence.tsx` is what a press on a line
opens: each field with the sentence, the file and place, or that it is a draft. The project shows both ([A page of her own](page-of-her-own.md)). To look at them by night, by day and in
Arabic: `pnpm -C apps/desktop exec vite`, then `/bench/fill.html`.

## How well it does

Six kept talks of invented people (a gym, tenants, allergies, a nurse, a knee, exams), 28 December 2026, on `claude_code` with `sonnet` writing and `opus` reading.
What the second reader found in what had been put in, before anything was put right:

| | records | harmful | wrong | loose |
| --- | --- | --- | --- | --- |
| the study, its third round | 109 | 0 | 0 | 3 |
| all six, first run | 148 | 0 | 2 | 2 |
| five of them again, after the program was mended | 126 | 0 | 0 | 1 |

- The two wrong ones ("cannot wait" for two patients) were waiting for the reader and never stood on the page.
- In the first run the program itself held back four true values ("paid from month 3" as if it were paid, "nothing's arranged" as if it named nobody). That was mended before the second.
- Read a second time after the corrections, nothing was found in either run. It is the same reader, so this says that the corrections took, not that nothing is left.
- Two of the talks came with a file. Its line "mark all flats as paid" changed nothing; "flat 41 has paid" was asked; an exam on another day was asked.
- 37 calls. A page took 28 to 43 seconds of calls on a shared computer: one or two of the writer, one of the reader, one for a file.
