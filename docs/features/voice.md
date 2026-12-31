# Voice - talk to Athena, and have her words read out

Built 2026-12-21 (the daemon) and 2026-12-22 (the main window: hold to talk in the dock, her replies read
out). Settings' Voice rows in Lumen choose both sides, download and remove, the voice and the pace
([lumen-settings.md](lumen-settings.md)). Decisions: [ADR 0069](../adr/0069-a-voice-hears-and-reads-and-never-writes.md)
and [ADR 0096](../adr/0096-the-voice-front-end-holds-to-talk-in-the-dock-and-reads-her-words-from-one-store.md).

## What it does

Athena can hear the person and read her answers out. Her engine writes every word; a voice only turns
speech into text and text into speech. Hearing and speaking are chosen apart, and both start off.

| Choice | Where the sound goes | What it needs |
|---|---|---|
| Off | nowhere | - |
| On this computer | nowhere: the programs run here | a download the person asks for: 149 MB to hear, about 357 MB to speak |
| ChatGPT | to OpenAI, on the person's ChatGPT plan | the Codex program, signed in with ChatGPT |

A side that cannot run says why and how to fix it. Athena never moves a side to another choice. With
local-only on, ChatGPT is refused for both, and a live voice ends as it is switched on.

**If OpenAI's voice stops working.** It rests on methods OpenAI calls experimental and does not document, so
an update can end it. The person then sees: "ChatGPT's voice did not start. OpenAI may have changed it or
switched it off for your plan. The voice on this computer does not depend on it: you can choose it in
Settings." The side reads `broken` with that reason until a session opens again. Text chat is not affected.
Tested against Codex's real answers to an unknown method and to a refused start, and a start that is never
answered (`test_a_voice_that_no_longer_starts_says_so_and_points_to_the_other`).

## How it works

`src/athena/voice/`; the shapes and a session's protocol are in `contracts/engines.py` under "voice".

| Route | Does |
|---|---|
| `GET /voice`, `POST /settings/voice` | what is chosen, its state, the voices and the pace |
| `POST /voice/install` `{side, size_mb}`, `DELETE ?side=` | downloads one side, cancels, or removes it |
| `POST /voice/hear`, `POST /voice/say` | one recording to text, one line to a WAV, on this computer |
| `POST /voice/session`, `DELETE /voice/session/{id}`, `POST .../say` | a ChatGPT session and its lines |
| `POST /voice/session/{id}/finish` | the person has finished speaking: `heard` follows, with everything said |
| `GET /voice/live`, `POST DELETE /voice/live/install`, `GET /voice/live/{part}/{name}` | the files a window hears and speaks with by itself in [the first meeting](first-meeting.md): how they stand, their download, one file (ADR 0112) |

Every change is sent as `voice` on `/events`; a session's moments as `voice_session`.

- **Choice and state** (`part.py`, `settings.py`). Four settings rows hold the choice. The state is read each
  time: the files' hashes and a trial start (kept until a file changes), or `codex login status` (kept for
  15 s).
- **The tone writes the same rows** (`tone.py`, ADR 0096). The setup's talking and hearing
  (`POST /settings/tone`) are these four rows read another way, not a copy: [settings](settings.md) says how
  they map. A change made there passes the same refusals (`Voice.refuse`) and is told and settled the same
  way (`Voice.settled`).
- **ChatGPT** (`codex_realtime.py`). One `codex app-server` serves both sides. The window makes the WebRTC
  connection; the daemon passes its offer on and reads the transcript. A thread is given no tool, and Codex's
  own log is kept in a folder deleted with the program.
- **Said against written** (`exact.py`). The transcript spells numbers out, so they are read back to digits
  first: "four hundred twelve euros and fifty cents" is "€412.50". A reading it does not know, such as "three
  quarters" for "3/4", counts as different.
- **On this computer** (`whisper.py`, `kokoro.py`, `children.py`). A program runs for one recording or one
  line and ends. Silence and a steady hum never reach Whisper, which writes words for them (" you" for
  silence, "1,5%, 1,5%" for a hiss). `heard: false` comes with `sound`: false for silence, true for a sound
  with no words. Speaking is English only.
- **Downloads** (`install.py`, pins in `manifest.py`). See decision 9 of the ADR. `size_mb` must be the size
  `GET /voice` showed.
- **Her spoken line** (`spoken.py`, voicelines). While speaking is on, a chat turn the person asked has one
  more section in her instructions, `## Said aloud`, worded by the talking tone: how much (`detail`: the gist
  in one sentence, one to three short sentences, or everything that matters) and how (`delivery`: plain,
  friendly or warm). She writes the line after her reply between `<spoken>` and `</spoken>`; the turn takes
  it out of her words as they stream (a tag broken across deltas included), so it is never shown, stored or
  kept in her memory as text, and sends it once as `spoken` (`SpokenEvent`) before `done`. A sentence of it
  holding a draft or a quoted message, code, an address or anything like a key is dropped whole, and the
  line is cut at a sentence by `SPOKEN_MAX` (600 characters, about 31 s of speech, est. from the 63 s
  measured for 1,200). Speaking off adds nothing: her instructions are exactly what they were. A stage's
  turn and a turn a connected app asked for never ask for one. The scripted engine writes one
  too, starting "Simulated." ("محاكاة." under Arabic), as long as the frame's detail asks; after a call it
  says the whole reply, the words before the call included.

### What a window has to do

- Show "listening" only once its connection is up. Words spoken earlier are lost: in one run the session took
  9.3 s to connect, and only the end of the sentence was heard.
- Hold the `voice_session` events that come before `POST /voice/session` has answered: they may be its own.
- Never play a `hear` session's sound. When the person lets go, send `finish` and go on sending silence until
  `heard` comes. A pause does not end the session; `DELETE` cancels it, and nothing heard is told.
- A session that breaks off can tell `heard` and then `ended` with a reason: keep the words, and show the reason.
- For `speak`, send a silent track that a source feeds. A track with no source sends nothing, and the voice
  never starts (measured).
- At `exact: false`, stop the sound at once and show the line as text. Start a new session for the next
  line. The words already heard were heard: this is a warning, not a filter.
- Send long answers to `POST /voice/say` a sentence or two at a time: 1,200 characters took 49 s and 66 s to
  make 63 s of speech (measured, one run each, computer in use).

## In the main window

The dock in Lumen ([lumen](lumen.md)) is where the person talks; her replies are read where they show.

- **Hold to talk.** The microphone in the question box, or the hold key alone (Right Ctrl until the tone
  changes it, held 150 ms; with another key it is a shortcut). While held: a level meter and the seconds.
  On letting go her words are written down and put in the question box after what is typed, never sent.
  Escape cancels. A hold under 0.3 s is not sent ("keep it held"); 60 s is the most.
- **In Think lab talking goes further.** "Show me the money" moves the design's map at once, and other heard words go to her after
  two seconds while her voice is on ([think-lab](think-lab.md#where-to-in-words)). Everywhere else they wait to be sent.
  Her answers there that lead over the map are read out whole, sentence by sentence, and the map moves with them.
- **What it says instead.** Off: the key does nothing, and the microphone says where to choose. Not
  downloaded: the size, and Download for the person to press (then the progress). The daemon's refusal in
  its own words, and the window's for a microphone that was not allowed, is missing or is busy.
- **Her replies read out** while speaking is on and ready: as each reply settles (a turn, or a line of hers
  in the setup or a stage), in lines of a sentence or two. What is heard is her **spoken line** when the reply
  has one (her turn's `spoken`, or a line of the window's own with its voice line, `voice/lines.ts`), and
  her text stays whole on screen; the bubble says "Said in short", with the line whole as its tooltip. A
  reply without one is read as before, the fallback: as much of the text as the tone's detail says, with
  quotes, drafts, code, addresses and anything shaped like a key held back and marked "Part on screen
  only". A spoken line passes the same hold-back. Stop and Read again sit on the reply; Read again says
  the spoken line again. One voice at a time: a new reply, a sample, or holding to talk stops her.
- **On the ChatGPT plan**, the dock shows Conversation, off at each start. Turning it on says what it costs
  (no added price; it counts toward the plan's voice use; the voice and her words go to OpenAI). Until then
  nothing is sent. While on, holding to talk opens a `hear` session and her replies are read through a
  `speak` session, as "What a window has to do" says.
- **Her lines from the catalog** are a text and a voice line (`line(key)` gives both). The voice line is
  worded when it is said, by the tone she keeps then: a stage's first line shows before her settings
  arrive. The setup speaks
  the voice line of every line she says; so does the build-up for its own lines, and Settings' sample is a
  voice line in the tone's delivery. A line given as a string is read as before.
- **The setup and Settings** read and write the same choice (`lib/api.ts`'s voice calls); the setup's tone
  step is these four rows.
- **The platforms.** The microphone is asked for by the platform the first time the person holds to talk,
  never before. macOS needs the usage string in `apps/desktop/src-tauri/Info.plist`; WebView2 on Windows asks
  with its own prompt and keeps the answer. No Tauri permission is involved: the window's own microphone is
  the webview's.
- **In the first meeting** the microphone may stay open, seen by its dot, and what it hears never leaves the window and
  never signs (ADR 0114). Her lines there are recordings the app ships. Holding to talk is as it was everywhere else.
- **Holding her** in the corner of a page is holding the microphone: the same hold, the same field, nothing sent
  ([her corner](home.md#her-corner-on-every-other-page)). While a reply is read out, her lips and the line there move with a
  copy of its sound, which stays in the window.
- **[Her small window](her-window.md)** hears while its shortcut or its microphone is held. **Not yet:** her replies there are
  not read out.
- With replies in the Corner, the corner has Stop while she reads and Read again after, as the floating
  reply and the header's island do.

Code: `apps/desktop/src/lumen/voice/` (`status.ts` the one store, read by Settings' Voice too; a read in
flight is shared, and a failed read keeps the last status with why beside it; `hold.ts` and `holdkey.ts` the hold,
`recorder.ts` and `wav.ts` the recording, `readout.ts` and `player.ts` the reading, `lines.ts` her voice
lines from the catalog, `realtime.ts` and
`conversation.ts` ChatGPT, `Mic.tsx` and `voice.css`). Words: `voice.*` in `lumen/locale/en.voice.ts`.

## Decisions

**Her voice lines are her own, shorter than her text** (22 December 2026, the owner: "voice words are always
shorter and have more direct nature than text"). What she says aloud is never her text cut short: it is a
line of its own, written to be heard, worded by the talking tone as her text is by the writing tone.

- **Her replies.** The model writes the spoken line in the same call, after her reply, rather than in a
  second call: no added cost or wait, and the line is written knowing the whole reply. A tag in her words,
  not a tool, so every engine can write it, the CLI engines with their own tools off included. The window
  speaks it when there is one and reads the text as before when there is none (a model that did not write
  one, a reply that stopped, a reloaded reply: the line is for the moment she says it and is not kept).
- **What is never in it is enforced, not only asked.** Her instructions say a draft, a quote, code, an
  address or a key is never in it; the daemon drops any sentence that still holds one, with a shorter
  quotation (24 characters) than the text's readout allows (60), and the window holds the line to the
  text's rules once more.
- **The bubble marks that the spoken line was said, not which part.** No words of the text are lit as
  read: the spoken line is not a part of the text, so marking a part would claim words were said that
  were not, and the text stays whole and still while she speaks. The mark ("Said in short") holds the line
  whole as its tooltip and its accessible name, to check what was heard against what is written. The
  setup's panel shows her words without her name row, and so without the mark, as it shows no reading
  controls: its voice lines are fixed, written beside their text in the catalog, and the person is
  answering a question there, not reading a reply.
- **Language.** The spoken line is in her language, as her text is; the voice on this computer speaks
  English only and skips a line in another alphabet, marked "Not read aloud", as it did before.
- **Her lines in the window** are written in the catalog beside their text (`key.say`, `lumen/voice/lines.ts`),
  one voice line written for "short" with its point first, so the gist is its first sentence; a longer
  `.say.full` only where the text holds more, and `.say.plain` or `.say.warm` only where warmth changes the
  words (greetings, the end of a phase, Settings' sample). Variants for all nine pairs on every line would be
  hundreds of lines in each language for differences no one hears. The setup's are in
  [the setup](lumen-setup.md#decisions).
- **Elsewhere in the window.** The build-up's own lines (the end, deciding the rest, reopening a question,
  why it asks, what it reads) have voice lines. Its acknowledgements are already a few words ("{name}.
  Noted.") or carry the daemon's words (why she chose an answer, a locked option's reason, a scan read), and
  Develop's lines that carry the daemon's words (the outcome, why she suggests a path, the three paths
  compared) keep the readout, which reads them as before. Develop's own lines have voice lines (the
  differences track, 22 December 2026): what she would forget ("I'd forget … The rest stays on this
  computer."), that nothing is, a path already signed, and the three signatures done ("Archived. Its
  access has ended."), the project's name left to the screen.
  Settings' sample says its voice line in the tone's delivery, whole whatever the detail, in English as
  before; the setup's tone samples are voice lines already, never shown, and play as they did.

## Measured

On one computer (Windows on ARM64), codex-cli 0.177.4, 2026-12-21, with `scripts/voice_seam.py`. Counts are
small.

| What | Seen |
|---|---|
| Lines that hold an instruction or a question | 11 of 12 read as written; 1 obeyed, and reported `exact: false` |
| Lines with amounts, dates, times, an address | 8 readings of 7 lines, all said right. All 8 are exact under the comparison as it is now, which was written from them, so this is no measure of false alarms |
| First sound after a line is given | 1.2 to 1.9 s |
| `said` after the last sound | 0.9 to 2.0 s |
| Opening a session | usually 2.5 to 4.1 s; 5 to 11 s in five sessions |
| A request to do something | passed on to its thread every time (3 of 3, then 4 of 4 in two runs), interrupted each time |
| Every word heard, the key let go as the last word ends | 5 of 5: a short pause, a 3 s pause, a request with a pause in it, and "Yes" twice |
| `heard` after the key is let go | 2.6 to 3.1 s |

## Verified by

- `tests/test_spoken.py`: speaking off leaves her instructions exactly as they were; speaking on adds one
  section worded by each of the nine detail and delivery pairs, and nothing else moves; the line is taken
  out of her words wherever a delta breaks the tag, never stored, and sent once just before `done`; no line,
  no event; a key, an address, code, a draft and a quote never reach it, and a line of nothing else is not
  sent; markdown flattened and the cap kept at a sentence; an app's turn never asks; the scripted engine's
  line is labelled Simulated (in Arabic under Arabic), as long as each detail asks, and after a call says
  the whole reply with its label once.

- `tests/test_voice_realtime.py`: the daemon's routes with a stand-in `codex` program that runs as a real child
  process and plays back captured answers (`tests/voice_codex_fake.py`): order, one line at a time, `heard` then
  `ended`, `exact`, a thread that tries to run something, the locked-down start, every way it can stop working,
  local-only, the idle end, the process tree, and that no word is kept.
- `tests/test_voice_exact.py`: said against written, from the live transcripts.
- `tests/test_voice_device.py`, `tests/test_voice_install.py`, `tests/test_voice_settings.py`.
- `scripts/voice_seam.py chatgpt|device|lines` (live; not in the gates).
- `tests/test_settings_tone.py`: the tone reads and writes the voice's rows, once; speaking on keeps its
  engine; a voice chosen while speaking is off waits; a change through the tone is told and ends what was
  live; local-only refuses ChatGPT there too.
- `apps/desktop/src/lumen/voice/voice.test.tsx`: the WAV (16 kHz, mono, 16-bit, cut at 60 s); what of a reply
  may be heard; her turn's spoken line said while her text shows whole, "Said in short" with the line as
  its tooltip, Read again, and her text read as the fallback without one; a spoken line held to the
  text's rules; hold to talk by key and by the microphone, words in the box and never sent, a shortcut,
  Escape, too short, nothing heard, a sound with no words, a refusal, a microphone not allowed, off, not
  downloaded and its download; her reply read line by line, Read again from memory, Stop, a new sound and a
  hold stopping her, nothing read while speaking is off or before conversation is on; Stop and Read again in
  the Corner; one sound at a time;
  conversation's consent and cost, a `hear` session (early notes held, silence after letting go, the words),
  a session that fails.
- `apps/desktop/src/lumen/voice/lines.test.ts`: every voice line in the catalog beside its text, never
  longer, with no bracket, symbol, list or figure, filling only its text's slots, with its Arabic; a full
  variant or delivery variants, never both; gist, short, full, plain and warm each pick their line; the
  build-up's lines and Settings' sample have theirs; the sample in the tone's delivery and in English.
- `apps/desktop/src/lumen/develop/develop.test.tsx`: Develop's "What exactly would you forget?" and a
  signature done each say their voice line while the text shows whole (the differences track).
- Driven in Chromium at 1366 × 768 and 1280 × 720 with speaking on (voicelines, 22 December 2026), against
  the daemon's own routes with a stand-in for Kokoro and the audio player stubbed, every line asked of
  `POST /voice/say` recorded against the words shown: on Use, her scripted reply's spoken line said once,
  as many sentences as gist, short and full ask, her text shown whole, "Said in short" in the bubble with
  the line as its tooltip, on a line of its own when it does not fit beside her name (it ran under the
  bubble's close before, and now wraps); in the setup, the voice lines below. Nothing under 12 px, nothing
  cut or outside the window, 0 console errors from the app, 0 requests beyond loopback (the only other
  console lines are the browser's own for the daemon's 404 on `/spaces/{id}/workspace`, a project not built
  up from a sentence). 128 of 128 checks.
- Driven in Chromium at 1280 × 720, 1366 × 768, 1440 × 900 and 1920 × 1080 against the daemon's own routes,
  with stand-ins for Whisper, Kokoro, the downloads and ChatGPT's session, and a fake microphone playing a
  recorded voice-like sound: off, not downloaded, downloading, listening (the meter moving), writing it
  down, the words in the box and nothing sent, the microphone held, Escape, too short, no words, refused,
  her reply read in the chosen voice and pace, Read again from memory, Stop, a hold stopping her,
  conversation's cost and a session refused, and the setup's tone step storing talking, the voice and
  hearing in the voice once. No text under 12 px, nothing clipped, outside the window or overlapping, no
  request beyond loopback; the console's only errors were loopback refusals (the stand-in refusing a
  ChatGPT session, and the setup's WhatsApp import, which this branch does not serve).
