# Project pages: the open question

State of 28 December 2026. A project's page is the largest gap in the app: much of what is under it is
built, and how it looks has a direction the owner accepted that evening; pages of hers run in the app, but she cannot yet write one there from start to end. This page holds what is settled, what was tried and turned down, and what the next
design has to answer, so that somebody can think about it without the history.

## What a project is
Code Athena writes herself, which runs inside the one Athena window and replaces the app a person would have bought. No git,
no second window, no fixed kit of parts. Each project looks different because each use is different; what is taught to
her is a way of designing, with examples. A project can be a person's household, a small business, a study or a game.

A project added from a folder has a page of another kind since 1 January 2027: data in the app's store, put by a connected app, over the files of its repository
([features/project-pages](../../features/project-pages.md)). That Athena designs one of those herself is open.

## Settled
- **How it begins:** a talk beside the page ([ADR 0138](../../adr/0138-a-project-begins-with-a-talk-and-no-words-are-refused.md));
  what the person has already told fills the first records, with one Undo
  ([ADR 0172](../../adr/0172-what-others-rely-on-is-quoted-or-asked.md)).
- **What lies under a page:** the project's own kinds, records, figures and rules
  ([ADR 0136](../../adr/0136-a-project-keeps-kinds-of-its-own-as-data.md)). A page adds nothing up itself; it shows signed figures.
- **Where it runs:** a closed frame ([ADR 0170](../../adr/0170-a-page-runs-in-a-closed-frame.md)). It is not mounted anywhere yet, and nothing
  of hers may run in it before the open points at the end of this page are mended.
- **Pressing a thing opens it as a full view of its own**, with a way back. This felt right. No sidebar, no box over the page.
- **After a press nothing keeps a coloured ring**; the ring is for the keyboard.

## Tried and turned down
| Round | What it was | Why it failed |
|---|---|---|
| 1 | Everything on one view | type too small, a sidebar for detail, decorated titles, nowhere to look first, papers without care |
| 2 | One sentence, one picture, one next step ([ADR 0160](../../adr/0160-a-page-is-walked-drawn-in-levels-and-looked-at.md)) | simplified too far: no overview of a long project, no daily use, far below the app's own Home |

What went wrong in how we worked: every sample project was a few days old, so an empty page looked calm; a model that
judged its own kind of work gave round 2 seven and eight of ten; three rounds were made before the owner saw one.
The texts in `src/athena/pages/` teach the chosen direction since [ADR 0178](../../adr/0178-an-overview-holds-the-life-of-a-project.md).

## Chosen direction: reached, and running in the app
Three models each designed the same two projects, 4 to 5 months old with about 250 records, without seeing each other's
work, and the owner chose one for the **first view**. Then Athena drew by it for projects she had not seen: a wedding, a bike
shop, a thesis, a football team, somebody's debts. She wrote three whole pages, one of them for a first day with 12 records. The owner
accepted them on 28 December 2026.

It is to be **one of several kinds of page** a person can choose from: the one led by a picture. A more practical one led by figures, and a
branded blueprint, are for later; nothing under a page may take for granted that there is a scene.

The owner tried such pages in the closed frame of the app the same evening, with figures from signed rules: a great step, and probably not yet a page
they would work with themselves. The next kinds start from cases they tell of their own use.

From top to bottom, the first view is:
1. **The project's own places by name** in one quiet line at the top (for a house: schedule, money, decisions, orders, people, diary).
2. **A scene on Home's lit line:** the thing itself, drawn in fine lines. It is this project's own and stays for its whole life, so that
   somebody who comes back sees at the same place what is different.
3. **One or two large facts beside it**, those the person wants to protect: the day of moving in, the limit of the money.
4. **The months under the line, each with its one consequence**, the present one marked. A month opens what happened in it.
5. **Three quiet parts:** what is the person's to decide, with its last day; what comes, with who and when; what changed since the
   last visit.
6. **A line for writing** at the foot.

Amber is for what waits for the person or has gone over a limit they set. As a project ages the places stay and the contents move:
on day 1 a limit and a date with blanks between them, on day 200 a history under each month.

## What the design has to answer
1. **Coming back after nine days:** what does the person see before pressing anything? What moved, what is late, what waits
   for them, what is next?
2. **Every day, every week, once a month:** which act is quicker here than in a notes app or a table? If none, there is no page.
3. **Day 1, day 40, day 200 of the same project**, with 150 to 400 records, several strands at once, two people and a history. A
   design that only works on day 1 is out.
4. **Beside Home:** does it belong to the same app? Home has one cool light on near black, a fine ruled ground, shade made of
   thin lines, words standing on lit lines, amber only for what waits for the person, and large quiet type.
5. **Kinds of acts:** what may be moved, what is fixed, what belongs to somebody else: to be seen without a legend.
6. **A calm frame and an overview.** Not a choice between the two.

Good cases to draw, because most people know one of them: a flat being renovated, a thesis, a parent who needs care, a wedding, a
small shop, a season of a sports club.

## Where to look in the code
- `src/athena/pages/`: the texts she designs by, `CALLS.md` (what a page may ask of the window), `example/`.
- `apps/desktop/src/lumen/pages/`: the interview's paper, the filling, `frame/`.
- `apps/desktop/src/lumen/home/`: the standard. Its colours are `--lm-mt-*` in `lumen/theme/palettes.css`.
- `node scripts/look.mjs home` takes a picture of Home on invented data; `node scripts/frame.mjs` drives the closed frame.

## What a second reader found in the frame
On 28 December 2026 a second reader broke the frame in three places: a page could take hold of the private line and forge a press,
freeze the window with a very large or very frequent message, and send something out by a link pressed with Alt. All three are
mended ([ADR 0170](../../adr/0170-a-page-runs-in-a-closed-frame.md)); what a flood of messages still costs is written there. The
trial's checks found 7 of 30 planted faults, those of today 15; the rest were mostly faults of meaning and of handling, which need a reader.
