# 0096 - The voice front end: hold to talk in the dock, her words read out, one store of what is chosen

Status: accepted
Date: 2026-12-22

## Context

ADR 0069 built the daemon's side of the voice: hearing and speaking chosen apart, both off at first, on
this computer (Whisper hears, Kokoro speaks) or on the person's ChatGPT plan through Codex, and a voice
that never writes a word. No window used it. The owner put "voice on this computer" in the Lumen port's
scope (hold to talk, models downloaded only when asked, with the size stated).

Two copies of the same choice were waiting to meet. The setup's tone (ADR 0082, ADR 0090) kept talking
and hearing in rows of its own, behind one seam (`tone.voice_of`, `tone.set_voice`) meant to point at the
voice once it merged, and the setup reached the voice through an adapter (`lumen/setup/voice.ts`) written
before the voice's routes were on its branch. The prototype's tone step asks how she talks and how she
hears the person, with a hold-to-talk key; its dock shows nothing of either.

## Decision

1. **What is chosen is stored once, in the voice.** Whether she speaks, in which voice, at what pace, and
   what hears the person are the voice's four rows (`voice_speak`, `voice_name`, `voice_rate`, `voice_hear`).
   The tone reads and writes them through its seam: talking `text` is speaking `off`, `summaries` and
   `talk` keep a speaking side that is on as it is, else turn on `on_device`; the speed is the rate over
   100; hearing `whisper`, `system`, `type` are `on_device`, `chatgpt`, `off`. The tone keeps only what the
   voice has no setting for: how much of a reply is read (`detail`), her delivery, the hold key, and which
   of `summaries` and `talk` was chosen while speaking is on. The tone's `voice` is the voice's own id
   (`af_heart`), as the contract says; ADR 0090's short spelling (`heart`) is still taken on a write. A
   voice named while speaking is off is kept for when it is on again. The tone's earlier rows for the voice,
   the speed and hearing are read by nothing (they were never released).
2. **The tone is held to the voice's rules.** `POST /settings/tone` asks the voice's own refusal first
   (local-only refuses ChatGPT for either side, the same words as `POST /settings/voice`), and a change
   made through it ends what a changed side had live and is told as `voice`, as a change through the voice
   is (`Voice.refuse`, `Voice.settled`).
3. **One store in the window.** `lumen/voice/status.ts` keeps `GET /voice`, every answer that carries a
   status, and the `voice` event; the dock, the reading and the setup read it. Every call goes through
   `lib/api.ts`. The setup's adapter keeps only what is the setup's: a side's state in its words, and a
   sample in a voice not yet chosen (set for the sample and put back).
4. **Talking lives in the dock.** A microphone in the question box, and the hold key the tone keeps
   (Right Ctrl until the person changes it), held alone for 150 ms. Pressed with another key it is a
   shortcut and nothing opens; while hearing is off the key does nothing at all, and only the microphone,
   when touched, says why and where to choose. Escape cancels a hold, or closes what it said. States: off,
   not downloaded (the size first, and the download only when the person starts it), downloading,
   listening (a level meter and the seconds), writing it down, and refused (the daemon's words, or the
   window's for a microphone that was not allowed, is missing or is busy).
5. **What it never does.** Speaking never sends, never signs, never answers a card: the words are put in
   the question box, after anything already typed, for the person to read and send. The microphone is
   asked for by the platform the first time the person holds to talk, never before; it is open only while
   held and closed at the end of each hold. Nothing heard is kept in the window past its one request.
6. **On this computer the window records.** Web Audio gives the microphone's samples; the window brings
   them to 16 kHz (each sample the mean of what it covers), clips them to 16-bit and writes the WAV
   `POST /voice/hear` takes, cut at 60 s.
7. **Her words read out, and only hers.** While speaking is on and ready, a reply of hers is read as it
   settles: a turn from `/run`, or a line a stage says. Never the person's question, the sheet, a card, a
   twin's draft or a field. Within her reply, a quote (a `>` line, a quotation of 60 characters or more),
   code, an address and anything shaped like a key or a token are held back and marked "on screen only";
   no words of the window's own are spoken (ADR 0069, 2). The tone's `detail` reads the first sentence, a
   short part or all of it, in lines of a sentence or two; each line is made while the one before plays.
   One voice at a time: her next reply, a sample, or the person holding to talk stops her. Stop and Read
   again sit on the reply; a line the voice refuses (another alphabet) is skipped and marked.
8. **Conversation on the ChatGPT plan is switched on by the person, here.** While a side is `chatgpt`,
   nothing goes to OpenAI until the person turns conversation on in the dock, beside what it costs: no
   added price on the plan, it counts toward the plan's voice use, and the voice and her words go to
   OpenAI. It is off at each start. While on, holding to talk opens a `hear` session (listening shows only
   once connected; a hold let go before that is not sent; silence after letting go until `heard`), and a
   `speak` session stays open for her replies; at `exact: false` the sound stops at once, the line is
   marked, and the next line opens a new session.
9. **The platforms ask, Athena does not grant.** No window allows the microphone by itself. On macOS the
   bundle carries the microphone usage string (`src-tauri/Info.plist`); on Windows WebView2 asks with its
   own prompt and keeps the answer in the app's profile; Linux's WebKitGTK is not tried.

## Consequences

- A person who never talks to Athena sees one quiet microphone in the dock, and Right Ctrl behaves as it
  always did.
- The setup and Settings show the same choice: a setting changed in either is the other's at once.
- What was tested here ran against the daemon's own routes with stand-ins for the programs and for
  ChatGPT. The real Whisper and Kokoro (149 MB and 357 MB), ChatGPT's voice through a real `codex`, and
  each platform's microphone prompt wait for a run on the owner's machine.
- Her window (400 × 620) has the same store and the same hold machine available; see
  [voice](../features/voice.md) for whether it carries them.
- A new way of hearing (the system's own speech service, shown as planned) is a new voice engine, not a
  new tone row.
