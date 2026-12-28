# 0160 - A page is walked, drawn in levels, and looked at

Status: superseded by [0178](0178-an-overview-holds-the-life-of-a-project.md)
Date: 2026-12-28

## Context

The first pages Athena wrote for invented people were rejected by the owner: too much on one view, type too small to read,
details in a sidebar, decorated titles, nothing to tell a thing that may be moved from one that may not, papers "painful to look
at", and all of it below the first meeting's standard. The prompt had asked for most of that. It set a floor of 12 px and
no scale, wanted everything seen without scrolling, named no second level, and had the page written in one go, unseen.

## Decision

1. **She walks it first** (`pages/USING.md`). Three to five ordinary days as acts; the sorts of things, with what each may do,
   what it refuses and how it is told apart; what stands on the first view, what opens, what is kept back; at most two questions.
   The answer is data and is given to the writer.
2. **Levels.** The first view says one sentence, shows one picture, offers one next step. Whatever is pressed opens a view of its
   own that fills the window; there is no sidebar and no box over the page. The page only names its views and papers; the frame
   opens them, brings the person back, keeps what was typed and moves the focus, so every project is walked the same way.
3. **A philosophy with examples, no parts** (`pages/DESIGNING.md`, `EXAMPLES.md`). Five sizes of type, what is read at 17 px or
   more and nothing under 15; distances, light, colour as a word. The shared look dresses the plain elements and stands in a CSS
   layer, so whatever a page writes wins over it. The examples run, and were looked at before they were put in.
4. **What leaves is designed too.** A sheet or a message is shown whole before it goes, and is judged like a view.
5. **She looks at it** (`pages/LOOKING.md`). A program opens every view and paper, takes pictures and measures; a reader who did not
   write the page judges the pictures beside one of the first meeting; the writer mends with small changes.

## What was seen

Three cases of 58 to 100 records, one written page each, two rounds of mending, writer and judge both Opus 5.6. The judge is a
model, and its marks are its own: they are no proof that the owner agrees.

- Every first view had one sentence, no sidebar and no type under 15 px. The judge gave them 8 for clear, 7 to 8 for readable, 8, 8
  and 3 for the papers.
- Opened views are the weakest: 5 to 7. The judge still held each page back at the end of its rounds.
- A page took 12 to 14 minutes of calls and est. $2.91 to $3.47 at list prices.

**First tries that nobody mended**, on cases the texts were not tuned on, in English, German and Arabic. Marks out of ten by a model:

| Round | Pages | Opened views | Proud | Shown by the judge |
|---|---|---|---|---|
| First, the larger writer | 4 | 4, 4, 5, 6 | 5, 6, 6, 6 | 0 |
| First, the smaller writer | 4 | 3, 4, 4, 5 | 4, 4, 4, 5 | 0 |
| Second, texts mended, the larger writer | 5 | 5, 5, 5, 6, 7 | 5, 6, 6, 6, 8 | 1 |

One page of the second round (a German one) had also been in the first. It went from 4 to 6 for its opened views and from 5 to 6 for proud. A second reader who did
not know the first held all five back; the one that was shown got 6 and 7 from them. So it does not hold yet without a mending round.

What the first round taught: the texts themselves allowed boxes that scroll, one example opened onto a stub, and the look squeezed opened views to
the height of the window. A page whose code adds up by itself left a rent of 3,900 a month out of a budget. Therefore:

6. **An opened view is read first; writing waits behind a press.** Nothing inside a page scrolls by itself.
7. **A page's code adds up nothing.** Every figure and list is one the person signed (`own/`), and the frame hands it over with its sentence.

8. **An opened view is for one moment, never "everything about it".** One sentence, one question, one largest thing, three acts at most.
9. **A draft waits for the person.** It is never shown as missing and never as settled.
10. **The program's findings go back to the writer first**, then one reading, one mend.

**The third round**: the same five projects, drawn anew once with points 6 to 10 and signed figures. Each cell has both readers' marks; serious faults are counted
by each reader on their own:

| Page | Opened views, unmended | after the mend | Proud, unmended | after the mend | Serious faults, unmended | after the mend |
|---|---|---|---|---|---|---|
| Tenants | 6, 6 | 7, 7 | 7, 7 | 8, 8 | 2, 3 | 0, 1 |
| Bikes | 5, 6 | 6, 6 | 6, 6 | 7, 7 | 4, 4 | 1, 1 |
| Nurse, in Arabic | 6, 6 | 8, 8 | 7, 7 | 7, 7 | 2, 1 | 0, 0 |
| Novel, in German | 6, 7 | 7, 7 | 6, 7 | 7, 7 | 2, 0 | 0, 0 |
| Flat, in German | 6, 6 | 7, 7 | 4, 4 | 7, 7 | 3, 3 | 0, 0 |

- Both readers would show three of the five; one of them would show Tenants too. Nobody would show Bikes.
- The bar set before the round was not met whole: on Bikes two labels run into each other. The program had measured nothing there, because they lie only 4 px over
  each other. It now finds such labels, and finds none on the other four.
- Tenants keeps one serious fault: a view about the written answers of all 60 flats offers a list with the 14 that are not reached.
- A page took 9.5 to 11 minutes of calls; the five were est. $13.95 at list prices. Without the readings that were only for this table it is less.

## Rejected

- **The smaller writer for this step**, for now. Both drew from the same walk by the larger one, and it had more serious faults: 21 against 15 on four pages.

- **A set of parts to build from.** It makes every project the same, and the owner asked for a philosophy instead.
- **A smaller floor for "notes".** It is where the density came back in.

## Open

- Whether the smaller writer holds on the mended texts; long names and a year of entries.
- The views and papers in the promise and in the closed frame are the contract's to add.
