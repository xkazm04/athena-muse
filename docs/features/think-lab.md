# Think lab - something large, designed from an empty page

Built 2026-12-26: the design and its rounds, the questions and drafts Athena prepares by herself, the
person's own words, looking things up on the web, and pictures. Decisions: [ADR 0101](../adr/0101-a-large-design-moves-only-by-checked-lists-of-changes.md). Contract:
`src/athena/contracts/lab.py`.

## What it does

The person begins with one sentence. Athena asks one question at a time, and every option already carries
the changes it makes, so a pick changes the canvas at once and no model is waited for. A design is **areas**
that hold **points**; a point may rest on another (a link), and two that do not fit are a **clash**. Her
drafts are faint until the person keeps them, and her **ideas** stay apart until the person takes one. The
person can also say anything in their own words, about the whole or about what they point at: something to
change, ideas to choose from, or what they want to be asked about next. The design never closes.

| Route | Does |
|---|---|
| `GET /labs` | every lab, the one that moved last first |
| `POST /labs` `{sentence}` | a project of its own with an empty design; nothing is asked yet |
| `GET /labs/{id}` | the design as it stands, the questions ready, what she is on, what can be taken back |
| `POST .../answer` `{ask_id, option_id}` or `{ask_id, skip: true}` | an option's changes at once; or the question put away |
| `POST .../say` `{text, about?, ask_id?}` | the person's own words, read as changes by one model call while they wait |
| `POST .../keep` `{ids, keep}` | keeps drafts or leaves them out; an area's id means all of its drafts |
| `POST .../ideas/{idea_id}` `{take}` | takes an idea into the design, or refuses it |
| `POST .../way` `{way}` | `do` or `ask`: how she changes this design from now on; no round, and nothing starts |
| `POST .../offer` `{take, leave}` | takes and leaves parts of what she would change, in one round |
| `POST .../undo` | takes back `last` and everything after it |
| `POST .../think`, `.../stop` | prepares what the lab needs now, nothing when it needs nothing, and tries again what went wrong; ends what runs. Both answer the lab at once |
| `GET .../rounds` | every round, newest first |
| `GET .../places` | where things stand on the canvas: `spots`, what the person put somewhere, and `settled`, the rest, for one `look` |
| `PUT .../places` `{set, clear, settled?, look?}` | puts some there and forgets others; `settled` takes the place of all that was settled; answers all of them |

`{id}` is the project's id. `answer`, `say`, `keep`, `ideas`, `offer` and `undo` answer `{lab, round}`; the event
`lab_changed` with `space_id` and `lab_rev` follows each commit, and comes with the same `lab_rev` when what
she is on (`doing`), a `trouble` or `held` changed or a picture came, so a window reads the lab again unless
what it drew is newer. A
question, option, draft, idea, part of an offer or anything pointed at that is gone is 404 `unknown_ref`; nothing to take back
is 400; a second `say` while one is read is 409 `space_busy`; a closed project answers 409 `space_closed` to
every change, and still reads.

## How it works

- **A lab is a project** (`session.start`). It is named by the first words of the sentence (at most 40
  characters, whole words), its brief is the sentence, and it is listed with `lab: true`. It counts to the
  projects open at once, and closing, export and erasing are the project's. What it keeps is stated on
  closing: the design, and its steps.
- **One write** (`session._changing`): inside one transaction the lab is read again, its design changes
  through `lab/changes.py`, the round is appended, `rev` moves one on; the windows are told after the commit.
  Of two answers to one question at the same moment, one makes a round and the other finds no question.
- **What is stored.** `labs`: a row for each lab, with the sentence, the design, the questions ready and
  those put away. `lab_rounds`: a row for each round, with what the wire carries, the changes as asked, what
  each row held before, the reasons for what was left out, the whole question it answered and the questions
  that left because of it. A round is written once; the one later write marks it taken back.
- **The questions ready** always fit the design as it stands. After a round, a question behind it leaves
  when a point it would change was changed or taken out, when an area it would rename has been, when its
  clash is over, or when fewer than two of its options would still do something. An option that would do
  nothing any more goes alone, and with it her advice when it named that one. The points a question or an idea would
  change (`touches`) are counted at every read.
- **A clash** that opens with two or more ways out that stand puts its question first, in its own words when
  it has some, else in its reason (`why` is then empty). Answering it settles the clash. Without ways it is
  shown on the canvas and she is asked for its question, before any other.
- **Ideas** are numbered `i_1`, `i_2` and a number is never given twice. The round that brings them, hers or that of
  the person's words, tells each in `changed` as `new`, by its number. Taking one applies its changes as they
  still fit, never over newer words. That round has the idea's name in `idea`, and `taken` says whether it was
  taken or refused. One taken or refused in the person's own words is part of that round of words: `changed` tells
  it as `kept` or `out`, and taking the round back gives the idea back too (`lab/lists.py`).
- **Taking back** goes to the person's newest round that stands (an answer, a question put away, words, an
  idea, a keep, an answer to an offer) and every round after it, Athena's drafts included. The design is then exactly what it was,
  but for `rev`. The question it answered is the first again, those that left with it are back, and those
  written for the later design are gone. In an undo's round `changed` says what moved on the canvas: `new` is
  back, `out` is gone, `clash` is open again; a point or an idea the round had added is `out` and in no list any
  more.
- **Two ways** ([ADR NEXT-W](../adr/NEXT-W-ask-first-or-directly.md)). `Lab.way` is left out for `do`: what she makes
  of the person's words, and what she adds herself, is made at once. With `ask` the design stays as it is to the
  letter and that waits as `Lab.offer`. What the person changes by hand, an option they pick, a draft they keep and an
  idea they take where it stands are the same in both. Only the route changes the way; words that arrive while it is
  switched are asked about.
- **An offer** (`lab/offers.py`) has a `why` (`words`, or `own` for her drafts and what a page brought) and `parts`. A
  part is a new point with its own ties, all that changes in one point or area, one tie, one clash, or an idea the
  person took in words. `needs` names the parts it is taken with and left with. `changed` is what taking it does,
  worked out by the same code on a copy. After each round the parts are weighed again: one that would do nothing, or
  would change something newer than itself, leaves, and the round names it in `overtook`.
- **Answering it** is a round of source `offer` with `took` and `left`, also when nothing was taken. One step back
  brings the parts again. What was left is kept as one line each, at most 200 characters, the newest 40, and told in
  every later call; a draft of hers that would do the same again is dropped. New words that change something take the
  place of an offer that waits: its parts count as neither taken nor left, and that call is told of them. A question
  the person answered in words waits with the offer: it is over when something is taken, and comes back when nothing
  is. While an offer waits in `ask` she drafts nothing more.
- **A question put away** is a round with `ask` and no `answer`. It is not asked again in the same words.
- **Where things stand** (`lab/places.py`) is kept with the design and is no part of it: moving a card makes no round
  and no revision, and the daemon's Undo leaves it. What the person moved is kept (an area, a point, an idea, or
  `heart`, the design's own card) as its top left corner in px at 100 %, an area as the place of its name; and beside it
  how the window had arranged the rest when it came to rest (`settled`, with the room each took and the look it was
  arranged for), so that a design opens as it was left. She is never told of either. A number that is not finite or lies beyond 200,000 either
  way is refused. What no longer stands is left out when it is read, and is there again at its place when an undo
  brings it back; once the last one that stands is cleared ("Tidy up") those are forgotten too. A closed project
  takes none.
- **Tools** (`lab/tools.py`). `tools.pictures` and `tools.search` are on, or say why not in words that name the
  setting to change: off in Settings, nothing connected, an engine that cannot, a program that is not
  installed, local-only, the design's pictures used up, the plan that draws nearly used up, or the reason the
  last one failed. A tool that fails three times in a row, or once for a reason that stands (not signed in), is
  not asked again until `think`. A search that cannot be made is never shown as one that found nothing.

## The canvas

A design opens on a canvas without borders (`lab/views/CanvasView.tsx` over `lab/map` and `canvas`); "List" under it shows
the cards one after another. The ground fills the whole stage and goes on under her question and under the line below:
both only say how much of it is free (`insets`), so opening and closing the panel moves nothing. How it looks is a
part of its own (`lab/map/looks`): three are built, `LOOK` in `looks/index.ts` names the one that is worn, and in the
try-out all three can be put on at once with the design, its places and the zoom kept.

**Places.** Everything stands where it stood last. What a person puts somewhere is a `spot`; the rest is `settled`, written
by the window when the canvas rests, for one look. Neither is a round and neither is told to her. What is new gets the
nearest free place beside what it belongs to (`map/stand.ts`); only when there is none does the same area make way, and
never something a person put there. The whole is arranged when a design is seen for the first time and by "Tidy up".

**One Undo** (`lab/ground.ts`): a move, a tidying and a change of the design are steps of one row, in the order they
happened. Ctrl+Z takes the newest, Ctrl+Shift+Z puts it back. The daemon can put back one change of the design, the last
that was taken; moves have no such end. The row lives as long as the window shows the design.

| By hand | |
|---|---|
| Drag a card | it goes with what hangs under it; with Alt alone; guides draw it into line, with Ctrl they do not |
| Drag an area's name, or the rim of the middle | the whole area, or the middle |
| Let go over another area or its name | it belongs there; said before one lets go |
| Alt, and let go on another decision | it rests on that one, a line is shown first |
| Press a card, an area's name | what it is tied to is lit and named, and a bar stands at it: Read, Keep, Leave out, Ask Athena about it, and the rest |
| Shift and a press, or a frame drawn with Shift | several, with a bar of their own; also the way to another area by the keyboard |
| Double click on the ground, on a card | a new thought in the nearest area; its words |
| Arrows, Enter, F2, Ctrl+F, Ctrl+A, Escape | go to the next card, pick it and then read it, reword, find, pick the whole area, let go |

Whatever is done stands there at once and is put back, with the words that were typed, when the daemon refuses it. The page
of a card opens beside it (`PAGE` in `LabStage.tsx`), on the side where the card is not: one column, the decision first and
what it rests on beneath it, and two only where both have a line of 48 letters (`readingIn`, `Page.tsx`).

**Names.** A card too small to be read is a sheet of its colour; names in letters of the screen's own size are laid over the
cards (`map/names.ts`). In a look that is `calm` (Branches) an area says at most one, inside its own row and over nothing of
another area: what asks to be looked at (look again, a clash, her question), else its heaviest decision. With more than eight
areas in the window (`FEW`) only what asks has one; nearer, fewer areas are in it. The card under the pointer or the keyboard
says its name at once, with those of the nearest three it is tied to (`NEAREST`) and the number of the rest. The other looks
name the heaviest of each area and all that is lit, and the number of those without room. More than three cards to look at in
one area are one number at its name. The canvas has no key: a draft and an idea are dashed, and say so where cards are read.

**Read from right to left** the ground is seen as in a mirror: `canvas/camera.ts` turns it at the border between world and
screen, so places are the same in every language. What is drawn in the world through `slots` and holds words has to stand in
`.lm-lm-upright`. With letters at 130 % names over the design grow and a card is read from a nearer distance on.
**With fingers** one moves the ground, two zoom, and one that rests on a card (0.45 s) picks it and can then carry it.

Not there: tying two decisions with the keyboard, and more than one change of the design put back after an Undo.

### What she says on the canvas

What Athena says stands on the ground it is about (`lab/views/canvas/says.ts`, drawn through the canvas's three slots). All
of it takes free ground of its own (`free.ts`): the design's own cards never move for it, and nothing of hers lies over a
card, a name or another part. The names the canvas lays over a design from far away are reckoned with too (`far.ts`).

- **Her question** is a card with its words from 40 % on, and from further away one sign with its word. "Show me where" in
  the panel flies to it with what it touches; Escape and "Back" return to the view one had, unless a hand moved the ground.
- **An answer pointed at** shows what it would do: what comes as a dashed card, other words on the card itself, what goes
  crossed out, what to look at again with its tab, a new clash as a red tie with its reason. What is too far away to be read
  says its name beside it where there is room; without room it is only counted in the sentence. What lies outside the window
  is said at its edge, where that covers nothing or the least there is (`outside.ts`). One sentence counts all of it.
  Once the answer is given, what was a ghost becomes real exactly there: its place is written into the settled places of the look.
- **Asked first**, every part stands on the ground at once with its own Take and Leave, and is the same thing as its line in
  the list. A part without room at its ghost, or without a place on the ground (the order, how it looks), is said and
  answered in the list. A button takes no press for 0.7 s after it came under a pointer that lay still.
- **What she did by herself** is lit until it was seen for two seconds, and gone to only when none of it is in sight, nobody
  touched anything for four seconds and nobody writes. There is a way back.
- **Looking again, clashes and drafts** are gone through one after the other on the ground, from the line under the design
  (`walk.ts`, `Stops.tsx`). The view goes to each; the card beside it names every reason with the words before and now, and
  has "It still holds", "Change it" and "Next". What the person's last step caused comes first. Undo brings one back and the
  walk returns to it; Escape ends it where one is, and never throws typed words away.
- **From nothing** the person's own sentence stands in the middle of the ground; with the first answer the design grows out
  of it in 1.2 s (`grow.tsx`), and stands at once where motion is reduced.
- **Heard**: a screen reader is told what her question touches, what an answer would do as it is pointed at, and by name what
  she did by herself, once.

At rest only her question's sign speaks from far away, and what she asks to be answered part by part; what she did is light. In
a `calm` look her sentence is never written over the branches: without free ground it stands at the bottom, or the list has it.

`node scripts/lab_says_walk.mjs` walks all of it with a real mouse and keys over a throwaway daemon and the scripted engine.
`node scripts/lab_says_look.mjs OUT` counts on the four invented designs what lies over what, what moved and which letters
are too small; with `--offer 0` for what she would change. Both fail when something is wrong.

## Where to, in words

The person types or says where to look, and the map goes there at once, without a model
([ADR 0176](../adr/0176-the-map-is-moved-in-words-by-lists-of-words-and-at-once.md)): "show me the money", "further out", "the
whole map", "back", "next question", "the rest of care" (all that hangs on it), "main decisions", "everything", "open the hand basin", "read it", "close it", "what waits for me", "undo", and
the same in Arabic. One line under the map says where it went, also to a screen reader. When two names fit equally both are
shown, she asks which, and a name or "the second one" answers. A sentence that holds a thought too goes to her whole; where a
name was understood, "Say it to Athena" sends her the words after all. Without a map on the screen the line says so.

Heard, a wish is done at once, "undo" too. Other heard words stand in the question box, and while her voice is on they go to her
by themselves after two seconds (`voice/goes.tsx`); Escape, any typing or a press on the box keeps them there.

Code: `lab/mind/wish.ts` (what a sentence means), `obey.ts` (doing it, over `Lead` in `lead.ts`, which the map sets while it
stands), `Wished.tsx` (the line). Invented sentences, not heard from people, are in `lab/mind/testing/wishes.ts` with how many were
right when each list was first run. No name, text or question of the four invented designs is taken for a wish.

## Where she leads

Her answer to the person's words may carry `steps` (`LabRound.steps`, at most `LAB_STEPS_MAX`), one for each sentence: ids and
`near`, `area` or `whole`. While her voice is on, the answer is read out and the map goes where each sentence is about as it begins
([ADR 0176](../adr/0176-the-map-is-moved-in-words-by-lists-of-words-and-at-once.md)). Without sound it goes to the first and,
when one can have read that far, to the last; with reduced motion only to the first. The line under the map names the place, also
to a screen reader, and holds Stop and Read again. A hand on the map or a wish ends her leading for that answer. While the panel is
small her answer stands in writing above that line until the next step or its Close.

Code: `lab/reading.py` (a step for each sentence), `lab/session.py` (`_shown`: only what stands in the design after the round),
`lab/mind/leading.ts` (when which step is taken), `Led.tsx` (the line and her words), `voice/readout.ts` (`readSentences`). The scripted
engine leads for "tell me about" and "walk me through". `scripts/lab_steps.py` asks 24 questions and prints each sentence with what
the map would show, for a person to judge.

## The two ways in the window

Two buttons in the question box (`lab/Way.tsx`): "Change it directly" and "Ask me first", there also while she thinks.
What each means is said under the box the first time it is pressed (kept on this computer, `athena.way.told`). What she
would change stands above her question (`lab/Offer.tsx`): her sentence, and a line for each part with a sign, its
name, and for changed words the old beside the new. An answered line stays as done until the next step of another
kind, and the keyboard goes to the next line, never onto its button. Over six lines the list scrolls inside.
A part pointed at is lit on the canvas, where it stands with its own Take and Leave. While parts wait the panel does not make itself small
for the names on the cards.

## What she prepares

Five kinds of model call, on the project's own engine and ledgered as `design` with the tags `lab-asks`,
`lab-drafts`, `lab-words`, `lab-lookup` and `lab-scenes`; beside them a search (`search`) and a picture
(`picture`). At most one of each runs for a lab, none holds the project busy, and a pick never waits for one
(`lab/think.py`; what runs is in `lab/desk.py`, in memory).

- **Questions** are written while fewer than `lab_asks_ready` wait behind the one the person reads, or an open
  clash has none. One alone while none is ready, else at most two in a call. She works from the person's own
  words section by section, large before small, and each option is to hold against what is there: it rewords
  or takes out what it makes untrue, and opens a clash when only the person can say which gives way. When the
  cards stand in order and what the thing looks like are questions too, asked when she judges the moment has
  come; no number decides it. The first call may also name the project, once, while the person has not. The
  same call says which of the questions behind the first a later step of the person's has settled, and they
  leave: one written ahead could not know the newest answer. The first and one about a clash never leave so.
- **Drafts** follow the person's step: for the areas it touched and the ones she never drafted for, together in
  one call. Then she rests. No draft is a right answer. She may change or withdraw her own drafts when an
  answer overtook them, never what is kept, and a draft rests only on what is kept.
- **An idea of hers** is due by rule, and only then does the drafts call hear of ideas: with three kept areas or
  more, fewer than three of her ideas open, and four steps of the person's since the last one was offered or asked
  for, eight after they refused two in a row, by a click or in words. A step taken back is none. It is to surprise, from where two areas
  meet or from what every project of its kind does the same way. When she has none it is asked for with the
  drafts after the next step. No call is made for it alone.
- **Their own words** (`say`) apply as changes with her reply in the round, at most 320 characters. When they
  answered a question it leaves, and its clash is settled; when they only asked for something it stays. When their
  words changed the design, the waiting questions they settled leave too, and any that came while the words were
  read, since it had not heard them. The words can be at most 2,000 characters. What they want to choose from
  comes as something to pick, never as text in the reply:
  - *Ideas* ("give me ideas", "what could be different"): one to four, open on the canvas like hers. They stand on
    the design as the same words left it, and a step back takes them with those words.
  - *A question* ("let us decide how it looks", "show me options for the ending"): the words' answer names what they
    want to decide, and the next call writes that question, alone and whatever the plan has left. It has
    `asked_for`, and stands behind an open clash and before all that wait, also when it was put away before; one
    that waits about the same leaves for it. It is asked for once. When none comes that is a `trouble`, `think`
    asks again and the person's next step forgets it. It is dropped when later words settle it, with a stop, and
    with the words it came from when they are taken back.
- **An idea that waits, in their words** ("take the one with the chart", "no, not the slang"). That call is told each
  with its key and its changes, and answers with the keys of those they took (`took`) and refused (`refused`). The
  changes of one they took are made by the daemon, as with a click and never over what is newer than the idea; what
  else they said comes after them in the same round and wins, so "take it, but only at night" is the idea and that
  difference. A key that does not wait is asked for once more. Neither answers a question by itself. One that is
  clicked while the words are read stays as it was clicked.
- **Reading** (`lab/reading.py`). Every list of changes is tried on the design the call was given. A change that
  does not fit is left out; an option with nothing left, or one that does the same as another, goes; a
  question needs two that stand. An answer that cannot be used is asked for once more with what was wrong; of
  the person's words also one that fits only in part, since her reply speaks of all of it. Nothing here draws
  marks, so stars, underscores and backticks around words, a heading's `#` and the numbers of a list are taken off
  every text (`lab/plain.py`); an address and a word like `snake_case` stay. A reply that is too long ends with its
  last whole sentence that fits. The raw answer that could not be used is kept beside the project's files
  (`spaces/<id>/lab/`, the newest three) and erased with it.
- **Landing late.** The person goes on meanwhile. Each part is checked again against the design as it stands;
  what was written before an undo is dropped whole, and an undo or the person's own words end what is under
  way and begin it again. A project closed or erased meanwhile takes nothing.
- **When it does not work** the lab says so in `trouble` with a plain sentence, the design is untouched, and
  the person's next step or `think` tries again. `stop` ends what runs and is no trouble; nothing starts until
  the person does something. On the ledger a call that was stopped says "You stopped her.", and one that their next
  step overtook "Your next step made this unnecessary."; both have `ok: false`, since no answer came.
- **When the plan or the month's budget is nearly used up** nothing is prepared ahead and `held` says why. It
  is no failure: it goes when a check finds room again, and what the person says, asks to be looked up or asks to
  decide is still done.
- **A tool that is missing** may be asked about once in a design's life, when what is being decided turns on it:
  a question of kind `tool` with one option that `opens` the setting and one that goes on without. It is never
  the first question, not asked about a tool the person switched off, and leaves when the tool is there.
- **What a call is told** (`lab/prompts.py`): the sentence, the whole design with the areas touched last in
  full, the last ten steps and what the person said before them, the questions waiting and put away, and what
  was taken out or refused; the call that reads their words also her open ideas, whole. The design is fenced as data and
  held under 24,000 characters: over that, the areas farthest from the last steps keep their points' names only,
  and the text says which. The large design of the tests (91 points) is about 19,000, so nothing of it is left out.

## Looking things up

Her drafts may name up to `lab_lookups_max` things this design rests on and a public page would know; the
person may ask for one in their own words, and that one goes first, whatever the plan has left. One at a time
(`lab/lookup.py`): a search, at most three of the first eight pages that can be read, and one call that says
what they mean for this design. What comes of it is a round of source `page`.

- **What leaves this computer is the query.** The model writes it from the general subject and is told why;
  `LabDoing.about` shows it. The daemon then takes out the project's name and whatever reads as an email, a phone
  number or an address, and drops one of hers that holds five words in a row as the person wrote them, that was
  asked before, or that has fewer than two words left. No rule can tell a person's name in it: the prompt says so,
  nothing checks it.
- **What comes in is data.** The pages stand in fences, and the call that reads them has no tool and can name
  no search. It can only add draft points, tie them to others and open a clash with them; it can touch nothing
  that is there. A point names its pages by number, and the daemon fills in the address and title of the page it
  fetched: a point with no such page is left out, and what a page says of its own address counts for nothing.
- **Until the person keeps a point a page brought**, the calls that may name a search or an idea are told its name
  and not its text, unless the person points at it. So no page writes the next query.
- The person who asked is answered in the round's `reply`, also when the pages say nothing; one that failed is a
  `trouble`. One of hers that failed is in the log alone.

Who searches is `search_with`: the project's own engine (which has to be Claude Code or Codex), or one of those two
for every project. Who thinks does not change. Every search of Athena's follows it (`web.search`, `web.find`).

## Pictures

One for each kept area, drawn one at a time and only while she is on nothing else for this lab
(`lab/drawing.py`). With pictures on, the prompts ask for a scene (`draw`) with each new area. One opened without a
scene, as when a drawer is connected in the middle of a design, gets it from the next drafts; and when nothing else
is to be drawn, one small call (`lab-scenes`) says them for the kept areas that have none, at most eight at a time,
from each one's name, what it is about and its kept points. That call is she preparing: the plan and the budget
hold it back, a stop ends it, it costs nothing while pictures are off or used up, and an area it brings none for is
asked about three times in all. The first scene said stands. It is drawn in the design's `look`, and before there is
one in a plain painted style (`pictured.PLAIN_LOOK`). When the look changes, all are drawn again, the newest area
first, and the old one stands until the new one is there.

- **Beside the design, not in it.** A picture makes no round and an undo loses none: an area that comes back, or a
  look taken back, has its picture again. They are erased with the project; the export names them.
- **A question about the look** has one drawn for each option while it waits, and can be answered before they are
  there. What is taken is the look's words, not the picture.
- **One that fails** is no trouble: it is tried twice more at later occasions.
- **Who draws** is `pictures_generator`. `codex` draws on the ChatGPT plan, one picture in a call with every other
  tool off. It leaves its file in its own folder, found by the thread the run reported; Athena takes the bytes and
  removes that file, and nothing she cannot prove is hers. A need's options are not drawn with it, since there a
  person waits.

## Settings

| Setting | Default | Range | |
|---|---|---|---|
| `lab_ahead` | on | | she drafts ahead |
| `lab_drafts_max` | 0, no limit | 0 to 200 | no more drafts while this many wait |
| `lab_asks_ready` | 2 | 1 to 4 | questions ready behind the one that is read |
| `lab_lookups_max` | 2 | 0 to 6 | things her drafts may look up at a time; 0 also refuses the person's |
| `lab_pictures` | on | | pictures for a design |
| `lab_pictures_max` | 40 | 0 to 200 | pictures one design may have, those drawn again and those of a question too |
| `search_with` | `engine` | `engine`, `claude_code`, `codex` | who searches the web, everywhere |
| `pictures_generator` | none | `codex` | who draws, everywhere |
| `pictures_generated_bytes_max` | 6 MB | 1 to 20 | the largest generated picture kept; one from a page 2 MB |

They are read and changed with the plans' settings (`GET` and `PUT /usage/settings`, [usage](usage.md)).

## Code

`src/athena/lab/`: `changes.py` (the one door), `lists.py` (lists of changes made ready for it, and an idea taken
with what else was said), `view.py` (the wire), `session.py` (every write, the questions
ready), `store.py` (the two tables), `places.py` (where things stand), `offers.py` (what she would change, in parts), `routes.py`, `think.py` (what she prepares and when), `desk.py` (what runs
now, and which tool failed), `calls.py` (one model call: held, asked again, noted, failed), `lookup.py`,
`drawing.py`, `pictured.py` (which picture stands for what), `tools.py` (what is there and why not), `prompts.py`
(what a call is told), `reading.py` (what came back), `plain.py` (its marks taken off, and a text cut at a
sentence), `scripted.py` (the scripted engine's answers). Athena's side
comes in through `session.ready` (questions), `session.add` (drafts, finds, ideas) and `session.words`. The searching
and drawing themselves are `src/athena/web/`, `src/athena/pictures/` and `src/athena/engine/codex.py`.

Pointing draws again only the cards the light comes to or leaves (`lab/Canvas.tsx`): the words that say why a point is
marked are read once for each round.

## Simulated

`scripts/showcase_fixture.py` seeds Lighthouse keepers (simulated), an invented game on the scripted engine:
32 points in six areas under one sentence, two of them drafts, reached by seven answers, with two questions
waiting. `node scripts/look.mjs '#p/{lighthouse}'` opens a place of it. On the scripted engine every
question, draft and reply is made by rule and marked "(Simulated)". There "ideas" in the person's words brings one
idea, "decide" the question about what follows it (three looks with their scenes when that has "look" in it), and
"look up" at their beginning a search. "Take" and "refuse" (or "no", "not" where a part of the sentence begins) judge
the waiting idea they name, else the first, and what follows "but" is the difference. Things said with ";" between
them are each a change of its own, and "without" with a point's name takes that one out, so both ways can be tried.

## How it was verified

- The canvas: `apps/desktop/src/lumen/lab/map/*.test.*`, `lab/ground.test.ts`, `views/canvasView.test.tsx`,
  `canvas/*.test.*`. `node scripts/lab_walk.mjs` goes through it with a real mouse and keys on the scripted engine, twelve
  steps from opening to opening again, and holds that everything stands where it was (`--look`, `--size`, `--theme`,
  `--lang ar`, `--large`). `node scripts/canvas_look.mjs OUT` counts on four designs what lies over what, letters under 12 px
  and names that cannot be read, takes the picture, and measures the frames while the ground moves.
- `tests/test_lab_changes.py`: the door, and taking rounds back over random rounds.
- `tests/test_lab_session.py`: every rule above on its own; and random steps of every kind (questions,
  answers, questions put away, drafts, keeps, ideas, undos, the daemon made again), where each undo gives the
  design to the letter, the question first and everything that waited, and every question that waits fits
  (12 seeds in the suite; `LAB_SEEDS=300` run once, 2026-12-26).
- `tests/test_lab_routes.py`: over HTTP, a lab from its sentence through three answers (one opening a clash),
  a keep and an idea, taken back to nothing, in one run and with the daemon made again before every undo;
  two windows answering at the same moment; two labs apart; a closed project; the statement, the export and
  the erase.
- `tests/test_lab_showcase.py`: the showcase's lab is the design the window's tests draw.
- `tests/test_lab_way.py`: the two ways, each rule on its own, and 400 lists as a model may write them, some of it
  wrong: each part taken alone does what it said, and all of them together make the design she would have made at once.
  `apps/desktop/src/lumen/lab/offer.test.tsx`: the same in the window. A walk on the scripted engine (2026-12-28, by night and by day at
  1440x900 and 1280x720, and in Arabic) found the panel closing itself in the middle of an answer; it stays now.
- `tests/test_lab_think.py`: what she prepares, each rule on its own; and random steps of every kind, also in
  the middle of her calls, with answers of which many are wrong: after each step every question fits, nothing
  is left under way, a lab without a question says why, and nothing the person asked to decide is left waiting
  (12 seeds in the suite; `LAB_SEEDS=150` run on 2026-12-26, half of them with a search and a drawer that fail now and
  then). `tests/test_lab_reading.py`,
  `tests/test_lab_prompts.py`: what is read, and what is told.
- `tests/test_lab_lookup.py`: each rule of looking up over a mock web read by the real reader, among them a page that
  gives orders to a model that obeys them, and one that lies about its address. `tests/test_lab_drawing.py`: which
  picture is drawn when, what stands meanwhile, failures and limits, the scenes said for areas without one; and the
  question about a missing tool. `tests/test_lab_choices.py`: ideas asked for, ideas taken and refused in words (on 400 random
  designs the same as a click and then the words, and taken back in one step), an idea that is due, and the question
  the person asks for. `tests/test_lab_plain.py`: which marks go and what stays.
- `scripts/lab_walk.py` walks a lab on a real engine through the real routes and prints the whole walk to be
  read. 2026-12-26, one walk each, a person who reads every question for 12 seconds:

  | | Sonnet, 12 steps from empty | Codex (its default), 12 from empty | Sonnet, 6 from 91 points | Codex, 6 from 91 points |
  |---|---|---|---|---|
  | first question after | 14.9 s | 22.5 s | 25.7 s | 15.0 s |
  | next question ready | 9 of 10 | 9 of 10 | 4 of 5 | 4 of 5 |
  | their own words | 7.5 and 11.8 s | 5.8 and 7.3 s | 25.7 s | 8.1 s |
  | a call for questions, middle | 14.6 s | 13.4 s | 27 s | 18.4 s |
  | changes that did not fit | 1 of 140, as it landed | 1 of 92 | 0 of 84 | 0 of 43 |

  No walk stopped, no answer was asked for twice. The one question not ready was each time the second: the
  first is written alone, so that it comes soon. What their own words do to a question that comes while they
  are read was corrected after these walks, and is held by the tests only.
- One walk with everything on, 6 steps from empty (2026-12-26, n = 1): Codex thought and drew, Claude Code searched.
  First question after 23.6 s, 4 of 5 ready, 0 of 60 changes did not fit. Two look-ups: 9.0 and 9.7 s to search, 5 s to
  read, 7 to 9 s for the call; 5 of 9 pages could be read. What the call said of the pages was compared with
  their text and holds. Three pictures: 28.5 to 45.8 s each, 2.3 to 2.6 MB, 1536x1024 twice and 1672x941 once. No
  writing in them, clear at 270 px, and they look like one project; the plain style's "one warm light" became the
  same hanging lamp in each, and one drill had the colours of a known brand. "No brand" was added to what every picture
  is told after that and has not been tried. The two look-ups asked nearly the same thing, since a call was not told
  what was still waiting; it is now.
- A search through Codex with Claude Code as the engine that thinks (2026-12-26): 6.4 s, 8 pages, of which 6 were PDFs
  Athena cannot read. A search now leaves documents out before it counts.
- Ideas, a question asked for, and scenes (Sonnet on the lighthouse design of 91 points, 2026-12-26, one call each):
  "Give me a few wild ideas ..." brought four ideas in 22.8 s, each with changes that fit; "Let us decide how the game
  looks. Show me a few directions." was read in 3.9 s and its question, three looks with their scenes, came 11.8 s
  later; eight areas without a scene got one each in 7.6 s. The reply to the first had 339 characters and lost its
  second sentence to the limit of 320; the call is now asked for 260, and the two replies after that had 232 and 216.
- A walk of 8 steps from the same design with that (2026-12-26, n = 1): an idea was due in two of seven drafts calls, and
  each brought one, with changes in two areas. 0 of 151 changes did not fit, no answer was asked for twice.
- An idea taken in words (Sonnet on the same design with three ideas waiting, 2026-12-26, one call, 13.1 s): "Take the
  one with the chart, but only against the great beasts. And no, not the slang. Raising the lamp should cost glass
  only." took the one, refused the other and left the third waiting. Its two points came with the difference in their
  words, the lamp was changed, nothing was dropped, and the question that waited stayed.
- Two walks in the window (the built page in a headless browser over a daemon of its own, 2026-12-26; Sonnet asked, Codex
  drew), n = 1 each, invented designs. The first, a game: from one sentence to 11 areas and 104 points (54 of them
  drafts) in 19 answers and 7 times own words; 75 calls, none failed, two overtaken by the next step. First question after
  about 15 s; for 15 of 18 answers measured the next one stood within 0.7 s, for the others in 8 to 20 s; own words 4 to
  15 s; opened again in 0.4 s. It found that ideas and questions asked for came as text with nothing to pick, that a
  picture tool connected later drew nothing, and that a long reply pushed the answers out of the panel. The second, with
  that put right: the same game at 111 points, then a repair workshop on a boat from its sentence, five areas and 32
  points (19 of them drafts) after six answers, 28 calls and none failed. Codex, connected in the middle of it, drew all five areas in
  about three minutes. It found the panel keeping a scroll bar it did not need, at 1280 by 720 (`lab/gives.ts`).
- The seeded showcase served by its script in a process of its own and walked over HTTP (2026-12-26): read,
  answered, refused the second time, taken back, `lab_changed` heard on `/events`.
