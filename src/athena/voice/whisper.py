"""Hearing on this computer: one recording in, the person's words out (whisper.cpp's `whisper-cli`).

Measured 2026-12-21 on v1.9.2 with the `base` model: a recording it could not read exits 0 with nothing
printed; pure silence is written down as " you"; a steady hiss once came back as "1,5%, 1,5%, ...". So:

- the level is looked at first: silence and an unvarying hum never reach the model, which would invent
  words for them;
- the answer is read from the result file the program writes, never from what it prints or its exit
  code: no result file is a failure, a result with no words is "no words";
- its markers for sound without speech ("[BLANK_AUDIO]", "(music)") are not words.

The recording is written into the voice's own temporary folder and deleted with it on every path.
"""

from __future__ import annotations

import array
import io
import json
import math
import re
import sys
import wave
from pathlib import Path

from athena.contracts import VOICE_HEAR_MAX_S, VoiceHeard
from athena.errors import ApiError
from athena.voice.children import ChildFailure, Children, threads
from athena.voice.manifest import WHISPER_MODEL

HZ = 16000
#: The most a recording may weigh: the longest one allowed, and room for its header.
BODY_MAX = VOICE_HEAR_MAX_S * HZ * 2 + 4096
TIMEOUT_S = 120.0

WINDOW = HZ * 30 // 1000  # samples in the 30 ms the level is read over
#: A window at or above this level (of 32768) holds a sound. The quietest speech tried that was still
#: written down right peaked at 292; a quiet room's hiss is about 10 to 40.
SOUND_RMS = 100
SOUND_WINDOWS = 5  # 150 ms of it: a key click is shorter
MARGIN = 10  # windows of quiet kept on each side of the sound: 300 ms, so a soft first letter stays
#: Speech rises and falls: its loud windows are many times its quiet ones. A hum or a hiss is not.
STEADY = 2.0

_WHOLE = re.compile(r"^\s*(\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪.*♪?)[\s.,]*$")
_TAG = re.compile(r"\[[A-Z_ ]{3,}\]")

FAILED = "Hearing on this computer failed: {why}. Try again, or download it again in Settings."


def read_wav(body: bytes) -> bytes:
    """The samples of a 16 kHz mono 16-bit recording, or why it is not one."""
    try:
        with wave.open(io.BytesIO(body)) as w:
            if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (HZ, 1, 2):
                raise ApiError("bad_request", "send the recording as a 16 kHz mono 16-bit WAV")
            pcm: bytes = w.readframes(BODY_MAX)
    except (wave.Error, EOFError) as e:
        raise ApiError("bad_request", "that is not a recording Athena can read") from e
    pcm = pcm[: len(pcm) // 2 * 2]
    if not pcm:
        raise ApiError("bad_request", "Nothing was recorded. Check the microphone and try again.")
    if len(pcm) > VOICE_HEAR_MAX_S * HZ * 2:
        raise ApiError("bad_request", f"A recording may be {VOICE_HEAR_MAX_S} seconds at most.")
    return pcm


def _levels(pcm: bytes) -> list[float]:
    samples = array.array("h", pcm)
    if sys.byteorder == "big":
        samples.byteswap()
    cuts = range(0, max(1, len(samples) - WINDOW + 1), WINDOW)
    return [math.sqrt(sum(v * v for v in samples[i : i + WINDOW]) / WINDOW) for i in cuts]


def listen(pcm: bytes) -> str:
    """`silence`, `steady` (a hum or a hiss with nothing said over it) or `voice` (worth writing down)."""
    levels = sorted(_levels(pcm))
    if sum(level >= SOUND_RMS for level in levels) < SOUND_WINDOWS:
        return "silence"
    quiet, loud = levels[len(levels) // 10], levels[len(levels) * 95 // 100]
    return "steady" if loud < STEADY * quiet else "voice"


def trimmed(pcm: bytes) -> bytes:
    """The recording from just before its first sound to just after its last: for a quiet end the model
    adds a word nobody said ("... the color blue. You", measured 2026-12-21)."""
    loud = [i for i, level in enumerate(_levels(pcm)) if level >= SOUND_RMS]
    if not loud:
        return pcm
    first, last = max(0, loud[0] - MARGIN), loud[-1] + 1 + MARGIN
    return pcm[first * WINDOW * 2 : last * WINDOW * 2]


def words(segments: list[str]) -> str:
    """The transcript without the program's own markers for sound that is not speech."""
    kept = [_TAG.sub(" ", s) for s in segments if not _WHOLE.match(s)]
    return " ".join(" ".join(kept).split())


def hear(children: Children, folder: Path, tmp: Path, body: bytes) -> VoiceHeard:
    """`folder` holds the checked files, `tmp` is an empty folder the caller deletes. Every path given
    to the program is relative to `folder`, so no letter of the person's own folder names reaches it."""
    pcm = read_wav(body)
    heard = listen(pcm)
    if heard != "voice":
        return {"text": "", "heard": False, "sound": heard == "steady"}
    with wave.open(str(tmp / "in.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(HZ)
        w.writeframes(trimmed(pcm))
    # `tmp` is beside `folder`, both under the voice's own folder.
    near = f"../{tmp.parent.name}/{tmp.name}"
    argv = [str(folder / "whisper-cli.exe"), "-m", WHISPER_MODEL, "-f", f"{near}/in.wav", "-l", "auto"]
    argv += ["-t", str(threads()), "-nt", "-np", "-oj", "-of", f"{near}/out"]
    try:
        done = children.run("hear", argv, folder, TIMEOUT_S)
    except ChildFailure as e:
        raise ApiError("engine_unavailable", FAILED.format(why=e)) from None
    try:
        written = json.loads((tmp / "out.json").read_bytes().decode("utf-8", errors="replace"))
        segments = [str(s["text"]) for s in written["transcription"]]
    except (OSError, ValueError, KeyError, TypeError):
        why = f"it ended with nothing written (code {done.code})"
        raise ApiError("engine_unavailable", FAILED.format(why=why)) from None
    if done.code != 0:
        raise ApiError("engine_unavailable", FAILED.format(why=f"it ended with code {done.code}"))
    text = words(segments)
    return {"text": text, "heard": True} if text else {"text": "", "heard": False, "sound": True}
