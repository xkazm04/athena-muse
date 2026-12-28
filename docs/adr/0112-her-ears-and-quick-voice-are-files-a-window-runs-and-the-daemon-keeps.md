# 0112 - Her ears and her quick voice are files a window runs and the daemon keeps

Status: accepted
Date: 2026-12-27

## Context

The meeting (ADR 0113) speaks before anything was downloaded, and hears within a breath (ADR 0114). The voice of ADR
0069 does neither: its programs take one recording or one line at a time, and their files are 149 MB and 356 MB.

Two things make it possible. Nearly all she says there is known beforehand, so it can be recorded. And the models that
find speech, judge a pause and write words down are small enough to run inside a window.

## Decision

1. **What she knows beforehand is recorded, and ships with the app:** one pack of clips for each of her five voices, with
   the time of every word. `scripts/meeting_voice.py` makes them from the words in the English catalog, with the voice
   model of ADR 0069 at full size; `status` names the lines whose words have changed since, and `check` lets a speech
   recogniser listen to every clip. A recording is played only under the words it says.
2. **What only the moment knows is said by a quick voice, in the window:** a name, a wish read back, an answer of her
   engine. It is our own small version of the same model with the same five voices. Without it she says a line that needs
   no name, or writes.
3. **Her ears are four small models** (speech or not, a whole thought or not, and two that write it down), run in workers
   with ONNX Runtime Web.
4. **The daemon keeps these files, and only that.** `GET /voice/live` says how each part stands, `/voice/live/install`
   starts and ends its download, and `/voice/live/{part}/{name}` hands a window one file that the manifest names,
   once the whole part is as it was downloaded. No sound comes there. Every address names one version, and every file is
   checked by its hash.
5. **A download starts when the person says so, with its size said first:** 88 MB for her ears. She never starts one by
   herself, also not when she is asked to choose.
6. **What has no public address is not offered**: its download is refused with the reason, and nothing on the page speaks
   of it. *Amended 2026-12-28:* her quick voice (99 MB) has one now, a release of this repository that holds files alone
   (`scripts/release/voice.mjs`). It comes with her ears, after one yes to a card that names the size of both. Where its files are there (`scripts/live_files.py` puts them there for
   trying) it works.
7. **They have a folder of their own, `voice-live`, beside the voice's.** Every daemon sweeps what it does not know out of
   the voice's folder, so an older Athena on the same data folder would delete them there.
8. **They are the same files on every system.** ADR 0069's programs exist for Windows only; these need a window that can
   run them, and nothing else.

## Consequences

- Extends ADR 0069. Its rule holds: a voice reads what Athena wrote and never writes. A recorded line is the app's own
  text; an answer is her engine's, and stands there word for word while it is said.
- The app carries 30.5 MB for her speaking: 24.6 MB of recordings in five voices with the time of every word, and
  5.9 MB for how other words are spoken.
- A line that is changed in the catalog has to be recorded again, in five voices. Until then she writes it, or says it
  with the quick voice.
- Nobody has judged her voices by ear for this yet; a recogniser and the times were all that was checked.
- Licences: ONNX Runtime Web, Silero VAD and Moonshine MIT, Smart Turn BSD-2-Clause, Kokoro-82M and misaki's dictionaries
  Apache-2.0.
- Rejected: the daemon's own recogniser for the meeting (one recording at a time, and a second or more until it is
  written); files fetched by the window itself (no hash, no size said first, gone with the browser's cache); shipping her
  ears inside the app (88 MB for somebody who may never talk to her).
