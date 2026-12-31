# Athenas of one's own

Who stands on the line is a choice, and since ADR 0192 the fourteen are not all there is. A person makes an Athena of
their own by talking, in rounds of pictures, until she comes alive; and an Athena somebody made can be given to somebody
else, as a file or through a catalogue. The decision and its reasons: [0192](../adr/0192-an-athena-can-be-made-and-shared-and-a-strangers-is-never-a-program.md).

What stands and what does not, on 28 December 2026:

| Part | State |
|---|---|
| A packaged Athena in the window, wherever a built-in one can be | built |
| The shelf: opening, taking, removing, giving out; checking a stranger's file | built, no page for it yet |
| Making one: the talk, the rounds, the second picture, kept by the daemon | built |
| The page on which one is made | built, and switched off; tried with stand-ins for the engine and the drawer |
| The catalogue in the app, links from a web page, sending one in | not built |
| The web page | not here; see [On the web](#on-the-web) |
| Drawing on an OpenAI key | built, never tried with a real key |
| Athenas with a program of their own | not shown: no signing key exists, and no frame that would hold them |

**Making is switched off.** The owner accepted it on 28 December 2026 as proof that the way the fourteen came about can be
gone by others, and keeps it out of sight until the app is released. `MAKING_OPEN` in `src/athena/contracts/makings.py`
is the one switch for the daemon and the window. Off, the row on her page and in Settings has no "Make your own", `#make`
leads home, and the limits of a making stand in no list of settings. The routes answer all the same, and an Athena that
is being made already keeps her page. To open it, set it to `True` and run `uv run python scripts/contract_ts.py`.

## Making one by talking with her

An Athena of one's own is made in a talk, and the making is a project of its own: "Your Athena" until she has a name, listed, closed, exported and erased like any other, without a plan and without needs. The daemon holds everything but the building of her package, which the window does from the pictures.

- **The recipe** (`src/athena/recipes/athena.json`) says which steps there are (talk, rounds, alive, day, finish), what is asked and which answers there are. It is read as strictly as a stranger's file, and a making goes on with the recipe it began with. `design`, for a project's own page, is a kind with a sentence and nothing behind it yet. `GET /recipes` also says who would draw now, for how much, or why nobody does (`draws`), so the first page can say it before anything is begun.
- **At Home** a making waits like any question of hers, once it has something to show or drew nothing (`waiting` in `makings/view.py`).
- **She asks who it is and which colour, then offers to draw.** What was said before she asked is not asked, and nothing else is asked in its place: one sentence can be enough. How much of the face, how much of the body, the eyes, the light inside and how the head is held are asked about only when the person brings them up. Every question takes an option, the person's own words or "you decide". Words may change anything earlier at any step.
- **The being is made of embers and nothing else.** The key `matter` stays in recipe, making and package, so that another can come; it is decided from the start. Somebody who asks for rope, water or petals is told so in one sentence and gets sparks.
- **What nobody decided**: the being looks straight at the person, eyes open, without a light inside; one picture in four has the head turned a little. Lifted or bowed it is drawn only when somebody asks. Colour, crop and how much of the face is seen are another one in each picture, and the next round goes on where the last one ended (`makings/picks.py`).
- **A head alone has no chest**: the crop `face` and the light in the chest never stand together. Of the two the one asked for later holds, and she says which gave way.
- **No sentence by rule has a pronoun for whoever is made.** In the talk she takes up the person's own word, he, she or the gender it has in their language.
- **One model call** reads what was said (`makings/prompts.py`); what is in no list is dropped, and an answer that cannot be used is asked for once more. Before a round a second, separate call looks at who she is and at the wish: a real person or a known character is not drawn, nor is anybody in a sexual way, whoever it is, and without that look nothing is drawn. A wish is never looked at without the being it is about.
- **A round** is `making_pictures_round` pictures (4), and one making draws at most `making_pictures_max` (24); one of them is always left for the second picture. Each is there as soon as it is drawn. The next round begins from a picture the person points at, or anew.
- **On a key** the price stands in `draws.usd` before anything is drawn, and only the press on draw begins it: words alone never do. `draws.usd_second` is the price of the second picture, which keeping one brings with it.
- **A window looks at every picture** and says whether she can come alive from it. One that does not fit is shown with its reason and cannot be kept. When none of a round fits, she says what she does differently, and the next round's words have it.
- **The second picture** (eyes and mouth the other way round) is drawn as soon as one is kept. She cannot come alive without it.
- **Pictures of one's own** are kept with the others and go nowhere. Before one is kept, everything but the picture is taken out of its file (`makings/bare.py`): the place, the camera, the small copy, every text, and what stands behind its end. The points stay byte for byte, and so do the colour profile and, of a JPEG, how it is turned. Only a round begun from one sends it away, and she says so and waits for a second yes.
- **Undo** goes back one step of the person's, as often as they like. What was drawn stays; so does what a window found out about it.
- **Stop** ends what is under way at once and keeps what is there. A press on draw of which nothing came is as if it had not been.
- **The app closed in the middle** leaves a making that says what did not finish, and goes on.

Two things may be under way for one making and no more: she reads, and she draws (`makings/desk.py`). `making_changed` tells a window every change by its revision. The way is kept in order in `making_steps`: said, read, drawn with its words, chosen, taken back, and what it cost.

Tried on 2026-12-28 with 27 things people say, in English, Czech, German and Arabic, read by Claude Code on a plan, and nine whole openings after the questions were cut to two; the second look with eight more; the rule about sexual pictures with fourteen, eight of them ordinary things that have to go through. The first being drawn for real this way is a wolf (`docs/concepts/athenas/moulds/wolf.html`).

## Making one's own (the window)

While making is switched on, "Make your own" is the last seat of the row on Athena's page and in Settings (`lumen/making/seat.tsx`). It opens `#make`,
where nothing is kept before the first answer. After that whoever is being made is a project at `#p/<id>` and waits at
Home with what is to be done next. If nobody can draw here, the door says so in one sentence, with the way to Settings
and to a picture of one's own.

Five places on one line: Talk, Pictures, Alive, Day, Yours. Those that were reached can be pressed
(`lumen/making/Path.tsx`).

- **Talk.** One question over the line, answers as cards on it, and always a place for words. What is decided stands in
  one row, and a press changes it.
- **Pictures.** Each has its place from the start and says there what is tried. A press brings one large to the middle;
  Keep and More like this are only there. A picture nobody can come alive from says why and offers what helps, never Keep.
- **Alive.** The kept picture lies on the line while the second one is drawn; there is time for a name, kept on this
  computer until the end. Then its sparks fall, the eyes open in the dark, the line is struck, and the sparks gather
  around them, in 6 s (`waking.ts`). With less movement the picture goes dark and the eyes open. This happens by itself
  only if the second picture came during the visit, the window has the focus and nobody types; otherwise a button waits.
- **Day.** Day breaks, and the form for the day is kept or not.
- **Yours.** A name, one line, use now or keep for later.

The daemon has the state; the window draws what it says, never an older revision (`store.ts`), and does two things of
its own: it looks for eyes and mouth, and it writes the package. The light is borrowed: night at Alive, day at Day, the
person's own again at Yours and on leaving; nothing is saved (`light.ts`). Whoever was made is a guest on the stage and
is worn only after "Use now".

Flashes while somebody wakes, measured on filmed frames (more than three a second, share of ten degrees, limit 25 %):
wolf 11 %, face in lines 2 %, red 2 %, pale 19 %; saturated red 0 %.

Not tried: a screen reader, and dropping a file onto the page. In Arabic, Latin words inside one of her sentences stand in
reverse order (`meeting/page/Words.tsx`).

## Drawing her

Making an Athena draws tall pictures, 1024 by 1536, in rounds, and each later round begins from the picture the person chose, so she stays the same being: only what the words name changes.

- **Who draws** is the person's choice in Settings, `pictures_generator`: Codex on their ChatGPT plan, or their own OpenAI key. Leonardo draws elsewhere, but not here: it cannot begin from a picture that was kept. With none, the page says so and where to change it.
- **How long.** 24 to 83 s a picture through Codex. A round is drawn side by side (`pictures_at_once`, 4), so it takes about as long as its slowest picture, and each one is shown as it comes.
- **What it costs.** Nothing beside the plan's use with Codex. On an OpenAI key the most a round may cost is told before it is drawn (`price_of`: four pictures up to $0.24, or $0.50 begun from a picture, est.), and a round that could pass a limit is not begun.
- **Stop** ends every picture still being drawn within a moment. Those that came stay; on an OpenAI key those already asked for are counted, since OpenAI may bill them.
- **Her words** have a limit of their own, 4,000 characters (`PROMPT_MAX_MAKING`): the longest words of any mould are 2,176, and a person may add 300 on who she is and 1,000 on what is to be different.
- **Never** a real person, a known character or writing: said with every picture, whoever draws.

Drawing on an OpenAI key has not been tried for real: it is tested against the example answers of OpenAI's documentation.

## In the window

The window shows an Athena out of a package wherever it shows a built-in one: in the row of the first meeting, on
its stage, on her page, at home, in the small round window in the corner and in Settings, by night, dusk and day. She is
the window's one Athena then ([home](home.md), ADR 0116): the frame asks who can stand there. Everything asks `athenas/known.ts` by her id
and gets her name, her line, her place, her light and her sound; only that file knows whether the answer stands in the
tables of the built-in ones or follows from her manifest.

**What draws her.** A built-in form is a script of its own in `public/athenas/beings/<form>/`. A package is a picture
and numbers, and the app's own renderer in `public/athenas/matter/` draws her: `being.js` is the only door and names the
files, and embers are the only matter it knows (`athenas/matters.ts` says the same to the page, and a test holds the two
together). It finds up to 14,000 embers in her picture, gives them a relief to stand on, and moves them; what it read in
a picture is kept for her other lights, her other places and her films. Nothing of a package runs (ADR 0121). One that
brings a program, or names a matter this version does not have, waits for a later version: the default stands there, the
choice is kept, and a sentence says so. The files are plain scripts that need nothing of the app, for pages elsewhere.

All long work is a generator that `calmly` (`matter/numbers.js`) runs in steps of 6 ms with a turn for the page in
between, so nobody notices when somebody is made, looked at or changed.

**How somebody comes alive.** `athenas/alive.ts` is the window's door to `public/athenas/matter/making/`: `whyNotIn`
looks at each picture of a round, `packageOf` makes the package out of the picture that was kept and its second one. No
picture leaves the window for that. A picture nobody can live in has a reason, and none is an end:

| reason | what it means | what one can do |
|---|---|---|
| `bright`, `edge` | too little black; something runs over the edge | another round, or another picture of this one |
| `surface`, `sparse` | one lit surface or a net of light; too few embers | the same |
| `face` | no eyes, mouth and chin where a face has them | the same |
| `unread` | it cannot be opened as a picture | another file |
| `other`, `other_eyes` | the second picture shows somebody else, or no eyes | it is drawn once more, or another picture is kept |

The first five are `MakingWhyNot`, so the next round is drawn with them in mind (`lookedBody`). A picture without a
mouth is none of these: a mouth is put where a face has it. Wide, large and small pictures are taken as they come.

**Where she stands and how she lights the app** follows from `places` and `hues` by one rule for everybody
(`place.ts`, `light.ts`), read off the built-in ones, whose numbers were found by eye. She is as large as her whole head
asks for, on the stage and in the corner, so a muzzle does not make a wolf small and a lifted face does not make
anybody large. Asleep she is a heap of
embers on the line, by day of ash. Without `hues` the palette keeps its
own light. Without a form for the day she stands by day in a window of her night.

**When she cannot be had** (`shelf.ts`), Flock stands there and one sentence says why (`WhyNot.tsx`): she is not on
this computer, something about her is broken, she needs a later version, or the service does not answer. The choice
is never changed, and she comes back by herself. The one who is worn is remembered with her manifest, so the next
start has her light and her name before the service has answered. A service that is silent for 4 s, or a file that
takes longer than 8 s, counts as away, and both are still listened to.

**The row.** Up to eleven hang side by side. With more, the row becomes a lens (`meeting/seats/crowd.ts`): small
seats, the one under the hand large; where they would become too small, the row glides. All of them can be reached by
hand and by keyboard, also from right to left and with movement turned down.

**Her films.** The row shows the built-in ones waking in small films that were made beforehand. For a package the window makes
them itself (`athenas/films.ts`): once she is here, only while nobody touches anything, one light after another, and
the daemon keeps them (`PUT /athenas/{id}/films/{light}`). Until then a still of her picture hangs there. Many embers
are a haze when they are made small, so film and still give her light or ink until one knows her in her seat (`least` in
`seat.ts`, `public/athenas/matter/film.js`).

**A stranger's words** (name, line, who made her) are shown as text and never reach a model or a voice. What her mind is
told about how she looks is put together from our own lists (`seen.ts`), and she is called by name aloud only when the
person gave that name.

### Limits

- While a film is made, which happens only when nobody has touched the window for four seconds, two steps of it take
  50 to 70 ms: the browser reads the card for the first time, and hands the sheet to its encoder.
- Where the processor draws alone, no films are made and the stills stay.
- An Athena who brings a program of her own is not shown at all.

### Checked by

`athenas/*.test.ts` (who stands there and why, the numbers of a face, embers, eyes, mouth and every reason found in
simulated pictures, long work that gives the page its turn and can be given up, the file a package travels in, the light at every hue, no word of a stranger
towards a model, films only while nobody is there, nothing run and nothing fetched from outside),
`avatar/missing.test.tsx` (her page when she is missing, broken or cannot be shown yet), `meeting/stage/theatre.test.ts`
(a package on the stage, and one that breaks there), `meeting/seats/crowd.test.ts` and `Seats.test.tsx` (thirty in the
row, a name of forty wide signs, a name written like markup). All of them play the daemon; the packages are simulated.

## On this computer: the shelf

`src/athena/athenas/`; the shapes are in `contracts/athenas.py`. The daemon reads, checks, keeps, gives out and
removes them, reads the catalogue, and decides whose code may run.

| Route | Does |
|---|---|
| `GET /athenas` | the fourteen, then those added, the newest last; `removed`: those that can be had back |
| `POST /athenas/open` | reads and checks a file (at most 16 MB); answers an offer, installs nothing |
| `POST /athenas/offers/{offer}/take` | installs what was offered: the bytes that were checked |
| `DELETE /athenas/{id}`, `POST /athenas/{id}/restore` | takes one away; brings her back until Athena closes |
| `GET /athenas/{id}/files/{file}` | one file of hers, hashed once more as it goes |
| `PUT /athenas/{id}/films/{light}` | a film the window made of her for the row (WebP, 1728 x 2112, at most 4 MB) |
| `GET /athenas/{id}/package`, `POST /athenas/{id}/send` | her package; the same as a file in Downloads, with the address of the form that asks for it |
| `GET /catalogue`, `POST /catalogue/{id}/offer`, `GET /catalogue/{id}/picture` | the list, one of its Athenas as an offer, one of its pictures |

Every change is sent as `athenas_changed` on `/events`.

**What a stranger's file may hold.** `manifest.json` and `look.webp`, a picture and numbers, never a program.
The zip is read by hand and has to be gapless (`archive.py`), the picture box by box (`still.py`), the manifest
value by value into a new object, which is what lies on the disk afterwards (`manifest.py`). Any key that is not
known refuses the whole. Each refusal has a sentence of its own (`codes/athenas.py`, `athenas.refused.*`).
A zip packed again by another program may be refused; one saved by Athena never is.

**Whose code may run.** Only a package whose `signature.json` was made by a key in `PINNED` (`trust.py`), over
exactly its files. `PINNED` is empty until the owner has made a key, so nothing with a program is taken yet.
`scripts/athenas/sign.py` makes the key into a file outside every repository, signs a folder, checks a package
and writes the catalogue's list; it never prints the secret. When a file of one here changes, no file of hers is
given out and her card says `broken`.

**On this computer.** `<data>/athenas/<id>/` holds her files, her films and `kept.json` (how she came, when, in
which project she was made; that never travels). She appears by one rename; whatever an interruption leaves is
cleared at the first use after the next start. One made here is not replaced by a file from outside, and a
signed one not by an unsigned one.

**The form in the look** may be her id. It can be chosen only while she is here and whole; it is read back even
when she is gone.

**The catalogue.** Its address (`ADDRESS` in `catalogue.py`) is empty until the owner opens it; until then the
list is the one in `src/athena/athenas/shipped/`, which has no entries. The list is signed and carries a number
that may only grow. What each fault leads to stands at the head of `catalogue.py`. A withdrawn Athena is not
installed any more; one already here is marked and stays, and one with a program stops being drawn. What it cannot
tell: whoever holds the address can go on showing the last list there was.

**No word of a stranger reaches a model.** Her name, her line and her maker are shown to the person and stand in
no prompt; `tests/test_athenas_prompts.py` collects what a turn, the meeting and a report ask, and names the only
three modules that know the shelf.

### Checked by

- `tests/test_athenas_package.py`: a good package, more than a hundred hostile ones with the sentence for each,
  3,000 spoiled files with a fixed seed and 3,000 with a free one, each answered in under a second.
- `tests/test_athenas_signed.py`, `test_athenas_sign.py`: signatures that do not hold, files changed on the disk,
  the owner's script from a new key to an Athena that is given out.
- `tests/test_athenas_store.py`: an end at every step of coming, replacing, going and filming, and a failing disk.
- `tests/test_athenas_catalogue.py`, `test_athenas_routes.py`: every fault of the list and its files; the shapes,
  the limits and the look over HTTP.

The keys, packages and catalogues in these tests are made by the tests. No real key, no real catalogue and no
real address exists yet.

## On the web

A website with a page for every Athena, a form for sending one in and a read-only check of what was sent exist on the
branch the work was done on. They are not here: neither the app nor the website is released, and both come after that.
Its first entry, the wolf `x-3bd849071546`, is unsigned and stands in no app, because no signing key exists.
