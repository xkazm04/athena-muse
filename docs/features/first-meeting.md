# The first meeting - Athena's first run

Built 2026-12-27 (round 3 of the first run; rounds 1 and 2 were prototypes outside this repository). Decisions: ADRs
0108 to 0114. It takes the place of [the setup](lumen-setup.md) as the first run; the setup stays, by hand.

## What it does

With no engine Athena can run, and unless the person chose to go on without one, the app opens at `#meet`. Settings'
"Show the welcome again" opens it too, and what is set stays until it is answered anew. She has the window for herself: a line
across it, above it her, below it the person. The window's first picture is that line already, in the light the person has.

- **She speaks, and one touch begins it.** Until then the window is quiet. Her words stand on the page while they are
  heard, and the cards for an answer hang from the line on the word that names them. Everything can be said, typed,
  touched or done with keys, in any mixture, and she can be spoken over at any time. What the person says or types stands
  at the line too, in their colour, until she has taken it. Nobody has to hurry: into a long silence she says so, at most
  twice, and offers only what the question allows.
- **The cards speak the language of the line.** On each stands the line in small: what she does is above it, in her colour,
  and what the person does is below it, in theirs. Speaking is a wave, writing is dashes, and what nobody has decided is a
  dashed line. A card for a wish carries the picture that rises beside her when it is taken.
- **One question at a time.** May she listen, a name, what is on their mind, then what she thinks with: a plan, a key, a model on
  this computer, or, where there is a service for it, [an invitation](trial.md). After the first
  message come six short ones: her voice (five, by ear), her light (night, dusk, day, or by the clock), her form (ten,
  all at once, by eye), how she puts things (a point between plain and kind, short and full, heard as an example that
  changes with it), what she does when she thinks they are wrong, and how the two talk from tomorrow. Then, if they like,
  a twin.
- **She is a script until a model has answered, and says so.** The first thing her engine ever does is to think about what
  the person said is on their mind. All of it lies on a paper before it goes: the words, what goes with them, to whom,
  what comes back and where that is kept, what it costs, and that later words to her go there too. The place to sign is
  the line: their name waits on it in dashes, and is lit by a line drawn over it, by Enter or the pen held down, or by
  typing it. Never by voice.
- **She answers what is asked about the screen, at the place where it is asked.** "What if I don't sign?", "Is that a
  contract?", "Can I use Gemini?", "What do they do with it?": the answers are written beforehand, need no engine, and
  are not the same at the paper as at her voice.
- **She works while they talk.** Once the first message is signed and her question answered, she starts on what is on their
  mind. In the corner stands its picture, as much of it lit as is done, with what she is at. It can be opened at any
  time, and nothing of the meeting waits for it.
- **What she has no line for goes to that engine** and stands there with its name and time ("Written by Claude just now,
  in 2.7 s"). A long thought does not hold the meeting up: she brings it when it is there.
- **Nobody is taken to have chosen what they did not choose.** When she only thinks she heard a card, that card stands out,
  she says what it means and asks "That one?".
- **Her blueprint is behind it.** Each part of her has a wire, dashed while it is open and lit once it is decided. `B`
  brings it to the front, and a part can be changed there.
- **Everything but the engine can be put off, or left to her**, and a "Why?" stands beside every question. What is left to
  her stays as the settings have it. What was put off is brought up once at the end; what stays open waits in Settings.
- **The end shows work, not settings:** what she made meanwhile opens as a page of its own, headed by their words, and she
  becomes the mark on its line. When she needs something from them first, she asks it here; when she is still at it, they
  can come and look; when it went wrong, the page says why and offers to try again.

### Ways out

The button at the top is "Set up by hand" until an engine works, and leads to the setup's plain pages. After that it is
"Skip the rest": it leads home, with what is on their mind in the field there. "Skip the rest", said or typed at one of the
short questions, leaves what is open to her, and the meeting ends as it always does. A window that is closed in the middle
opens the meeting again at the next start, where it was and with the microphone closed, unless it opens on a page of its
own. Somebody she has met is not greeted a second time on the plain pages.

### Her form

One step shows all fourteen forms in one row: Flock (the one she has until another is chosen), Glass, Narrator, Sky, Stone,
Eclipse, Breath, Battoulah, Paper, Constellation, Frost, Ridge, Ink and First Athena, each in the light the person has chosen. The hand over one, or
its name said, brings her to the stage in that form; "This one", a second touch, Enter or a yes keeps it. The row moves,
one form at a time and only where the hand is; with less movement asked for, it is still. The same choice is on her
own page, `#avatar`, and in Settings, Look.

A form is data: three entries in `meeting/forms.ts`, its id in `AthenaForm` (`contracts/settings.py`), its places in
`stage/places.ts`, its three films, and a row in `scripts/athenas/films.mjs`. Taking one out is taking these out. A setting
that names a form this version does not have reads as Flock.

### Her light

The light chosen here is the light of the whole app: every place wears it, by hand or by the clock (ADR 0108). A page
whose own look names a palette keeps its own. The button at the top changes it at once and for good.

### What it stores

An answer is kept the moment it is given, where it always was: the engine, the limit, the voice, the look, the tone, the
twin. New settings are her form and "light by the clock" (ADR 0109) and what she calls the person (ADR 0110). When the
daemon does not take one, the reason stands on the page and the part stays open. How far the meeting came, what was put off
and what is on their mind stay in the window's storage until it is over; then it is emptied. The page of the wish is made
once, also when the window closes in that moment. If another wish is told while she works on the first one, that page is
stopped and thrown away before the new one is made.

### What goes where

| What | Where it goes |
|---|---|
| The sound of the microphone | Nowhere. It is heard inside the window and not kept. |
| The words of an answer | Nowhere, unless they are a question for her engine. |
| The first message | To the engine, when it is signed: the words on the paper and one fixed instruction. No name. |
| A question for her mind | To the same engine: the words, the name they gave, and an account of the meeting so far. |
| Her engine's first thought | It stays in the window until the end, and then with the page of the wish. Later answers are not kept. |
| What is on their mind, while she works on it | To the same engine, as any need does. The paper says so before it is signed ("From then on"). |
| Messages pasted for the twin | Read once by the engine, then kept here, with the twin. One that is taken out is erased. |
| The last sent messages of a connected account | Shown to the person first; nothing is read or stored before their yes. Then the engine reads them once: their own words, to whom, the subject and the date. The twin keeps how the last ones begin. |
| An invitation | Taken on a page in the browser, or by a code. The pass that comes rests sealed on this computer. What is said on it goes through our service to Anthropic; the paper says so ([the free trial](trial.md)). |
| A key | Into the daemon's own store on this computer. It is never shown again, and goes to its company only. |
| Her recorded voice, her ears | Files on this computer. Her ears (88 MB) and her quick voice (99 MB) are downloaded only after a yes to a card that names the size of both. |

A twin that works already is left alone: the question is not asked again.

## How it works

`apps/desktop/src/lumen/meeting/`, about 44,000 lines with their tests, in parts that know each other by `types.ts` and
`view.ts`:

- `talk/` is the conversation: which question is next (`walk.ts`), a question and its cards (`ask.ts`), what a sentence
  leads to (`hear.ts`), which line answers a question at which place (`answers.ts`), her words and what is left of them
  when she is spoken over (`speak.ts`), her thoughts (`mind.ts`), the work she does meanwhile (`work.ts`), the signature
  (`signature.ts`). It has no window and no React; `testing/room.ts` plays whole meetings in a moment.
- `steps/` has one file for each group of questions. `kept.ts` holds their order and what the meeting remembers.
- `understand/` decides what a sentence means, without a model, in English and Arabic. No meaning signs. Any doubt is
  settled the same way: she asks.
- `live/` is her voice and her ears (ADRs 0114, 0112): recorded lines, the quick voice, finding speech, whose turn it
  is, writing it down. The models run in three workers.
- `stage/` draws her: the fourteen beings (`public/athenas/beings`, approved in `docs/concepts/athenas`), the line, the
  wires, the name's relief, and the daybreak when the light changes. WebGL 2; without a graphics card it is softer. It
  knows no page: any canvas will do, also a small round one, any picture can rise out of its lines, and her lips move to a
  voice of which only the sound is known. [Home and her corner](home.md) stand on it too.
- `page/` is the React around it. `Score.tsx` draws the line in small on a card, `engraved.ts` cuts the picture of a wish
  from the same heights as the large one, and `work.ts` lets the page of the wish begin and tells how far it is. `seats/`
  and `Seats.tsx` are the row of forms.

`main/firstRun.ts` decides when it opens. `service/first.ts` draws the first picture from what the window remembers of the
light, before the daemon has answered.

The daemon side: `POST /engines/{id}/probe` takes the person's own words (`text`), `POST /meeting/ask` answers a question,
`/voice/live` keeps the files a window hears with, `/settings/person` keeps the name, `/settings/look` the form and the
clock, `POST /twins/{id}/paste` takes messages without an account, and `GET /sent-messages` shows the last sent ones. Its
sentences come as codes, so the meeting is whole in Arabic.

Her lines are `meet.line.*` in `locale/en.meeting.ts`. A `^` before a word marks where something appears. After a change:

```
python scripts/meeting_voice.py status      # which lines have to be recorded again
python scripts/meeting_voice.py make        # records them in five voices (needs the voice model, see the script)
python scripts/meeting_voice.py check       # a recogniser listens to every clip
```

A change that should not be seen is held against pictures: `node scripts/meeting_same.mjs keep <folder>` before it and
`compare <folder>` after it take every step by night, dusk and day at 1440x900 and 1280x720, and 1280x720 once in Arabic, with
the page's time and chance held still, and name each picture in which a point has moved.

After a change to a being, `node scripts/athenas/films.mjs <form>` makes its three films anew.

Two benches in `apps/desktop/bench/` stay with the code. `meeting-stage.html` shows the stage by itself, in every form,
light and place. `meeting-live/turns.mjs` lets two made-up people talk with her and measures whose turn it is; it takes
about seven minutes, and belongs to every change of when she waits, answers or stops.

Under Arabic she writes every line and is silent, and her ears are not offered: both know English only.

To try it: `pnpm -C apps/desktop app:empty`, or `app:empty:browser` beside an open app ([dev modes](dev-modes.md)).

## Verified

On 2026-12-27, on one Windows computer (ARM64), in Edge 159 without a window: the version of the engine that the app's own
window had there too.

- **The conversation, without a window** (`talk/`, `steps/`, `testing/room.ts`): whole meetings from the first touch to the
  end, by hand, by typed and by spoken words. Every one of these tests also fails when the page shows other words than she
  is saying.
- **What a sentence means** (`understand/`): 2,745 different sentences in English and Arabic, put to her at one question or
  several; in 1,715 of the 3,682 rows nothing may be chosen by it. Before the last 129 rows were added, 2,260 recordings of
  made-up voices were read, plain and with a Slavic accent, in a quiet and in a noisy room: 1,967 were understood, 286 were
  not, and 7 were understood wrongly.
- **A finished build, served the way the installed app serves its files:** one unbroken meeting by hand, from the first
  second on an empty computer to the page of the wish, with a twin from three pasted messages, and one by voice, in just
  under four minutes. There a made-up person said 20 sentences, with her own voice coming back into the microphone at 0.3 of
  its loudness, and all were understood; she answered 0.4 to 1.6 s after each (2.6 s where a new form came first). By hand
  were only the first touch, the yes to the microphone and the signature: a spoken "yes" at the paper signed nothing. In a
  run before that, one sentence in 16 was written down wrongly ("Say it straight" as "Say it's strange"); she thought about
  it aloud and asked again.
- **The page**, from the dev server: every step by mouse, by keys alone and with less movement, at 1280 × 720 and
  1920 × 1080, in the three lights and in Arabic; every form awake in every light; taken up again at each of its fourteen
  places; every way out, and the next start after it; with a microphone that is refused, missing or busy, an engine that is
  signed out, a limit that is reached, and a daemon that refuses to keep an answer. On a square and on a tall screen
  (1280 × 1024, 1440 × 2200) three of its questions.
- **The first picture:** the waiting line and the line she draws are equally bright in all three lights, and from the second
  start on no other light flashes up before it.
- **Hearing** (`bench/meeting-live`): of 98 whole sentences half were answered within 0.48 s after their end, 80 within
  0.7 s, the slowest after 1.54 s; on a computer slowed down on purpose it was 1.1 to 2.8 s. Spoken over, she stopped 12
  times of 12, after 0.4 s (0.74 s with her own voice in the microphone, 1.3 s on the slow computer). A nod ("mm-hm") did
  not stop her, 8 times of 8. With her own voice coming back at 0.3 of its loudness she never answered herself in 40 lines.
- **On a real engine** (Claude through Claude Code, `sonnet`, with made-up content; 17 calls in all): the first thought
  after 2.6 s, answers after 2.1 to 3.1 s, and a twin's reading of four pasted messages after 10.4 s: five habits, each with
  words that stand in those messages. Then a whole meeting by hand with a trip to Japan: its page, three parts made for what
  the person had answered, was ready 17.6 s after that answer, long before the short questions were over (114 s). That
  meeting took eight calls, est. $0.12. Her voice did not break off once in 150 s beside that work, and after the first
  second no picture on the screen came more than 0.12 s after the one before.
- **Her recordings:** 1,421 clips, each line word for word as the catalog has it (`recorded.test.ts`). Of the 1,212
  that a recogniser listened to at first it wrote down 1,118 exactly as they stand; the others differ in spelling
  ("alright", "10 o'clock") or in a word that sounds the same. Of the 115 that were added last, 110.
- **The files of her ears:** each address, size and hash compared with what its host says, without downloading them.

## Open

- **A real person.** Nobody has spoken to her with a voice of their own, nobody has judged her voices by ear for this, and no
  native speaker has read the Arabic.
- **The app's own window**, and the installed app: not opened. Nor a weaker graphics card, a computer on its battery, or
  another browser.
- **Which forms stay.** All fourteen are offered until the owner cuts some.
- **Memory.** Hearing and the quick voice together take about 2 GB while the meeting is open (0.8 GB in the window, 1.15 GB on
  the graphics card; 2.4 GB for a moment while they load). A computer that reports less
  than 8 GB is therefore offered her ears alone, and says the recorded lines; that limit is a guess nobody has tried.
- **The size.** The app grows by about 81 MB: the beings and their films 48.7 MB, her recordings and how words are spoken
  32.5 MB.
