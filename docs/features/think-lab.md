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
| `POST .../say` `{text, about?, ask_id?, option_id?, first?}` | the person's own words, read as changes and answered by one model call while they wait; with `option_id` that option is picked first; `first` offers the changes this time, whatever the way is |
| `POST .../keep` `{ids, keep}` | keeps drafts or leaves them out; an area's id means all of its drafts |
| `POST .../ideas/{idea_id}` `{take}` | takes an idea into the design, or refuses it |
| `POST .../way` `{way}` | `do` or `ask`: how she changes this design from now on; no round, and nothing starts |
| `POST .../offer` `{take, leave}` | takes and leaves parts of what she would change, in one round |
| `POST .../undo` | takes back `last` and everything after it |
| `POST .../sheet` | she writes the design on one page, for whoever has to act on it; it comes with the lab as `sheet` |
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
  shown on the canvas and she is asked for its question, before any other. When she goes over what a step left
  behind she reads both points of every open clash as they are now, and says of each that it holds or what settled it
  (`clash_over`); the round names that in `ended`.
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
- **Two ways** ([ADR 0186](../adr/0186-ask-first-or-directly.md)). `Lab.way` is left out for `do`: what she makes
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

## The map

A design opens as a mind map (`lab/views/CanvasView.tsx` over `lab/mind` and `canvas`, ADR 0175); "From above" under it
shows all of it at once. The middle is the design, its areas stand on two sides, and on each branch hangs what rests on it. A
decision hangs on the one of its own area that most others rest on (of two alike on the older one); what else it rests on is
drawn as a dashed line while it is read. The map reaches from side to side of the window, on one ground with the bar and the dock.

**What is unfolded** (`mind/folds.ts`). "What carries it" shows of each area the two most rests on, "Main decisions" all that
hang right on it, "Everything" the rest. "5 more" at a branch says how many are folded away, and unfolds it; the others make
room in 460 ms while the pressed one stays where it is. It opens at 80 % or nearer. "Whole map" is the view from afar: the
areas' names and the title keep their size on the screen as far as they find room, the decisions leave. Nothing lies on anything there
(`mind/far.ts`): a name grows the other way or less, never under 12 px, and where even that has no room the area with the fewest
decisions gives way. The small map shows where one is, and is gone when all is in sight,
and while words lie under it. From more than 40 places on it is the round tree below, and leads there.

**From above** (`lab/above`, the second view under the map). All of a design at once, as a round tree: the middle, its areas around
it, every place further out the deeper it lies, and the ends sharing the circle in the order of the design (`round.ts`, pure). What
is decided is strong, a draft fainter, what only the person can decide a large amber dot, what nobody wrote an empty one, and a
ring stands where one is on the map. The wheel, `+` and a drag go nearer, and names come up as they find room; pointing at a place
lights the way to it and what is tied to it. Beside each area an amber number says how many of its places wait for the
person. A press goes there on the map, which waits under it as it was left. "What next" and the
other lists light the tree instead of walking the map: an open decision with all that waits for it, one after another
(`shown.ts`). Athena and a wish lead this view in the map's place while it is open (`mind/lead.ts`). It is no view a lab opens with.

**Something new in a large design** (`prompts.REACH`, `reading.reach`, `offers.reached`). From 40 points on, words that bring in
something decisions in several areas have to answer for (`wide`, which her call says) are offered, however she changes the design
else, and she goes through all of it once more (`reach` in `lab/think.py`). What she finds is part of the same offer: a clash is a
clash, anything else touched a tie from that point to the new one, each a part of its own with `hits` that says how (`clash`,
`changes`, `again`, `helps`) and why; and up to 12 points it still needs. So it is taken whole or without some, taken back, and
gone on with like any offer. `says` is what it comes to, `ask` what only the person can answer; what they say while it waits is said
to it, and is gone through again. The view from above opens by itself when it comes, unless they are writing; her panel and the map
only name how many decisions it touches. Something new opens this view by itself once, after her way over the map has ended
(`above/opens.ts`). A clash one has read has a hole, the next one a white ring, what is left out is struck
through, and near a place only its way stays bright (`lab/above/labels.ts`, `plan.ts`, and `stage.ts`, which draws without React). When she cannot say it, the offer waits without it and is not tried again.

**What much rests on** (`carries` in `mind/tree.ts`, from `views/reach.ts`). What rests on a decision is counted near and far
together, in whatever area it hangs. The three of the whole design that carry most say so under their name ("carries 26"), never two
of one area and none that carries fewer than three; every card says it whole ("26 rest on it in the end, 12 of them directly").
The branches of one stand in that order, so what is folded away never carries more than what stands there.

**Places** (`lab/ground.ts`). An area keeps its side, a dragged branch its distance from what it hangs on, and folds stay as they
were left. "Tidy up" takes sides and distances back. It is kept beside the design (`places.py`), is no round, and is not told to her.

**One Undo**: a move, a tidying and a change of the design are steps of one row, in the order they happened. Ctrl+Z takes the
newest, Ctrl+Shift+Z puts it back. The daemon can put back one change of the design, the last that was taken; moves have no
such end. The row lives as long as the window shows the design.

| By hand | |
|---|---|
| Press a decision's name | it is read where it stands, with what it rests on and why, what rests on it, what it does not fit, and what one can do with it; in a low window its words scroll and the buttons stay |
| Press an area's name, or "5 more" | its branch unfolds, or folds |
| Drag a name | the branch goes there with all that hangs on it; let go on another area's name it belongs there |
| Let go on another decision | it goes back, and there it is asked whether it rests on that one; with Alt it is tied at once |
| "Rests on ..." on a card, or R | what it rests on is pressed on the map, or its name is typed; arrows choose, Enter ties |
| "Move to another area" on a card, or M | the area is pressed on the map, or in the list, or its name is typed |
| "Add to it", or Insert | a new thought on that branch; from the middle a new area. Enter keeps it and opens the next one beside it, Tab one under it, Shift+Tab one level out; Enter with nothing written ends it |
| "Write a thought", or W; double click on empty ground | a thought that belongs nowhere yet |
| "Find", or Ctrl+F | what fits stays lit; Enter unfolds the way to the next one and goes there, and reads it where it is the only one; "Stay here" ends the search on it, Escape gives the view back; whoever is taken elsewhere has ended it, so nothing they came for is dim |
| "Back", or Alt+Left (where one reads from right to left Alt+Right), or Escape with nothing open | to where one was before one was taken elsewhere: the same place at the same size with the same card |
| Arrows, Enter, Space, F2, Escape | along the branches as they lie on the screen, read, unfold, other words, close; Shift with an arrow moves |

**A thought is one text.** The daemon keeps a name of at most 44 letters and a text; a longer thought is kept whole as the text, with
its first words and "…" as the name (`headline` in `lab/changes.py`, `said` in `views/hand.ts`), and stands whole on the map up to 90
letters. "Change its words" opens its name and what else it says in a field each, so a new name takes nothing else away. An area
is written the same way (F2): its name has at most 30 letters, and a sentence below it, or what was too long for the name, is what
the area is about. What the person writes may be 2,000 letters long (`LAB_OWN_TEXT_MAX`); more is said beside the field, and nothing
is cut. A name that is there already gets a number. The daemon holds to it too: new words for a name that its text only repeated or lengthened replace both.

**One way back** (`mind/trail.ts`). Every way elsewhere (a card, a name in one, Find, a counter, her question, a place of an answer,
"Whole map", her leading) leaves behind where one stood; the last twenty are kept. Going from place to place is one journey and one
step back. What the person folded or unfolded themselves since stays. Escape closes what is open and moves nothing. Once a hand has
moved the map, the keyboard is on nothing out of sight: the next key brings it to the name nearest to the middle and does no more.

**Not sorted yet** (`LAB_LOOSE`, `a_loose`). A thought that belongs nowhere yet is a point in an area the first of them brings and
the last of them takes along: only the person's hand puts anything in, she is told what it is, drafts and draws nothing for it, and
it counts neither as an area nor as tied to nothing. It stands last, says how many it holds, and gives them away by a drag or by
"Ask Athena for places": her answer is an offer in parts, also where she does things at once. Written on empty ground, a thought
stands where it was written (`isFree` in `mind/tree.ts`): its place is reckoned from the middle, and nothing else moves it.

**Writing on and on** (`write` in `mind/MindMap.tsx`). Whoever has written it all is taken to the last of it where it stands out
of sight, and under the map "5 not sorted" leads there again. The field is empty again at once and nobody waits for the daemon:
where the next one goes is worked out from the answer to the one before. The map moves as far as the field and the new name are
both seen.

**The keyboard stays with the thought**: after Keep, Escape, an answer on a card, Undo, a closed list or a move to another area it is on
that name, or on what it hung on where it is gone.

Whatever is done stands there at once and is put back, with the words that were typed, when the daemon refuses it. Words nobody
kept yet wait where they were written (`views/half.ts`): Escape closes the field, and they stand there again when it is opened
again, until they are kept or the window is closed. Thoughts kept faster than the daemon answers wait in a row (`store.ts hand`),
and the reason of a refusal stands in the field's own note. `views/typed.test.tsx` writes into every one of these places. For a screen reader the map is a tree with levels, and says what is open.

**Colours.** Each area has one of ten hues for good (`HUES` in `lab/changes.py`). A new one takes the first that no living area
has, then the one worn least. Amber means that something waits for the person, and nothing else does.

**Read from right to left** the map is seen as in a mirror: `canvas/camera.ts` turns it at the border between world and screen,
so sides and distances are the same in every language, and words are turned back.

### What she says on the map

- **Her question** is a branch of the area it touches first, or of the middle; pressed, its answers hang under it. Her panel is
  folded and opens at "A question for you"; what she asks about then moves into the part that is free. While nothing is drawn
  yet the panel is open, since there is no branch to ask on.
- **An answer that is pointed at** is marked, and stays the one that is meant until another is. What would come hangs where it
  would, what would change, go or move says so at its name, and a folded branch it touches opens for that long. A line at the
  top says it with the names ("Opens the area Ready-made program, 3 decisions"), and each name leads there,
  also the two of a pair that would no longer fit and what is to be looked at again. The line stays while the pointer is on its way
  to it (2.5 s) or on it, and after one went to a name in it, until another answer is meant.
- **After an answer** the map goes to what it brought and stops there, lit; the line says what came, changed, went, clashes and is to
  be looked at again. It is never shown from further away than 73 %, where the smallest names have letters of 12 px. What does not
  fit there is gone through place by place (`mind/places.ts`), first where most of what is new landed: "Place 1 of 3", "Next place" or
  the key N, and a name in the line leads to its place too. Once the last was seen "Her next question", also N, goes on, and nothing else does. An answer of that question which came to lie under a
  resting hand is not pointed at until the hand moves.
- **What happened** is said over the map in whole words, one thing at a time, with its own Undo. The line under the map only counts
  what waits, short and never cut; a screen reader is told the whole sentence.
- **One card for a decision, however one came to it**: pressed on the map, out of a list, from a count or a name in a sentence. Where
  something under it changed the card says why with the old and new words, and has "It still holds" first; its page says
  and does the same. That nothing rests on a decision stands on its card, and at a name for as long as one points at it. The ideas
  are counted under the map with the rest and gone through in the same way.
- **"Take out"** says beforehand how many rest on it, right on it and in the end.
- **Before one answers: the new words.** While an answer is meant, what each decision says now stands beside what it would say, with
  what would be new and why something goes (`turnsOf` in `views/before.ts`), under the line over the map. It stays while the pointer is on
  it, and 2.5 s after it left the answer. With her panel open the question stands there alone; the map says where it belongs. What she
  offers in several areas is gone through place by place, as an answer is.
- **What came unasked is read first.** Another question takes no press of a hand that has lain still since it came (`wasRead`, 1.2 s),
  and an answer that came under the pointer leaves a gap there (`useAside`). A card that is left asks for no room while the map is on its
  way to the next one, so a count pressed right after another ends at what it counts; `scripts/lab_walk.mjs` goes every way to open one.
- **Nothing by accident.** The same list opened twice is one step, so one Escape closes it, and a count pressed while a list or a page
  lies open shows its own list. "Keep all 17" stands by the title, away from the map's own buttons; what came under a resting pointer
  takes no press for 700 ms, there and in each row. What it did is said as "You kept 17 drafts." with one Undo.
- **"Whole map"** is as large as all of it finds room between the words of the bars (`wholeOf` in `mind/clear.ts`), not between their
  rows. Elsewhere the line over the map, however high, counts as the map's edge: what is gone to stands under it, and one is brought
  aside, further away or a little nearer until as few names as can be run under it, the title and the areas last. A card that grew higher than the window is seen from a little further away, so its buttons stay in sight.
- **Others may be asked** by the small button after the answers: what the strongest models of other makers would choose stands on
  the answers and beside the question, and the question stays the person's ([consult.md](consult.md)).
- **Asked first**, each part has its own Take and Leave where it would stand. What has no place on the map is answered in the list.
- **What she did by herself** is lit until it was seen for two seconds, and gone to only when none of it is in sight, nobody touched
  the map for four seconds and nobody writes. There is a way back.
- **Looking again, clashes, drafts and what is tied to nothing** (it rests on nothing, and nothing rests on it) are gone through one after the other from the line under the map (`mind/walk.ts`). Each
  stop says why one is there, with the words before and now. What the person's last step caused comes first; Undo brings one back
  and the walk returns to it; "All of them" opens the list.
- **Ideas** are a quiet branch at the end of their area.
- **From nothing** the person's own sentence stands on the empty ground, and with the first answer the design grows out of the middle.

### Leading

`mind/lead.ts` is the way for whoever moves the map without a hand on it. `useLead` holds it while a map stands. `begin` says whose
leading it is, once for each answer or wish; `show` unfolds the way, goes there and lights the names. Several that do not fit
together are seen from afar, each by a mark and the first six by name (`mind/Lit.tsx`). What was unfolded for her is not kept until
the person reads, folds, moves, adds or changes something there. `held` is true once a hand or a key moved the map, or while words
stand unsaved. `back` returns to the view and the folds from before, and leaves what the person changed meanwhile.

## Where to, in words

The person types or says where to look, and the map goes there at once, without a model
([ADR 0176](../adr/0176-the-map-is-moved-in-words-by-lists-of-words-and-at-once.md)): "show me the money", "further out", "the
whole map", "back", "next question", "previous question" (what the last answer changed, else the view before), "the rest of care" (all that hangs on it), "main decisions", "everything", "open the hand basin", "read it", "close it", "what waits for me", "undo", and
the same in Arabic. One line under the map says where it went, also to a screen reader. When two names fit equally both are
shown, she asks which, and a name or "the second one" answers. A sentence that holds a thought too goes to her whole; where a
name was understood, "Say it to Athena" sends her the words after all. Without a map on the screen the line says so.

Nothing on either view needs a hand:

| Said or typed | What happens |
| --- | --- |
| "from above", "back to the map" | the round tree opens over the map, and closes |
| "go into the money", "step out" | the place stands in the middle with its parts around it; one step out again |
| "a bit to the left", "up", "closer", "further out" | the view that is open moves |
| "what do I have to decide", "next", "the one before", "later" | what waits, one after the other, on the view that is open |
| "what does it touch", "show me the clashes", "what has to change", "what gets better", "what is new" | with something new on the table: the view from above opens and goes to the first of that kind |
| "take me through it" | she says what it comes to and then why at each place, up to 8, and the view goes along (`mind/tour.ts`); in silence at the pace of who reads |
| "leave this out", "put it back", "take it", "leave it" | the same as its buttons, and only while all of it is seen from above; else the words go to her |

The new ones of these are invented phrases too: nobody was heard saying them yet.

Heard, a wish is done at once, "undo" too. Other heard words stand in the question box, and while her voice is on they go to her
by themselves after two seconds (`voice/goes.tsx`); Escape, any typing or a press on the box keeps them there.

Code: `lab/mind/wish.ts` (what a sentence means), `obey.ts` (doing it, over `Lead` in `lead.ts`, which the map sets while it
stands), `Wished.tsx` (the line). Invented sentences, not heard from people, are in `lab/mind/testing/wishes.ts` with how many were
right when each list was first run. No name, text or question of the four invented designs is taken for a wish.

## Where she leads

Her answer to the person's words may carry `steps` (`LabRound.steps`, at most `LAB_STEPS_MAX`), one for each sentence: ids and
`near`, `area`, `whole`, `above` (lit on all of the design, which opens for it) or `into` (it stands in the middle). While her voice is on, such an answer is read out to its end and the map goes where each sentence is about as it begins
([ADR 0176](../adr/0176-the-map-is-moved-in-words-by-lists-of-words-and-at-once.md)). Without sound it goes to the first and,
when one can have read that far, to the last; with reduced motion only to the first. The line under the map names the place, also
to a screen reader, and holds Stop and Read again. A hand on the map or a wish ends her leading for that answer. While the panel is
small her answer stands in writing between the map and that line, on no words of the map, until the next step or its Close. An
answer without steps is read as long as the person chose to hear her everywhere ("short": two sentences).

Code: `lab/reading.py` (a step for each sentence), `lab/session.py` (`_shown`: only what stands in the design after the round),
`lab/mind/leading.ts` (when which step is taken), `Led.tsx` (the line and her words), `voice/readout.ts` (`readSentences`). The scripted
engine leads for "tell me about" and "walk me through". `scripts/lab_steps.py` asks 24 questions and prints each sentence with what
the map would show, for a person to judge.

## Parts, and stepping in

A point may be a part of another ([ADR 0204](../adr/0204-a-map-as-deep-as-the-thing-and-beside-the-tool-it-is-built-with.md)).
"Step in" puts a place in the middle with its parts around it, and "Step out" goes back up (`mind/inside.ts`). Whoever leads the
map, Athena or a wish in words, gets the middle in which the place can be read with what is around it (`seatOf`).

**What next**, under the map, goes through what only the person can decide, what most waits for first (`waitsFor` in
`views/names.ts`), each with why it is there. "What do I still have to decide?" begins it in words. "What next?" itself goes to
her: she answers with a reason.

## Beside the tool it is built with

A game built with PoF has its decisions there too. "Where it is built" under the map lists the games of a PoF that runs on this
computer; one is chosen, and "Have Athena compare" reads both sides (`lab/beside.py`, `lab/pof.py`). After that the count beside
"PoF" says how many decisions are to go over, the map marks the points that say something else, and the page lists three groups:
what does not say the same, what is not on the map, and what is not compared yet. For each: PoF is right (Athena brings it in, one
Undo), the map is right (a proposal in PoF, in words the person reads first), or both are fine.

A changed decision is found by code, from hashes of both sides, when the design is opened, when the window comes to the front and
each minute while it is in sight. Only those that changed are read again by the model, at most 16 in a call. Nothing is confirmed in
PoF from here.

## What all of it counts on

In each answer she names one thing the design counts on and nobody has looked at, what follows when it is otherwise, and how
they find out within days: whether people will do what it needs of them, whether what carries it today goes on by itself. She
says it to herself in a line too (`counts_on`, kept with its round, gone with a step back). The next call is told all she named, so
it takes another; the page is told too, and what is still open of it stands under what nobody has checked.

## Her turn in the window

While she talks (ADR 0203) her panel stays open beside the map until the person makes it small (`lab/HerTurn.tsx`,
`lab/turn.ts`). A lab does not say that she talks: the window takes it from a turn with `wants`, a turn she took by herself, or
`map` among what she is on, and keeps to it while the design is open.

- **Her words** stand as her answer, and what she needs to know as a list under them, each said once. Under it is one box to tell
  all of it: Enter sends, Shift and Enter begin a new line, and what was written and not sent is there again on the way back. Her
  turn stays while something is changed by hand and goes with new words, a pick, an idea or an answered offer. What she looks up
  meanwhile is said for itself and does not take the turn away.
- **Behind her answer.** Two lines at the panel's foot are kept for what goes on: the map being drawn, then what the words brought
  to it ("Now on the map. New: ..."), or what did not work with "Try again". The box and her words keep their place throughout; a
  question or an offer that comes later stands under them, and the foot has the way to it. With the panel small the line under the
  map says the same.
- **One step.** What the words brought is a round of its own (`put`): it is lit on the map and read to a screen reader as that
  step, while "Take it back" goes on naming the person's words and takes both.
- **A clash that ended** is said in the words of the round that ended it, with what settled it.

- **The page** (`lab/SheetPage.tsx`, `lab/sheet.ts`). "Write it on one page" stands in the panel's head once the design has an
  area, and in the line under the map while the panel is small. It opens as a page over the canvas and says that it is being
  written; one can go back meanwhile. A part is set as its kind: steps with their day in a column (read off the start of the
  line; without one the line stays whole), sums ruled with their figures marked, what nobody has checked with a box, and what
  would show that it is wrong set apart. "Copy" gives plain Markdown. "Read the page" opens the one that was kept and asks
  nothing of her. When the design has moved on it says so, and the old page stays until "Write it again" has brought the new one.

- **What a point knows** (`lab/facts.ts`, `lab/Account.tsx`) stands as an account on its page and on its card: figures with their
  units, a sum with what it comes to, its limit and how it stands to it (over, short, left, to spare; days too), what it is worked
  out from by name, and what is still missing. That it is a fact is said where a decision says whose it is. On the map only two
  things of it are said after a name: a limit that is passed ("2,520 EUR over") and a figure that is not known yet. One word each: a
  clash comes before a limit, a limit before another look, and that before a figure.

## The two ways in the window

Two buttons in the question box (`lab/Way.tsx`): "Change it directly" and "Ask me first", there also while she thinks.
What each means is said under the box the first time it is pressed (kept on this computer, `athena.way.told`). What she
would change stands above her question (`lab/Offer.tsx`): her sentence, and a line for each part with a sign, its
name, and for changed words the old beside the new. An answered line stays as done until the next step of another
kind, and the keyboard goes to the next line, never onto its button. Over six lines the list scrolls inside.
On the map each part has its own Take and Leave where it would stand.

## What she prepares

Seven kinds of model call, on the project's own engine and ledgered as `design` with the tags `lab-asks`,
`lab-drafts`, `lab-words` (while she talks `lab-talk`), `lab-map`, `lab-sheet`, `lab-lookup` and `lab-scenes`; beside them a search (`search`) and a picture
(`picture`). At most one of each runs for a lab, none holds the project busy, and a pick never waits for one
(`lab/think.py`; what runs is in `lab/desk.py`, in memory).

- **The talk** ([ADR 0203](../adr/0203-the-lab-talks-and-the-map-is-where-it-stands.md)). Her answer to the person's
  words is a turn: about 50 to 140 words on how she sees it, then up to four things she needs to know (`wants`, also at
  the end of `reply`). `Lab.turn` is the round with her last words. With `lab_asks_ready` at 0 she also takes a turn by
  herself (tag `lab-turn`): first of all on the person's sentence, and after an
  answer, an idea or an offer when nothing waits for them. That turn changes nothing. A question with options then comes
  only for an open clash, for what they asked to decide, and for a fork she named as ripe. The fork is dropped when a
  question waits already. What they told in their last three goes with a number that stands nowhere is told to her again.
- **First her answer, then the map.** While she talks, `say` ends with her answer alone, about 13 seconds instead of a
  minute. What they said goes on the canvas right after it in a call of its own (`map`) and a round of its own
  (source `put`), which one step back takes along with the words. Until then it is kept with the lab (`unput`), is told
  to every answer, and no question or draft is begun. Words said meanwhile wait for the next such call. What could not
  be put there is a `trouble`, is kept, and `think` tries it again. She says when nothing of it belongs on the canvas.
  With "Ask me first" that step makes the offer. A sum in her answer over what the canvas has not got yet is written as
  `{=2350 * 12}` and worked out by code (`lab/sums.py`).
- **The page** (`sheet`, only when they ask). One page to act on, written from the design and the whole talk: what holds
  and why, the sums that decide, what nobody has checked, the next steps with their days, what is open, and what would
  show that this way is wrong. It waits until all that was said is on the canvas. Code fills in the sums; a number from
  a hundred on that stands nowhere, a kind of part that is missing or more than 1,000 words send it back once. It is
  kept as it was written, and `behind` says that the design has moved since.
- **Questions** are written while fewer than `lab_asks_ready` wait behind the one the person reads, or an open
  clash has none. One alone while none is ready, else at most two in a call. She works from the person's own
  words section by section, large before small, and each option is to hold against what is there: it rewords
  or takes out what it makes untrue, and opens a clash when only the person can say which gives way. When the
  cards stand in order and what the thing looks like are questions too, asked when she judges the moment has
  come; no number decides it. The first call may also name the project, once, while the person has not. The
  same call says which of the questions behind the first a later step of the person's has settled, and they
  leave: one written ahead could not know the newest answer. The first and one about a clash never leave so.
- **Facts, figures and sums** (`lab/sums.py`, [ADR 0203](../adr/0203-the-lab-talks-and-the-map-is-where-it-stands.md)).
  A point with `fact` is something the person told and nobody decided. `figures` are its numbers and days, each under
  a key; one with neither is not known yet. `sum` is a rule over figures (`p_lease.rent * 12 + p_fit.price`), with a
  limit when there is one (`most`, `least`). What it comes to is never kept: every read works it out (`worked`), with
  how far it is from the limit and what is not known in it, and a round tells which sums come out otherwise. In
  texts `{p_x}` and `{p_x.rent}` are filled in by code. In her reply also `{p_x.over}`, `.short` and `.left`: the one
  that is not so sends the answer back once. A rule is read by a parser of `+ - * /` and is never run as code.
- **What a step leaves behind.** A tie's reason was written of both its points as they were. When one of them gets
  new words, the daemon marks the reason (`changes.doubted`), and the drafts call is told each that is marked: she
  writes it again, ends the tie, or says that it holds, and one she says nothing of is asked for once more. The same
  call looks for other lines that speak of what has gone, and for two that cannot both hold. In a kept point she
  changes only what follows from something the person has just changed, and names it (`follows`, checked by the
  daemon); the round shows the old words. A kept point that was only there for one the person took out goes with it
  the same way. After a step that changed or took out something, this is a call of its own, told what each changed
  point said before, and the drafts are written after it. It also runs with `lab_ahead` off. With "Ask me
  first" a new reason is written at once: it is no decision. The first exam found six such lines and the chat none.
- **Drafts** follow the person's step: for the areas it touched and the ones she never drafted for, together in
  one call. Then she rests. No draft is a right answer. She may change or withdraw her own drafts when an
  answer overtook them, never what is kept, and a draft rests only on what is kept. While she talks there are at
  most `lab_drafts_step` (2) after a step, since she says what she sees.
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
| `lab_asks_ready` | 2 | 0 to 4 | questions ready behind the one that is read; 0: she talks, and asks what is ripe |
| `lab_lookups_max` | 2 | 0 to 6 | things her drafts may look up at a time; 0 also refuses the person's |
| `lab_pictures` | on | | pictures for a design |
| `lab_pictures_max` | 40 | 0 to 200 | pictures one design may have, those drawn again and those of a question too |
| `search_with` | `engine` | `engine`, `claude_code`, `codex` | who searches the web, everywhere |
| `pictures_generator` | none | `codex`, `openai`, `leonardo` | who draws, everywhere |
| `pictures_leonardo_month_max` | $5 | 0 to 100 | on a Leonardo key: the next picture is not drawn once the month has cost this |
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

- **Beside a tool** (2026-12-30): one real design of 627 places against 64 decisions, over a stand-in serving a copy of the tool's
  store: 127 s on Claude Code, 38 the same, 16 missing, 9 different, 1 open. The nine were read by one reviewer and looked true; no
  count was made of what it missed. The running tool itself was not tried.
- The map: `apps/desktop/src/lumen/lab/mind/*.test.ts` (random designs in random states of folding: no two words on each other),
  `views/canvasView.test.tsx`, `lab/ground.test.ts`, `gates/worn.test.ts` (her light). `node scripts/lab_walk.mjs` goes through it
  with a real mouse and keys on the scripted engine, from opening over a drag, the keyboard, the drafts and a question answered on
  the map to looking again (`--size`, `--theme`, `--lang ar`, `--large`). `node scripts/lab_mind_look.mjs OUT` counts on four
  invented designs, at each depth, while reading and with each answer pointed at: words on each other, too wide, under 13 px or
  under a bar; `--pace` counts the pictures a second.
- **The map tells the truth** (2026-12-29, simulated designs and engine, a real window over a real daemon): the 38 draft cards of the
  clinic at 1440x900 and the train at 1280x720 were gone through with the keyboard, none cut and none of the focus out of sight; "Whole
  map" at "What carries it" stands at 60 % and 52 % there. Tying, adding, rewording and taking back were done by keys in all four.
- **An answer is seen near enough** (same day, same setup, 1440x900 and 1280x720): the first answer of the four designs came at 73 to 100 %,
  in one to three places; before it was 23 to 88 %. "Whole map" at each depth, in both sizes and once in Arabic, had no name on another and
  none under a bar (`lab_mind_look.mjs`), the smallest at 18 %. In the full window some decisions, and in the school at 1280x720 the
  title, still run half under the line after an answer.
- To let somebody try it: `node scripts/lab_table.mjs <clinic|bakery|train|school> <port> [mouse|keys]` puts one of the four
  invented designs on a table, over a real daemon on a throwaway folder and the scripted engine. Every act is one line of `curl`
  and answers with a picture of the window; `/end` writes how many acts each job took and ends what the table started. Each design
  has her question in front, drafts and ideas that wait, and two decisions that clash (three of the clashes were invented for the
  table, `CLASHES` in `scripts/lab_try.py`). Four started at once stood after 40 to 42 s on a computer at full load, the one build
  of the window they share included (2026-12-29). A table keeps the window it began with while files change.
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
