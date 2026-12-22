# Voice - talk to Athena, and have her words read out

Built 2026-12-21, daemon side only: no screen uses it yet. Decision:
[ADR 0069](../adr/0069-a-voice-hears-and-reads-and-never-writes.md).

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

`src/athena/voice/`; the shapes and a session's protocol are in `contracts.py` under "voice".

| Route | Does |
|---|---|
| `GET /voice`, `POST /settings/voice` | what is chosen, its state, the voices and the pace |
| `POST /voice/install` `{side, size_mb}`, `DELETE ?side=` | downloads one side, cancels, or removes it |
| `POST /voice/hear`, `POST /voice/say` | one recording to text, one line to a WAV, on this computer |
| `POST /voice/session`, `DELETE /voice/session/{id}`, `POST .../say` | a ChatGPT session and its lines |
| `POST /voice/session/{id}/finish` | the person has finished speaking: `heard` follows, with everything said |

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

- `tests/test_voice_realtime.py`: the daemon's routes with a stand-in `codex` program that runs as a real child
  process and plays back captured answers (`tests/voice_codex_fake.py`): order, one line at a time, `heard` then
  `ended`, `exact`, a thread that tries to run something, the locked-down start, every way it can stop working,
  local-only, the idle end, the process tree, and that no word is kept.
- `tests/test_voice_exact.py`: said against written, from the live transcripts.
- `tests/test_voice_device.py`, `tests/test_voice_install.py`, `tests/test_voice_settings.py`.
- `scripts/voice_seam.py chatgpt|device|lines` (live; not in the gates).
