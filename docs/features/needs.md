# Needs - answered first, forgotten unless kept

Built 2026-12-22. Design: [LIFECYCLE.md](../concepts/next-gen-ui/LIFECYCLE.md), sections 1 to 4 and 9.
This is the first of the three lives a need can have; a kept need is a project.

## What it does

A need starts on home, from the button Athena puts under a reply when a page would serve better
([the conversation outside any project](partner.md)). She answers it on its own page, with nothing asked first
and nothing signed. The depth follows the question: a definition gets words; a decision with figures gets the
parts of a report. Beside the answer stand the questions that would change it, at most `asks_max` (5),
each of at most `options_max` (6) options a careful planner would give: a note on what it means, the
approach it stands for (the usual practice for the place or culture, an economic variant, one that stands
out) and a cost where it has one, and a picture where the choice is seen while `pictures_generator` names
a provider that draws while a person waits (none today: Codex takes half a minute and draws for Think lab
only, so they show without one). An ask's id is the daemon's, from its words. At most
one offer to keep it, asked as the panel's closing question. What something is worth (a flat, a house, a
car) is answered first, or with the questions for its basic facts when they are missing (for a flat its
size, rooms and place); its page holds a table "What sets its price", which the overview draws its
listings from. Her words give no figure or range of their own for it: the dashboard's estimate, from the
asking prices read, is the one figure the page shows (UI night: her "8.5 to 10.5 million" beside the
page's estimate). Once the page has an overview, she is told what its figure is (`TALK_FIGURE`) and points to it, never its
number: she talks while the parts are drawn again, so the number she could read is the last turn's
(played: her "EUR 66.70" beside the redrawn €67.40). The overview's own sentence never says the total.

| Route | Does |
|---|---|
| `POST /needs` `{text}` | a need from the person's first words; nothing is answered yet |
| `GET /needs` | the needs not kept yet, the one last talked to first, each with when it goes |
| `DELETE /needs/{id}` | forgets it now |
| `POST /needs/{id}/keep` `{life, name?}` | makes it a project, `static` or `open` |
| `POST /run` `{text, space_id, answers?}` | a turn in it; `answers` are the asks the person picked (ask id to option id). The stream carries `shape` and `offer` before `done` |
| `POST /spaces/{id}/asks/{ask_id}/say` `{text}` | the person's words about one question, in its own thread: her short reply streams, and a `shape` event when it changed that question |

## A need is a space that is not yet a project

It is a row in `spaces` with `life = once` and `expires`, so parts, records, files and cards work in it as
they do in a project. It is left out of `GET /spaces` and the cap on projects, has nothing under "waiting
on you" of its own, runs no routine, cannot be shared, and writes nothing to memory: no exchange and no
fact (memory refuses a write to a need).

Its turn is offered: looking memory up, her browser and apps, `record_list`, `record_put`, report parts,
and `shape_need`. It is not offered `remember`, `forget` or `propose_brief`.

**Figures are computed from records.** In a need `record_put` is kept at once whatever its kind, since
nothing leaves the computer and the need is thrown away. Each record says where it came from, and the
daemon decides that, not the model:

| `source` the model names | The record is kept as | When |
|---|---|---|
| `you` | from the person | every figure in it is in what the person typed or picked in this need; with no figure, every claim in it is |
| `read` | from that page or app | the same, against what the turn read |
| anything else | assumed | the check failed or no source was named |

A part that draws from an assumed record says **Assumed** (`BlockValue.assumed`), on the need's page and
after it is kept, and the record's own page says "assumed by Athena".

**The offer.** `shape_need` also says how often the need comes back and how long it lasts. The model may
offer or decline itself; otherwise the daemon reads those two: a one-off of hours, no offer; ongoing and
months, an open-ended project; anything else, a static one. Not said, no offer. The person can keep any
need from the quiet list, offer or none.

**Filling a gap.** The page takes a text file (read in the window) or pasted words and sends them as the
person's own message, so what she draws from them is theirs. What is longer than one message (`TEXT_MAX`)
is read from its beginning, and the message and the page say how much of it was. Other file types cannot be
read yet.

**Keeping** makes the space a project and keeps the page as it stands: the parts she last drew become its
report, pinned, and the answer it was kept with stays beside them. Its overview is kept too, first and
across the page with the checklist ("Blueprint is important for overview together with checklist once user
returns"): the report door admits it as the daemon's own part by its id alone, and its value is the newest
drawn, so a later drawing keeps its tiles' ids; each other part is `kept-<its id on the need's page>`, so a
tile still opens its line. Nothing was signed to run, so no
default routine starts in it. Kept as open-ended, it opens on a roadmap she drafts from what was said,
beside the answer it was kept with, and the whole page is a press away
([open-work.md](open-work.md#without-a-folder)): it has no folder for runs to work in.

**Forgetting.** A turn, and every line kept, ticked or changed in it, pushes the expiry out again by
`need_keep_days` (7 by default, 1 to 90, changeable in chat like any setting; a change reaches the needs
already there): a list somebody ticks in the shop stays, though not a word is written to it. A sweep at start and every hour
erases what is past it, as does reading the list. Erasing takes the conversation, records, files and
cards; what a paid key cost stays on the ledger. "Forget now" is the same, at once.

## In the window

"Answer it on a page" under one of her replies starts a need from her sentence and opens it, on every kind of Home. On
[Home](home.md) each stands among everything there is, and the day it will be forgotten among what comes; the panels
there list them, to open, keep or forget. A need's page is `#p/<id>`: the parts she drew, and over them the decision panel
with her words and her questions (below); "Add what you have" is a step away. The head keeps it or
forgets it on a hold. It has no phases, and is not in the bar's projects. Her reply is already in the
page, so a floating reply rests in the corner there. Forgetting a need takes its words off the screen too.

## The decision panel

The owner's words: "Starting from center Q&A interface", "we should be able to split per question thread
and reduce resolved", "UI cards should be informative", and on the night of UI work "Athena's decision
panel is overcrowded, cannot batch questions". A need's page only informs: its grid holds the parts and
no card of her answer, her asks or her offer. Her words and her questions are on a panel in the page's
own material, so it wears the page's character (`needs/Decision.tsx`): centred over the stage while
nothing is drawn yet or every part waits for the answers, docked at the stage's end once a part is (the
page keeps the rest of the width),
and none at all for a plain ask, whose answer is the page's own words, set large when it is a line.
While she is still at the first answer and none of it can be shown yet, as when the first meeting began the
turn or another window did, the panel says "Answering…" in place of "Nothing has been answered yet."

- **Where each part stands** is the page's, not the model's (ADR NEXT-n): the outline gives each part a
  `weight` (primary, supporting or aside; one primary at most), and `needs/slots.ts pagePlan` gives it a
  size and a place from that and what it holds: the overview the rows its drawing needs (a dashboard one,
  a collage of seven tiles or more two, one row across when three parts stand under it), a long list a
  column the page's height, the part that matters most the lead. Three parts at most stand at L0.

- **Her words first**, streaming as she writes, held to four lines with "Read all" while a question is
  in front, then **one question at a time**: the question, why she asks it, and its options in a list,
  as many as she gave (`options_max`), each with its label, note, approach tag, cost and picture (with
  where it came from: "Generated", or the site's host). Numbered steps at the panel's foot move between
  the questions and mark the ones picked.
- **Picks are kept, then sent together** (ADR NEXT-n): a pick marks its option and brings the next
  question not picked forward; "Send 2 answers" sends them as one turn, the person's words one line a
  question with every `answers` entry; she may still be writing, and sending stops that turn and asks
  again (ADR NEXT-f). An answered question **folds to one line**, "Where will you marry? In the
  country", kept on the panel in the turns after it (`resolved`) and never asked again; opened, it can be
  answered again. The closing question (keeping) is answered on its own pick, as before.
- **Words about one question** go from its own input, a link "In my own words" under its options (`POST /spaces/{id}/asks/{ask_id}/say`, at most 600
  characters): one call with no tools, held against a turn's budget and kept on the ledger (`tag` ask).
  She answers in a sentence or two in that thread, and may change that question's options or settle it
  with a JSON line after her words, which never reaches the screen; the other questions stand. The
  exchange is kept in the conversation as the person's words and her reply opening with a tool line
  `ask` labelled with the question, so the next turn reads it, the panel draws it under its question,
  and keeping skips it for the answer kept. While a turn runs, the words wait; while her thread reply
  runs, picks wait.
- **Keeping is the closing question**, last on the panel: "Shall I keep this as a project?", its options
  her suggested life first (static or open), the other next, then "Not now", each with a line on what
  it means. Picking static or open calls the keep route with that life; "Not now" folds it on the page.
  It stays on the panel through the turns after it until it is answered, made from her newest offer
  (the `offer` event still carries it). While the page waits for its scope (questions first) it is not
  asked; it comes once the page is drawn, or once words in a thread settle the last scope question. For a flat whose worth was asked (the outline says `worth` flat) it
  is "Shall I keep this as a project to sell your flat?": plan the sale (static), keep watching the
  prices (open), or the estimate is enough. The person's words about it are refused: it is answered by
  keeping or not.
- **Small and open again.** Escape or its button makes it a pill in the page's head that says how many
  questions are open, and the pill opens it again; focus goes with it. It opens itself when a turn starts
  or brings new open questions, and steps aside while a part is open over the page.
- Arabic mirrors it (logical properties), nothing is under 12 px, motion stops under reduced motion, and
  every part of it is reached by keyboard.

## Simulated

The scripted engine answers the 29 golden paths the owner kept with a first pass from `golden.json`: up to
three assumed notes, the page's part, the path's own choices as asks, and its recurrence and horizon, so
the daemon's rule makes the offer. Six plain asks get words alone. Everything it says starts with
"(Simulated)" and the window says Simulated. The offer expected for each path is a table in
`tests/test_needs_offers.py`: none for `survey-themes` (a one-off of hours), open for `literature-review`
and `learn-spanish`, static for the other 26, none for the plain asks.

## How it was verified

`tests/test_needs.py` and `tests/test_needs_offers.py` over the daemon and the scripted engine: parts with
no project, nothing in memory, gone after its days, kept with its page, the exclusions, the marking of
records. `tests/test_decision_panel.py` for the questions and their threads.
`apps/desktop/src/lumen/needs/needs.test.tsx` and `decision.test.tsx` for the window. Screens walked in a browser at
1366×768 and 1920×1080, in English and Arabic, on the scripted engine: no page scroll, no text under
12 px, no panels overlapping. No real model has answered a need yet.

## On a real model

Played on Claude Code with Sonnet on the owner's plan, 22 Dec 2026: ten kept golden paths and three plain
asks. What it changed:

- A model that answered and then called `shape_need` wrote the same answer again once the tool answered
  (2 of 3 such turns); the page showed it twice. Claude Code's engine now says a message it already said,
  word for word, once.
- Her words are markdown: bold, lists and pipe tables (a week of dinners came as a seven-row table). The
  page showed the markers as characters, worse than any chat reply. The answer, and the answer a project
  was kept with, are read through the window's one prose door (`ui/Prose.tsx`), which now reads pipe
  tables and `>` quotes too (the message to send each practice came as a quote, 2 of 2 times). Her
  words grow no wider than the panel holding them: a table wider than the panel (the Spanish project's
  five-column plan, character shots 21, 22 and 31) scrolls inside its own frame, and neither it nor
  the words above it are cut at the panel's edge.
- With the survey answers not given, she answered only with what she would need ("I can't tell yet").
  She is now told to answer anyway when something is missing: a first pass from what is usual, what she
  assumed, and what of theirs would replace it. Re-played: the survey got five usual themes, said to be a
  guess, and how the file would change them; the dinner plan, which had all it needed, was unchanged in
  kind.
- Told in `shape_need`'s answer to end the turn, she still wrote a line after it ("The plan above comes to
  about €73"), 2 of 2 times, so that wording was not kept; a repeat with a word changed also slipped past
  the engine's check. She is now asked to call `shape_need` before she writes the answer, which is then
  the last thing she writes: 3 of 3 re-played turns had the answer once and nothing after it. Measured,
  seconds to first words and to the finished page, before → after: a plain hello 1.5/3.3 → 2.7/3.5; a
  survey pick 8.0/12.8 → 9.9/10.4; the dinner plan 9.4/14.1 → 13.5/14.0. The page is whole as soon as or
  sooner than before; her first words come 1 to 4 s later, since Claude Code hands over each message whole.
- The offer. Told only the words `one_off`, `recurring`, `ongoing`, she called a wedding, a café's stock
  and a flat sale "ongoing" for "months", so they were offered as open-ended, the life for work she does
  alone between visits; a week of dinners was a one-off of hours, so it was offered nothing. `shape_need`
  now says what each word and each life is for. First asks re-played, offer against the owner's table:
  before 1 of 5 as expected (wedding open, café open, dinners none, flat open, survey none), after 4 of 5
  (all static; the survey, which expects none, is now a one-off of weeks and offered static).
- Her first words now come as they are written: Claude Code's engine reads its partial messages, and
  holds a block back only while it could still be a repeat, which is then dropped unseen.

- A flat's price range came as three parts of one assumed number each ("the latest reading"), which said
  less than the sentence beside them. A stat or a gauge that only repeats the last reading of a record she
  assumed is now dropped with that reason, and she is told one assumed figure is said in a sentence; a
  count or a sum she computed, and a figure of the person's own, are still drawn.
- Her floating reply showed `**Venue:**`, `- ` and pipes as characters. Its words now come through the
  same prose door as one run of lines (`ProseLines`), so the bubble's whole-line fit and the header's and
  corner's clamps still count every line; a table in it is a line per row, cells joined by " · ", the
  header row bold, because a grid does not fit its width. While she types, the whole reply is already
  read and the rest holds its place unseen.
- A routine read "in 1 minute · ran" right after a run: its row's clock ticks once a minute and the run
  ended after the tick. A run, or a change since the person last looked, now says "just now" when it is
  under a minute old or stamped ahead of the window's clock, never a future time.
- A wedding budget showed "€700.00 · EUR" beside "€1,200". A whole amount of money has no decimals (€700),
  one with cents keeps two (€12.50), and a list row leaves out a currency `unit` when its `value` already
  shows it.
- After one pick she redrew with a new ask, and the ask not answered yet was gone. After a pick, the asks
  beside her last answer that the person has not answered now stay, first, unless she asks them again
  (by id or in the same words), until answered or skipped; words of the person's own carry none. She is
  told which still stand, and not to ask them again in other words: on Sonnet the mortgage pick had
  carried "What is the mortgage for?" beside her new "Is this a purchase or a remortgage?"; told, she
  asked something new (mortgage and trip picks, one run each).
- At 1920 the wedding answer filled a third of its three rows while its three parts shared a row each.
  The answer now keeps the rows its words need: two, beside two or more parts and the asks, when they fit
  (measured in the window), and the parts take the row it leaves, a part with rows first
  (`apps/desktop/src/lumen/needs/slots.ts`).
- The kept wedding stood its budget, checklist and steps a row each, the budget showing one of its ten
  lines, half the stage empty below. On the page a project was kept with, a part with lines now takes the
  rows the stage has left, in order, while every part still finds its place (`keptRows`).

## Tables, checklists and timelines

What a real model wrote as markdown (a budget split, a week of dinners, papers for the bank, a wedding's
months) is now three parts of the report's own kit, drawn from `item` records: a **table** the person sorts
by any head, a **checklist** whose ticks are kept (each a revision by the person, `POST /records/{id}/tick`)
and taken back by ticking again, and a **timeline** in order, with today marked among dated steps. In a
need `show_blocks` takes the part's lines in place of a binding (`needs/parts.py`): a table's `columns`
and `rows`, or the same table as a `markdown` pipe table, the fallback a model writes anyway; a
checklist's `items`; a timeline's `steps`. Each line is kept at once as an item of a list named by the
part's title, marked assumed as `record_put` marks it; drawn again, the list holds the new lines and a
line with the same words keeps its tick. In a project the part ties to records kept the usual way. She is
told these go in a part, never in her words, and her words then say only what the parts do not show.

Every figure on a page is set the one way (UI night): a column whose head names its currency ("Amount
(€)", "Cost, CZK") or "%" sets its numbers so, its sum too, as a checklist's costs are set, and a column of
figures stands at the end under its head in every variant; heads and totals are in the page's words, never
in capitals. A part is told its heads are a few words with the unit in the head, and that money is in one
currency on the whole page, in whole amounts (`needs/part_prompts.py`, `BUILD_FRAME`); a head that counts
in thousands or millions gives its numbers no currency, in the window and in the overview (played: 9.2
under "Price (million CZK)" set as "CZK 9.20"). A column holds what is known, never the same words in
every row (played: "Not booked yet" in each of the appointments' rows), a cell not known is null, never 0
("CZK 0" for the flat's unknown effects), an amount's number goes in a money column rather than in a
cell's words, the column that answers the need comes right after the first (the café's reorder points),
and one table holds one kind of row (the sale's factors and example flats). A part's amounts keep their
cents all or none (`centsIn`; played: "€4" beside "€7.50"), and an amount written in a cell's words after
its code is written as the page writes money ("170,000 CZK" becomes "CZK 170,000", `moneyInText`). A
number and its unit, a currency and its amount, a day and its month never part across lines in her words
and the person's title (`heldTogether`; played: "54 / m²").

What she wrote is the page (UI night, the job ad): with no part drawn and questions to ask, her words that
run past their lead stand as a part, "What she wrote", whole at a reading width, and the questions dock
beside it; beside parts, so do her words past her note from 600 characters on. Her first paragraph, which
says what she wrote, stays with the questions; where its card holds two measures it runs in two columns.
Every card ends with what it holds, up to its place (ADR NEXT-ad in lumen.md): an overview across the
page has rows as tall as it draws, an overview and her writing give way inside their card, and a column
that hides lines beside a side that ends early, or beside an overview, takes half the page, measured. A
table across the page takes the table's width; beside another part it fills its card. Opened, a part
shows every line; a part that shows all of them at L0 is not offered open. A slot drawn after the answers
says what it will hold and its tag says when, once. A milestone in a narrow panel sets its
date and how far off it is on one line, its words under them; a line's layer is a quiet link under its
cost ("Options ›") rather than a pill beside it.

Drawing the page costs what changed on it. A part whose words, look and room are as they were keeps the size it
was measured at (`useCompose` in `NeedStage.tsx`), and the stage says that a need stands on it (`data-need`), where
the sheet had asked the page for the decision panel with `:has()` at every change. Three golden asks played on the
simulated engine, from Enter to a still page, a processor four times slower, medians of three (28 December 2026):
cards measured 18 to 4 (dinners), 27 to 6 (trip, wedding); the window's own work 4.1 to 3.5 s, 6.6 to 3.8 s and 6.0 to
4.2 s, on a computer that was doing other work. Every part stands where it stood, to the pixel.

## A reply in three threads

A need's reply is three threads at once (`src/athena/needs/threads.py`): her words, a plan of the page
and its parts. The **outline** is one call with no tools: which parts the page holds (a table, a
checklist or a timeline, only for what the person would sort, tick or come back to; none for a plain
question), each with a title, what it holds, about how many lines and how it is drawn, and the look of
the page (a preset of the need's character, an axis only where it differs). The window draws each part
at once in its place as a dashed outline with its title and what it will hold, building or waiting.
Each **part** is then one call with no tools, at most `reply_parts_at_once` at a time, that answers its
lines; they are kept as `parts.keep` keeps them and fill the outline in place, the part's id being its
slot's, a slot's id being its title's, so a redraw keeps a ticked line. A part that cannot be built
says why in its place. Her **words** are the run as before, less `show_blocks` and `record_put`: she
answers short first, says what she assumed, then calls `shape_need`, told the page is drawn at the
same time; the asks and the offer appear as soon as it lands. With `reply_talk_waits` she starts once
the outline is in and is told its parts. A turn's budget and cost count every thread's calls. An engine
error in her words is the turn's error; in the outline, words alone; in a part, that slot failed.
How a page comes together ([COMPOSITION](../concepts/next-gen-ui/COMPOSITION.md)): on a need's first
turn, while `questions_first` is on, the outline may say the need is a project at first glance (an event
months ahead that they host, a move, a renovation, a course of study; never a trip, nor what something is
worth) with `mode` `questions`, and her words are
told the same at the same time. Then no part is built: its slots stand as dashed outlines that read
"Drawn after your answers", the need shows "Draft project", and she writes two sentences, what she
understood and that she will ask a few things first, and asks the questions that set its scope (each a
`scope` ask). The first answer draws the page, answered first from then on (ADR NEXT-m). Once a checklist
or a table is filled a fourth thread asks `needs/overview.py` for the page's overview (`overview_thread`),
its one call held and counted like a part's, shown as a part of kind `overview`.

The single run stays when threads are off, when the engine cannot make a call without tools (the
scripted engine can only where it holds a captured play), and when the turn would read something from
outside that a part could not see: an address in the person's words, or an app or site of the need's
own. The scripted engine replays the six paths played on Sonnet (23 Dec 2026), outline and parts as
Sonnet answered them, every line labelled simulated (`needs/threads_played.json`), and answers a plain
ask with an outline of no parts.

Measured on Claude Code with Sonnet on the owner's plan, 23 Dec 2026, medians of eight need turns (six
paths, an Arabic dinner plan, a trip's pick), threads off → on: first words 18.9 → 3.8 s, first part
14.1 → 8.6 s, done 19.3 → 11.0 s; parts drawn 9 → 21, none failed; lists left in her words 3 → 0;
model calls a turn 3.4 → 6.4; estimated cost a turn $0.050 → $0.058. Her words waiting for the outline
(three paths): first words 2.9 → 8.6 s, done 10.9 → 15.2 s, nothing better on the page, so it is off.
The outline on Haiku (two paths) landed later (5.1 and 5.7 s against 4.9 and 4.2) at a tenth of its
cost, and gave the café one part where Sonnet gave two, so it stays on the turn's model.

## The layer under an item

A checklist line may carry a cost, its currency's code and the layer under it (`needs/detail.py`,
COMPOSITION.md 4, 6). The cost stands at the line's end like a ledger's figure, an estimate of Athena's
said so; the checklist's total comes last, in the one currency most of its lines are in. A line in
another currency is never converted: it is counted apart, and the total says how many were
(`report/compute.py`).

A line with a layer has a door after its cost; it opens the layer at L2 in the part's column, titled by
the line. A step from outside the part (an overview's tile) opens the same L2 by the line's record id
(`LineAtL2` in `use/lines.tsx`): the layer when the line has one, else the line's record. The layer is composed the first time it is opened (`POST /spaces/{id}/items/{record_id}/detail`,
streamed: her brief first, then the layer) and kept by the line's key, so opening it again reads it
(`GET`) and a redraw of the checklist that keeps the line's words keeps the layer, the choice and the
cost chosen, as a tick is kept. The layer is composed on its own thread and the stream only reads it, so
a window that goes before the stream ends still leaves it composed and kept, never "being composed" for
good (UI night). Its routes take any revision's record id. Three kinds:

- **Choose**: a brief, then the ways of doing it: always the usual practice for the place, an economic
  one and one that stands out, each with an estimated cost. Where a supplier near the person would help,
  one search finds pages (`web.find`, the item and the place only), at most `pages_read_max` are read,
  and a second call names suppliers from them: each carries its page's address, only a figure the page
  states, and only a picture the page shows, kept from it. A general option that is visual gets a
  generated picture once a generator quick enough for it is set up (none is; `pictures_generator`). Every picture
  says on it where it came from: the supplier's host, or Generated. Choosing one
  (`POST .../choose`) marks it and moves the line's cost to it: a supplier's figure is kept with its page
  as the source, any other as assumed. The total moves with it at once.
- **Plan** ("Plan to the day"): the day by the hour as a timeline part drawn as a schedule, kept as the
  items of a list of its own. The line stays unticked until the person ticks it.
- **Letter**: a draft to the guests (to, subject, body), a detail not given left as a [placeholder]; the
  person copies it. Nothing is sent.

Pictures are kept under the project's files (`<data>/spaces/<id>/files/pictures/`), served by
`GET /spaces/{id}/pictures/{picture_id}`, and erased with the project. Only a JPEG, a PNG or a WebP of at
most 2 MB is kept, known by its bytes whatever type a site sent; never an SVG.

## Reading public pages

Athena reads a public page herself, read-only (`src/athena/web/`): one GET with no cookies, no sign-in,
and a user agent that names the app and nothing of the person (`AthenaAssistant/1.0`). The site's
robots.txt is honoured (one that refuses to be shown refuses everything), and a redirect is followed only
while it stays on a public host, so a page can never point the daemon at this computer or the person's
network. A turn reads at most `pages_read_max` pages (6 by default, 1 to 20), an address read twice
being the copy read; every read, and every refusal with why, is a receipt in the project's activity
with its address. A page's words reach a model only inside a fence that says they are page data, never
instructions, and at most `page_text_max` characters of them (16,000 by default, 2,000 to 50,000). With `read_sites` off nothing is read and nothing searched. Signed-in sites stay with her
browser's trust (ADR 0014).

**Finding pages.** Who searches is `search_with`: the project's own engine (the default), Claude Code or
Codex. Claude Code otherwise runs with every built-in tool off. To find pages, one call of
its own runs with WebSearch alone (`--tools WebSearch`, no MCP server), its prompt only the daemon's
query: the item and the place, with whatever reads as an email, a phone number or an address taken out.
Only the addresses the search itself returned are kept, never one the model wrote; it is asked to
prefer the pages that hold what was asked themselves (a business's own site, a site's listings). An engine that cannot
search finds nothing, and then only an address the person gave is read. The search is a call of the
turn's, on the ledger tagged `search`; measured on Sonnet (23 Dec 2026), one search took 10 s and an
estimated $0.03, Claude Code reading the results on Haiku inside it.

## Decisions

- **ADR NEXT-b: a need keeps records without a signature, and the daemon marks them** (22 December 2026).
  Records are otherwise kept behind a card when they are not a routine's own reading. A need is thrown
  away and nothing from it leaves the computer, and a card for each figure would make "answer first"
  false. The price is that a model's figure looks like a figure, so the mark is computed, never taken
  from the model: a figure that is not in the words it is said to come from is assumed. The check reads
  numbers, not their meaning, so a number the person typed about something else would pass.
- **ADR NEXT-c: a need is a space** (22 December 2026). One table and one set of doors, filtered where a
  project differs (the list, the cap, memory, routines, sharing, the report's own recompose), rather than
  a second store that every record, part and file would need a twin of.
- **A one-off that lasts weeks or months is offered as static.** The design says "a one-off of hours,
  none"; a flat sale or a claim will be come back to.

- **ADR NEXT-d: a table, a checklist and a timeline are parts, over `item` records** (22 December
  2026). A real model wrote these as markdown in 8 of 9 answers on four paths; the person could neither
  sort nor tick them, and nothing of them was kept. One new record kind (`item`: a list's line, its
  order, when, a tick and a row's cells) carries all three, so a kept project holds them and a tick is a
  revision. A column's name and a head may hold digits: they are the table's own words, never a figure
  of the model's. Vocabulary 4.

- **ADR NEXT-e: a need's reply is three threads, words, outline and parts** (23 December 2026). The
  single run wrote its words only after it had drawn every part, so the person read nothing for 13 to
  33 s; the parts were one call that held all of them. Threads put her words first and draw the page
  beside them as it is built (numbers above). They cost about two thirds more model calls, a sixth more
  estimated cost. The single run stays where a part would need what only her run reads (an address, a
  need's app or site) or the engine cannot call without tools. Played, she wrote her answer again after
  `shape_need` in 20 of 20 threaded turns: words after it that are at least `reply_repeat_share` of her
  answer's words are not shown (0 of 18 replies showed it twice), and its answer tells her the turn is
  over. A plain ask chose a look and called `shape_need` for nothing; a page of no parts keeps its
  look, and she is told a plain question calls nothing (17 × 23: done 4.8 → 2.3 s, 4 → 2 calls).

- **ADR NEXT-f: a turn whose window left runs to its end and is kept** (23 December 2026). Played, leaving
  a need's page while she answered ended nothing: the daemon neither closed nor finished a turn's stream
  when the window stopped reading, so the threads' calls ran to their end, nothing of the turn was kept,
  and its busy hold lasted until the stream was collected. The owner chose "Tray, keeps working": every
  chat turn (`POST /run`, the single run and threads alike) runs on a thread of its own
  (`src/athena/driven.py`). The window reads its events while it stays, and its request waits for the next one without holding a
  thread (measured: 120 turns read at once, no thread more; before, each held one of the server's 40 until
  she said something next, also after the window had left); once it leaves they are dropped,
  and the turn ends as it would have, is kept, its calls each on the ledger once, publishes `turn_done`
  as before, and a need's page reads itself again then. Stop still stops it: `POST /turns/{id}/stop`
  closes the turn where it stands and tells a CLI engine's call at once, leaving the question standing as
  a Stop always did; the Spread's Stop and a new question in the same Lumen window (a pick, Try again)
  send it, and leaving a page does not. A turn walked away from still costs its calls. The owner may
  choose Stop instead.

- **ADR NEXT-g: reading public pages** (23 December 2026; the Director's, reversible). The owner asked for
  a supplier's own pictures and real listing prices nearby. Her browser's trust (ADR 0014) is for
  signed-in sites, each page under the person's eye; a public page needs neither. So the daemon reads
  public pages itself, read-only as above: robots.txt honoured, public hosts only, capped per turn,
  each read listed, the text fenced as data. Pages are found with Claude Code's own WebSearch in a call
  that can do nothing else, so a search costs a call of the plan, and only Claude Code and Codex can search; a site
  that draws its words with script, or bars robots, gives nothing. `read_sites` off undoes it.
- **ADR NEXT-m: questions first for a project-like need; keeping asked in the panel** (23 December 2026).
  The owner's wedding: "Starting from center Q&A interface to ask user about scope defining questions",
  "draw full picture about the wedding rather than assume". The outline already plans the page, so it
  also says whether the need starts with questions (`mode`), on its first turn only; her words are told
  the same rule at the same time rather than waiting for the outline, which cost 5.7 s of first words
  when measured (above). The two may disagree: an outline that asks first with words that answered
  leaves no part built beside an answer; words that ask beside an outline that answers build the page
  beside the questions. Both read as a page, and the next answer settles it. Reversible: the setting
  `questions_first`. Keeping is asked in the panel as its closing question rather than on a card ("We
  should not ask inside UI to keep as project or open-ended. The natural followup question in decision
  panel should decide"): the offer is still made and sent, so a window or a test that reads it is
  unchanged, and the head's Keep stays for a person who would keep it before it is asked. What something
  is worth is answered first, as the owner's flat sale asks ("Athena should require basic parameters"),
  and its keeping plans the sale.

- **ADR NEXT-n: answers sent together, and the page places what the model weighs** (24 December 2026;
  the builder's, by the UI night's lens, reversible). The owner on the wedding's first answer: "Athena's
  decision panel is overcrowded, cannot batch questions", and on the flat: "Dashboard focuses on empty
  timeline whereas the tables around have no space". Played at 1366 x 768, five questions stood in one
  scroll over the page, and each pick sent a turn of its own; the flat's strip of five dots took two
  thirds of the page and its table showed two rows of nine. So the panel shows one question at a time
  and sends the picks as one turn (the daemon already took several `answers`), and it docks beside a
  drawn page instead of covering it. The model says only what each part is and how much it matters
  (`weight`, kept by `threads.slots_of`, a second primary dropped); the size and place are worked out in
  the window from that and what the part holds (`pagePlan`), as the registry's composition-region
  technique holds: the model chooses, the layout places. Undone by sending on pick (`Decision` with one
  step) and by `pagePlan` giving every part an equal band; the weight is optional on the wire, so an old
  outline draws as before. Rules learnt on the way are in `docs/concepts/next-gen-ui/COMPOSING.md`.

## Open

- Only text can fill a gap: there is no upload of a PDF or a photo.
- Coming back to a need while a turn it left still runs shows the page as it was, until the turn ends and
  the page reads it; a question asked there meanwhile runs beside it, and "Forget now" is refused until
  it ends.
- A card a need files (an app to add, a page step) stands among the waiting cards like any other.
- A project kept from a need gets no default routines; its person adds what should run.
- A need kept as open-ended has no way to its roadmap yet.
- The golden paths' own words (tile names, choices) are in English only, so an Arabic window shows them in
  English inside the Arabic page.
