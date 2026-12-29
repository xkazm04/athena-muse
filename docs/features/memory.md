# Memory - what Athena keeps, where it reaches, and how to correct it

Built 2026-12-21. Decisions: [ADR 0003](../adr/0003-projects-are-walled-spaces.md) (projects are
walled), [ADR 0038](../adr/0038-core-chat-stays-in-core-and-a-project-chooses-core-facts.md) (core
chat stays in core), [ADR 0039](../adr/0039-memory-the-person-can-correct-and-where-it-came-from.md)
(corrections, provenance, retention), [ADR 0048](../adr/0048-her-instructions-memories-are-shown-and-can-be-left-out.md)
(what a turn recalled, shown; "not this one"), [ADR 0052](../adr/0052-forget-reaches-paired-devices-by-deletion-markers.md)
(forget reaches paired devices), [ADR 0058](../adr/0058-forget-holds.md) (forget holds),
[ADR 0064](../adr/0064-a-fact-from-a-turn-that-read-outside-words-is-kept-only-once-signed.md) (a fact
from a turn that read outside words is kept only once signed),
[ADR 0137](../adr/0137-what-you-told-her-once-she-holds-to.md) (what always holds, what changed, one press back),
[ADR 0180](../adr/0180-once-a-day-she-tidies-her-own-memory.md) (what she tidies by herself once a day),
[ADR 0187](../adr/0187-a-fact-is-found-in-other-words-than-it-was-said-in.md) (how a fact is found in other words, what stands under one that
changed, what she asks once). Lumen's Memory place draws the
reading, correcting and forgetting (`places/Memory.tsx`).

## What it does

Athena keeps two kinds of memory, each stamped with the space it was written in (core is `""`):

- an **episode**, one exchange (the person's words and her reply), written after every turn;
- a **fact**, one line kept on purpose (her `remember`, or a project fact the person made core).

### Where memory reaches (ADR 0038, ADR 0119)

| View | Sees |
|---|---|
| Core | core's episodes and facts |
| A project, `core_recall` on (default) | its own episodes and facts, core's facts that are not personal, and core's episodes about this project |
| A project, `core_recall` off | its own episodes and facts only |

A core episode (raw core chat) reaches a project only when the exchange was about that project, as she
marked it or the person corrected it; a personal fact reaches none ([the conversation outside any
project](partner.md#memory)). An outside agent's or host's lease on core finds core's facts that are not
personal and no episode. A project's memory never reaches core or another project. `forget` filed in a
project, and the signed card, check the same scope.

### What always holds (ADR 0137)

A fact with `always` is before her, whole, in every turn it reaches, however much was kept since: a project's in that project;
core's in every project, unless that project keeps core's facts out; one between the two of them only outside projects.
Outside, a project spoken of (what the talk is about, or up to three named in the message) brings its own along. She sets it with
`remember` when the person states a standing wish; the person sets it with the pin on Athena's page.

- The room is 2,000 characters (`ALWAYS_ROOM`) for core and for each project, beside the room below. With none left `remember`
  tells her so, the page says so in a sentence, and the fact stays a plain one. Moved, made core, edited or restored
  into a place with no room it becomes plain too, and the page says that.
- `Memory.standing(space_id, ...)` gives the rows, `standing_words(rows)` the words for a prompt. Turns use them. Page writing,
  the lab, interviews and the night's work do not yet.
- A `remember` card says when the fact would always hold. A core fact takes its `always` along to a paired computer.

### What a turn holds (ADR 0137)

`memory_frame.held` fills `memory_frame_chars` (Settings; 6,000, 2,000 to 24,000), beside what always holds:

1. *Kept for this project (the newest 41 of 212 facts; `recall` finds the others)*: all of its facts when they fit, else the newest
   that fit two thirds of the room, the oldest first, so the block reads the same from turn to turn.
   When she found that nobody would ask for some of them, those give way after the first third, and the heading says so.
2. *From memory*: what the message's words find besides, at most 24 facts and then 8 exchanges. An exchange that says little more than a
   fact that has ended since is left out.
3. What is left goes to older facts of the project.

The same words kept twice stand once. Under a fact that changed stands what it was, "(before, until 2026-12-24: The carrier picks up at
14:30, every day)", in at most 900 characters of the room, and one line says that it does not hold any more. It is left out when the new line has all its
words but for numbers and days, and it is never part of the fact.

A fact is whole or not there. An exchange may be cut, and says so. An exchange keeps the person's words up to 1,500 characters and of
her reply the first 500 and the last 700, with a mark between.

### What changed (ADR 0137)

`remember` with `replaces` takes the old fact's place at once, in a turn that read nothing from outside. `because: changed` (the default)
ends the old one: it moves to `memory_was` and is never before her again. `recall`, asked outright, finds it as
"(held 1 to 28 December; now: ...)", and the page says "was ... until 28 Dec" under the new one. `because: was_wrong` puts it
into the trash. The new fact holds always when the old one did. She is answered with the id and up to three facts of the same
place that share half the words of the shorter one, so that she can end those too.

A past is forgotten, restored, moved and erased with the fact that took its place, however often it changed since. It is in an
export, and Settings counts it with what is kept.

**One press takes it back.** Under her words stands "Remembered: ..." and "Was: ..." with "Take it back": in the thread on Home,
under her voice in a project and in her book (`places/Remembered.tsx`, `POST .../undo`). The old fact returns byte for byte,
and the new one goes to the trash. Pressed again it does nothing more; changed since, it answers 409 with why.

### What she tidies by herself (ADR 0180)

Once a day at a quiet moment she goes over what was said since the last time, and Athena's page tells on its day what she did, under
"I tidied my memory".

- **What she may do.** *Keep* a fact that stood in an exchange alone (to hold always, when it was a wish for how things are done
  from now on); *end* one that changed, with the one that takes its place or none; *join* two that say the same, where the person's own words stay.
- **What code lets through** (`tidy/ground.py`, `tidy/write.py`). She reads the person's words and not her replies. A line is dropped when
  the exchange it names is not there; when a number, day, name or address of it does not stand in those words, or more than a third of its
  other words do not; when the person forgot, corrected or took back the same; when the old fact is younger than what is said
  to end it. Two facts are joined only with the same numbers and names.
- **What may hold always** (`tidy/wish.py`). Her model says which line is a wish for every time; code asks for a sign of it: that something
  is never to be, that it is for every time, that she is spoken to, or that it is about how she writes. Else it is kept as a fact like any other. The
  signs are English, Czech and Arabic; in another language the model's word stands.
- **Where.** One place in a call: a project, the talk outside projects about one of them, or the talk between the two of them. A fact stays in
  the place of its exchange. Closed projects are left alone. Correcting what an exchange was about moves the fact kept from it too; what was
  between the two of them is not let out by that.
- **When.** Five minutes without a key, a press or a scroll in a window (`lib/present.ts`), no turn, run or model call; only while Athena runs
  anyway. The first of these ends the call under way, and the part is read at the next quiet moment. What an open window sends by itself does not
  count (`tidy/quiet.py`). Not seen: a key or a scroll inside a project's own page, until something on it is kept. At most 6 calls a day
  (`TIDY_CALLS_A_DAY`), each with up to 24 exchanges, on the place's own engine and its smaller model, within plan limits and budget, and never on a
  simulated one. A place whose engine may not be asked now waits an hour and holds up no other.
- **A long life never read** is caught up over days, the newest first, after what is new; the page says "48 of 300 so far". So is a
  data folder from before this: it opens with every memory as it was, all of its talk waits, and the newest is read first.
- **Undo** for a line and for a day. What changed since stays as it is, and the page says so. What was taken back is not done again.

What was kept or said on a day, in every project at once, is read by the index `memory_day` (kind, created): with 50,000 exchanges
0.2 ms instead of 20. It costs 0.03 ms with each memory written and a tenth of the file (`tests/test_scale_reads.py`).

`GET /tidied/{day}` answers any day, over core and every project in one reading, each line with where it stands (`space_id`);
`GET /tidied` says that she does it, the last day with something of it left, and how far she is. `POST /spaces/{id}/tidied/{line_id}/undo`
and `POST .../tidied/days/{day}/undo` take back. The switch is in Settings under Your data (`memory_tidy`). A fact kept this way carries the day it was
said, and the newest facts are the last said.

Limits: an exchange is read once. A fact that ended with
nothing in its place can be forgotten only after an Undo, or with its project. How well it works: [proving.md](proving.md#what-she-tidies-by-herself).
`tests/test_tidy.py`.

### Found in other words (ADR 0187)

A person asks in other words than they told her: "which vet do I ring?" for "Dr. Osei looks after the cat". At the quiet moment of the
day she gives each fact up to 12 other words somebody might ask for it with (`tidy/words.py`).

- **They only find.** They stand in `memory_words`, in no prompt, on no page and in no export, and are never told as something the person said. A
  trigger ends them with the fact, and when its words change.
- **When.** One call for a place in an evening, within the 6 of the day, after what is new and before what is older. Only for a project whose
  facts no longer all fit before her, once 20 wait, and for facts in core, which reach a project by search alone. Up to 240 facts a call, so
  earlier ones are caught up over days.
- **A fact she finds no request for** steps back behind the others and stays findable by its own words.
- **What found the old fact finds the new one**, when it changed; not when it was wrong.
- **Over all projects too:** `search_projects` finds by them, in the projects open to her and no other.

`tests/test_memory_find.py`; how much it finds: [proving.md](proving.md#what-is-found-in-a-large-memory).

### Two facts that do not agree (ADR 0187)

A fact in core that every project may read ("the dentist is on Tuesday") is not ended by what is said between the two of them ("Friday"). At the quiet
moment both are kept, and `memory_differ` notes the two ids. In the first answer of the next talk outside any project (nothing said for as long
as `partner_focus_minutes`) she asks at the end which holds. Whether she did is read from her answer: when she left it out, it waits for the
next talk, and once it was asked it never comes again. Within the next three messages the answer ends the other one, and
"Take it back" brings it back. If neither holds, the new one takes the place of the one she names.
A past that was private is shown in no project. `tests/test_differ.py`, with a scripted engine; with a real one: [proving.md](proving.md#what-held-before-and-the-one-question).

### Where each memory came from (ADR 0039)

Every new row carries `by` (person, athena, twin, agent, device), `turn_id` (the person's turn it
came from), `card_id` (a signed card that wrote it), `device` (the paired device it was received
from), `edited` (when the person changed its words) and `read` (what the turn it came from had read
from outside, ADR 0064). Each is omitted when unknown, so a row stored before this reads as it did.

### A long memory is whole

A memory's listed line is cut at 240 characters (`MemoryRow.line`); its words are not.

- `GET /spaces/{id}/memory/{mem_id}` answers `MemoryDetail`: the row and every word, line breaks
  included. The window edits that and nothing else: until it is read, or when it could not be read,
  nothing can be saved (before: one word changed in a 464-character memory saved the 240-character
  line over it).
- `recall` carries whole words inside `memory_frame_chars` characters for all it answers. The shortest are served first and
  each takes at most an equal share of what is left, so a huge one is cut at a word, ends `… [cut]`, and pushes no other
  out. A line break continues indented, so a memory's words never read as a heading or another entry. In her
  instructions a fact is never cut. `tests/test_memory_whole.py`.

### What she recalls

No model call and no dependency (`recall_terms.py`, `memory_find.py`, `Memory.recall`):

- Common words of English, Czech and Arabic are left out, so they use none of a question's twelve
  places; a question of nothing but those searches nothing.
- A name does not fall to a common word (`recall_terms._names`). A word of one language's list is a word like any other
  in a text of another, told by the text's own common words: "Tom also takes them on Wednesdays" searches "tom", which
  only Czech leaves out; so do Tim, Jim, Jen, Ty and Ani. In a text of its own language a word written with a capital
  inside a sentence is a name ("kdo je Tom"), unless it is a Czech politeness ("Vám"). Not told apart: a name typed
  small in Czech ("kdo je tom"), and "لي" in Arabic, Lee and "to me". The check of what she keeps by herself reads the
  names the same way, so a "Tom" nobody said is not let through. The free lane of the proving ground gives the same
  counts before and after at all four sizes (2026-12-29).
- An inflected word also searches its start, one or two letters cut; the word found whole counts
  beside it, so a name beats a common start. An Arabic word searches with and without its article,
  joined particles, attached pronoun and hamza, and a memory written with vowel marks is read
  without them. Latin marks are the full-text index's own.
- A word that few of the facts have counts more than one most of them have; a cut form counts 0.8 of the word, a word kept beside the fact 0.6
  (`memory_find.py`). Of two that count the same the shorter comes first, then the newer. Exchanges keep the full-text index's order. The same words kept twice take one place.
- Facts have eight places and exchanges eight of their own, answered in turn; the `recall` tool gives facts 40. A fact already shown as kept uses none.
  A core fact reaches a project by match only, and the window says that.

Measured 2026-12-23 on `tests/memory_recall_set.json` (83 invented memories, 63 questions; a third
held out until the end): the expected memory in the first eight, dev 26/36 before and 36/36 after,
held out 15/18 and 18/18; questions that should find nothing and did, 3/9 and 9/9. The set and the
change were written by the same hand, so it says the named gaps are closed, not how often a person's
own questions land. Over 5,000 memories on this computer a recall took 2 ms at the median and 24 ms
for the slowest question.

### A fact from a turn that read outside words (ADR 0064)

A turn is tainted once an answer from outside enters it: a page or a tab in her browser, an answer
from one of the project's apps, the project's records or the report parts in her reply. The door decides, never the words: every door but her own
memory and the project's own changes (`recall`, `remember`, `forget`, `propose_brief`, `add_app`)
taints, unless it filed a card instead of answering. Her own rounds and the turn's MCP lease share one
taint. A `remember` no running turn of hers asks for fails closed: an outside agent's lease, a plain
lease (`POST /mcp/lease`) or a lease that outlived its turn files the card too, naming who asked
(`It came from an outside agent, and Athena cannot see what it read.`); an agent's signed fact is
`by: agent`.

A `remember` in a tainted turn writes nothing and files a `remember` card: `Keep this fact?
"<fact>" It came from a turn that read the page on example.com.` Signing it keeps the fact with
`card_id` and `read` (the source the card named); declining keeps nothing; a card signed after its
project closed keeps nothing and waits, so it can be declined. A turn that read nothing from outside
keeps the fact at once, as before. A tainted turn's exchange carries `read` too. A core fact from a
tainted turn reaches paired computers only once signed; `read` stays on this computer.

### Correcting it (ADR 0039)

| Route | Does |
|---|---|
| `POST /spaces/{id}/memory {text, replaces?}` | adds a fact in the person's own words (`by: person`), in an old fact's place when `replaces` names one |
| `GET /spaces/{id}/memory/{mem_id}` | one memory whole (`MemoryDetail`) |
| `POST /spaces/{id}/memory/{mem_id} {text}` | changes a memory's words; recall follows at once |
| `POST /spaces/{id}/memory/{mem_id}/always {on}` | pins a fact so that it always holds, or takes the pin off; 400 with no room |
| `POST /spaces/{id}/memory/{mem_id}/undo {was?}` | takes back what she kept; `was` is the fact it took the place of |
| `DELETE /spaces/{id}/memory/{mem_id}` | deletes it into the trash (a `ForgottenRow` with `restore_until`); `?exchange=1` takes the exchange a fact came from too |
| `GET /spaces/{id}/forgotten` | what can still be restored, last deleted first |
| `POST /spaces/{id}/forgotten/{mem_id}/restore` | puts it back, in its old place |
| `POST /spaces/core/memory/{mem_id}/move {space_id}` | moves a core fact into a project |
| `POST /settings/memory {episode_days}` | keeps exchanges that many days (null: for good); never facts |

Saving a memory with the same words changes nothing: no `edited` stamp, no marker (ADR 0058).

`{id}` is the space the memory is kept in (`core` for core). A deleted memory can be restored for a
day (`MEMORY_UNDO_S`), then the sweep ends it; it runs at start, hourly, when retention changes and on
waking from sleep. What the sweep ends is in no byte of the data folder afterwards: a delete
overwrites the words in the database and its full-text index, the log is emptied after a sweep that
ended anything, and a replication conflict kept for that memory goes with it (ADR 0058).
A signed `forget` card goes to the trash too.

**What "kept N days" removes (ADR NEXT-O).** The retention setting ends what she *recalls*: the exchange
in her memory, and the copies of it that recalled parts hold. The messages themselves stay in the
project's conversation, which she reads the last part of, until the person erases the project; nothing
deletes a message by age. The settings lines say so.

### A signed forget (ADR NEXT-O)

- The card holds the memory whole (`text`) and its digest (`sha`). Signing is refused when the words
  changed since; a card filed without a digest is refused with "ask again"; a memory already gone is
  signed and says so. The outcome says it can be restored for a day.
- Signed, the words are on no card and in no receipt summary: the card reads "Forget a kept memory". A
  signed replacement drops the old words from its card the same way. The line in the conversation never
  held them.
- A replacement card also carries the replaced fact whole (`old`), so the sheet shows it unshortened.
  Signing drops it, and so does the old fact going for good; a declined card keeps it while the fact exists.
- When the memory goes for good (the day passed and the sweep ran), so do the other copies
  (`memory_scrub.py`): the card that kept it, any card about it, her `remember` and `forget` lines that
  quoted it, and its place in recalled parts. A declined card keeps its words while the memory exists.
- The messages of a conversation are not rewritten: words said there stay until the project is erased.
  The daemon's event replay buffer is in memory only and goes when it stops.

ADR NEXT-O: the copies go when the restore window closes, not at signing, except the card being signed,
so a restored memory comes back to a conversation that reads as it did. `tests/test_forget_signed.py`.

### Forget and correct, all the way (ADR NEXT-E)

- **The exchange too.** `MemoryDetail.exchange` is the exchange of the turn a fact came from, while
  both are kept in one space. The window offers it with a switch, off by default, and says what stays:
  the conversation itself, which she reads the last part of. `DELETE
  ?exchange=1` moves both to the trash in one transaction (`ForgottenRow.exchange` names it);
  restoring brings back each by itself.
- **A new fact in an old one's place.** The person: `POST` with `replaces`, a fact of the same space.
  In one transaction the old words go to the trash, their copy on a paired computer is withdrawn as
  corrected, and the new fact is written.
- **Her `remember` with `replaces`** ends the old fact by itself (ADR 0137, above). Where a card stands for another reason, it names
  the old words and the new, and signing does both. An id outside the view is refused as `forget` refuses it; so is an
  exchange, and a core fact from a project, because writing its successor there or into core would move words across
  the wall. From outside she names the project with `for`. A card whose old words changed or moved since it was filed
  replaces nothing and can be declined; one whose old fact is already gone keeps the new one.
- **Which is newer.** Each memory in her instructions and in `recall` carries the day its words were
  kept or last changed, and one line says the newer one holds.
- **Delivery** drops every exchange, not only the 20 listed (`drop_exchanges`,
  [projects.md](projects.md#the-review-at-delivery-what-it-keeps)).

`tests/test_memory_forget_correct.py`.

### On a paired computer (ADR 0039, ADR 0052)

A row edited, moved, deleted or past retention here is not filed again when the other computer
offers it, and is never a conflict. An edited core row stops replicating. A core fact moved into a
project and erased with it is not filed again either: erasing keeps the ids of the project's facts in
`memory_gone`, no words and no project (ADR 0058).

**Forget reaches the others.** Deleting a core episode or fact (the route or a signed `forget` card),
or changing its words, writes a deletion marker: its id, kind, stamp, why (`deleted`, `corrected`)
and the digest of the words withdrawn, never the words. A paired computer that holds those words
moves its copy to its own trash at its next pull (restorable there for a day); one that never had it
keeps the marker, so no later copy brings the row back; markers are passed on, so a computer paired
only through another hears too. The person's own change on the other computer stands: a copy edited
or moved there stays, and a restore there keeps it. A correction withdraws the old words only; the
new ones stay where they were written. Copies with other words are kept aside and listed by
`GET /devices/memory/conflicts` (see [Devices](devices.md#memory)).

### What a turn recalled, and "not this one" (ADR 0048)

A chat turn sends `recalled` right after `start`, before her reply: every memory her instructions
hold (`RecalledItem {id, line, kind, space_id, how, by?}`, `how` = `always`, `kept` or `found`), only when
there is one. The settled turn keeps it as its first part (`RecalledPart`). `POST /run` takes
`exclude` (memory ids, at most 50): for that turn only, they are not in her instructions (the next
fact or match takes the place), and her `recall` tool, in her rounds or through the turn's MCP
lease, does not find them. Nothing is forgotten; the next turn may recall them again.

### At delivery

A delivered project's memory is reviewed in one list, each with its suggestion, then dropped, kept or
made core in one call: [projects.md](projects.md#the-review-at-delivery-what-it-keeps).

## How it works

- `src/athena/memory.py`: `Scope(space_id, core_facts, outsider)` with `sees(space, kind, personal, about)`
  and the SQL `where()`; `Memory.scope(space_id)` reads `spaces.core_recall`; `recall` and `seen` use it.
- `memory_past.py` holds what ended (`memory_was`; `did` says what the ending call did to the fact now, so a press takes back
  that and nothing else), `memory_frame.py` what a turn holds.
- `src/athena/taint.py` (ADR 0064): one `Taint` per turn, live under the person's turn id while the
  turn runs (`taint.turn()`, `serves`); `turn.dispatch` raises it by the door an answer came through
  (`turn.OWN` is what does not), and a browser answer names its site (`Dispatched.read`). A tainted
  `remember` files the card (`turn._ask_to_keep`); `turn.execute` keeps it (`_keep`), admitted first.
  `taint.read_by` fails closed for a source no running turn serves (`AGENT`, `HOST`, `ENDED`).
  `taint.FENCES` lists every place the code fences outside text, with the source its card names or
  why no turn that can remember reads it.
  Its checker (`operations.checkers`, ADR 0056) finds a signed fact by `Memory.by_card`.
- `POST /spaces/{id}/core-recall {on: bool}` answers the project's `SpaceSummary`, whose
  `core_recall` is `false` when off and omitted while on.
- Provenance is five nullable `memory` columns; the trash is `memory_trash` (the whole row and its
  old rowid), the ids swept for good are `memory_gone`. `Memory.sweep()` is called by
  `Daemon.open`, by `server.sweep_memory` every `SWEEP_EVERY_S`, by `POST /settings/memory` and, with
  the conflicts it leaves (`routines.host.sweep`), by the routine host on waking. It checkpoints the
  log (`Store.checkpoint`) when it ended a row. The store turns on `secure_delete`, and FTS5's
  `secure-delete` from SQLite 3.42.0. Each routine tick drops the conflict files of a memory held
  nowhere here (`peer.replicate.drop_conflicts`); an erase drops them at once.
  `Memory.receive` answers `local` for a row the person changed here; `peer/replicate.py` counts it
  as skipped.
- Markers are `memory_marks` (`noted` is when this computer took it, the paging key; `restored` when
  the person restored the row here). `Memory._mark` writes this computer's own in the delete's or the
  edit's transaction, whenever no live marker is held for the row (ADR 0058); `keep_gone` keeps an
  erased project's fact ids in the erase's transaction; `Memory.marks_page` serves them; `Memory.withdraw` applies a peer's; `restore`
  stops serving the marker for the words it brings back. Kept out of an export.

## Where things stand

Every chat turn is told the date, and the person's own is told of the project's cards (ADR NEXT-w,
`src/athena/told.py`). Decision: the date is the computer's (weekday, date and UTC offset, no time of
day) and is the last thing in her instructions, so what stands before it is the same from turn to turn.

- **The cards.** Those waiting for a signature; those signed that did not go through, with what happened
  (never called waiting); and those decided no earlier than the oldest exchange still in the history she
  reads, with their state and outcome. Twelve of each at most (`CARDS_LISTED`); the rest are counted.
- A title is at most 160 characters and an outcome 120, each on one line inside a fence. No card's
  arguments are told. A memory that was forgotten, replaced or kept is not quoted again from its card.
- **Only words of her own.** A card is listed by its title when the turn that filed it had read nothing from
  outside (`cards.clean`, kept at filing), or when Athena words it from the signed roadmap (a run's merge).
  Any other (a page's, an app's, an agent's, a sender's words) is listed by the kind of action, in Athena's
  words, and "what exactly is on the card". So the list taints nothing: a tainted turn's `remember` waits on
  a card, and if that card tainted the next turn, no later fact would be kept without a signature.
- A turn an app asked for and a need get no card list. A design
  turn gets neither.

## Verified

- `tests/test_memory_scope.py`: a full turn's prompt in project A never holds a core exchange or
  project B's memory, and with the switch off no core fact either (both recall branches, FTS and
  LIKE); core still sees core; the `recall` tool keeps the scope; `forget` aimed outside the view is
  refused when filed and when signed; `make core` from another project refused; replication rows
  unchanged; the route's refusals; a project stored before the switch reads as on.
- `tests/test_turn_recall.py::test_a_project_turn_never_sees_core_exchanges` replaces the test that
  held the old rule.
- `tests/test_memory_correct.py`: a turn's episode and remembered fact carry the person's turn; a
  turn lease and an agent lease say who asked; a received row names its device; old rows (and an
  old database without an index) read as before; add, edit (FTS and LIKE follow), delete, list,
  restore in place, every refusal; the trash swept only after its window, its id kept; the chat
  `forget` card restorable; move refusals; erase takes the trash; edits, deletes and moves answer
  `local` to a paired device; retention sweeps old exchanges at once and never a fact, refuses
  what is not a number of days; the sweep at start and on its timer.
- `tests/test_peer_replicate.py::test_the_persons_changes_stay_local_and_are_never_a_conflict`
  over two real peer listeners, a fresh pull included.
- `tests/test_turn_recalled.py`: the event before her words, its items in her instructions (a core
  fact included), kept in the turn's parts; none when nothing is remembered; a memory left out is in
  no message of the turn and the next fact takes its place, for that turn only; her recall tool and
  the turn's MCP lease leave it out; the route's refusals.

- `tests/test_taint.py` (ADR 0064): a scripted model reads a fenced page that says to remember a
  fact and calls `remember`: no fact, one card naming the site (before the fix: the fact written, no
  card); signing keeps it with `read`, `card_id`, `by` and the turn, and an `ok` receipt; declining
  keeps nothing; a turn that read nothing keeps at once; the exchange says what it read; each door
  taints (a page, the tabs, an app's answer, the records, the report parts, a door
  no list names), her own memory and the project's changes do not, nor a door that filed a card; the
  sources are named together; the turn's MCP lease shares the taint; a card signed after a close keeps
  nothing and waits; a core fact is offered to paired computers only once signed. A plain lease, an
  outside agent's lease (its card says who asks; signed, the fact is the agent's) and a lease that
  outlived its turn file the card too (before: each kept the fact at once); the lease of a clean
  running turn keeps at once.
- `tests/test_taint_fences.py` (ADR 0064): an AST scan of `src/athena` finds every fence (a `<<<`
  in a string, or a call of a fencing function: 35 places on 2026-12-21) and fails on one
  `taint.FENCES` does not list, or one it lists that is gone; a door added tomorrow, fenced by hand
  or through `fenced`, is found.
- `tests/test_taint_crash.py` (ADR 0064 with 0056): a signed fact cut off before its receipt ends
  approved at the next start with one `ok` receipt and one fact (before the checker: back to waiting
  marked interrupted, and signing again kept it twice); one cut off before it ran goes back as it was.

- `tests/test_forget_holds.py` (ADR 0058): an edit to the same words changes nothing; a delete after
  one still writes its marker (0 before the fix, against 1 for add then delete); a row stamped edited
  without a marker is marked by its words; a real correction keeps its one marker; a core fact moved
  into a project and erased, kept or in the project's trash, answers `local` when offered again
  (`added` before the fix); erasing keeps fact ids only, never an exchange's, the words or the project.

- `tests/test_forget_bytes.py` (ADR 0058): a unique word deleted, past its undo window and swept is
  in no file under the data folder (`athena.db`, its log, the conflicts), with the sweep called
  directly, on the hourly timer then the next tick, and on waking; likewise an exchange past
  retention and an erased project, at once; a conflict for a memory still held, or in the trash,
  stays; the pragmas, an older SQLite, the checkpoint's refusals; the copy made before an upgrade goes with the
  words (ADR 0174), and a forgotten source and what closing a project removes leave the log and that copy too. Before the fix the word was in the
  log and the conflict file after the sweep, and in `athena.db` once the daemon closed.

- `tests/test_peer_forget.py` over two and three real peer listeners: a delete and a forget card
  withdraw the copy (markers carry no words; a fresh pull changes nothing); a correction withdraws
  the old words once; a computer that never had the row refuses a later copy; a marker travels on
  through a computer in the middle; an edit, a move or a restore on the paired computer stands; a
  restore where it was forgotten stops the marker; other words are a conflict listed through the
  route, counted once; the grant, a bad query and an older device without markers; paging; strict
  shapes; an older database; left out of an export.

- `tests/test_memory_always.py`, `tests/test_memory_was.py`: what always holds and whom it reaches, the room at its limit, whole facts
  and what one block leaves to the other; an ended fact out of the frame and found by `recall`, forgotten, restored, erased and
  exported with its fact, one press back byte for byte and refused after a change. How the frame does as memory grows is
  measured in [proving.md](proving.md#the-free-lane).

## Open

- She keeps a standing wish with `always` in 23 of 24 simulated cases, and ends the old fact in 21 of 24
  ([proving.md](proving.md#what-she-keeps)); measured with one engine only.
- What was only ever said in an exchange, and never kept as a fact, is still lost as memory grows.
- A database without FTS5 does not use the words kept beside facts.
- A pin set after a core fact was copied to a paired computer does not travel.

- Lumen's Use stage shows
  what a turn recalled in a project, with "not this one" asking again without it
  ([lumen-use.md](lumen-use.md)); a stored turn's recalled part is drawn nowhere.
- Design turns and the twin's setup do not say what they recalled, and take no
  `exclude`.
- A correction's new words do not travel (the old ones are withdrawn); a restore does not reach a
  computer that already applied the marker (it is in that computer's trash for a day).
- Moving a core fact into a project leaves the other computers' copies in their core.
- Nothing writes `by: twin` yet; the field is ready for the first writer. A signed `remember` card
  (ADR 0064) is the first writer of `card_id`.
- A host's signed fact on a plain lease is kept `by: athena`, as the lease's calls always were; it
  names no host yet (ADR 0064).
- Taint ends with its turn (ADR 0064): a page that gets her to repeat a fact in her reply can have a
  later turn keep it at once, through the history or an exchange recall finds. `read` does not travel
  to paired computers, and no window draws it yet.
- Words deleted before ADR 0058 may still sit in free pages or old index segments until SQLite reuses
  them; nothing rewrites the file (a `VACUUM` would). An edit's old words leave the log at the next
  checkpoint, not at once.
