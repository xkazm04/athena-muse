"""Makes one recorded line of the first meeting, and listens to it (`meeting_voice.py` is what is run).

- `pronounce`: how a text is said, and which sounds belong to which word
- `Studio`: the sound of it, with the time of every sound and word
- `Recogniser`: what a speech recogniser hears in a clip, compared with its text

Kept apart because they need far more than Python: the first `kokoro` with `misaki` and spaCy's
`en_core_web_sm`, the second `numpy`, `onnxruntime`, `torch` (it only reads the voices) and `huggingface_hub`,
the third `numpy`, `torch` and `transformers`, and the last two `ffmpeg` on the path. Where one Python has not got everything, another one is
asked for the pronunciation: it runs this file, which reads the texts and writes its answer as JSON.

Everything comes from the Hugging Face cache of this computer. Nothing goes online.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from collections.abc import Iterator
from fnmatch import fnmatch
from typing import Any

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

MODEL = "hexgrad/Kokoro-82M"
#: The same model, exported with the length of every sound as a second output.
TIMED = "onnx-community/Kokoro-82M-v1.0-ONNX-timestamped"
EAR = "openai/whisper-base.en"

RATE = 24_000  # samples a second
#: One step of the model's lengths, in samples.
STEP = 600

# --- how it is said ----------------------------------------------------------------------------------------

#: Names the dictionary does not know or says wrong, by accent.
NAMES = {
    "a": {
        "Athena": "\u0259\u03b8\u02c8in\u0259",
        "ChatGPT": "\u02a7\u02cc\u00e6t \u02a4\u02cci p\u02cci t\u02c8i",
        "OpenAI": "\u02ccOp\u0259n \u02ccA\u02c8I",
        "Claude": "kl\u02c8\u0254d",
    },
    "b": {
        "Athena": "\u0259\u03b8\u02c8i\u02d0n\u0259",
        "ChatGPT": "\u02a7\u02ccat \u02a4\u02cci p\u02cci t\u02c8i",
        "OpenAI": "\u02ccQp\u1d4an \u02ccA\u02c8I",
        "Claude": "kl\u02c8\u0254\u02d0d",
    },
}


def pronounce(texts: dict[str, dict[str, str]]) -> dict[str, dict[str, Any]]:
    """accent -> line -> `sounds` (a string, a space between two words) and `words` (where each word lies in
    it). Refuses a line whose words and sounds do not match: something would appear on the wrong word."""
    import torch

    if not hasattr(torch.jit, "script"):  # a build without it; nothing here is compiled
        torch.jit.script = lambda f=None, **_: f
    from kokoro import KPipeline

    out: dict[str, dict[str, Any]] = {}
    for accent, lines in texts.items():
        say = KPipeline(lang_code=accent, repo_id=MODEL, model=False)
        known = re.compile(rf"\b({'|'.join(NAMES[accent])})\b")
        out[accent] = {}
        for line, text in lines.items():
            marked = known.sub(lambda m, a=accent: f"[{m[1]}](/{NAMES[a][m[1]]}/)", text)
            told = list(say(marked))
            if len(told) != 1:
                raise SystemExit(f"{line}: too long for one breath of the model")
            sounds, words = _spread(told[0].tokens, len(text.split()))
            if sounds.strip() != told[0].phonemes.strip() or any(w is None for w in words):
                raise SystemExit(f"{line} ({accent}): its words and its sounds do not match: {sounds!r}")
            out[accent][line] = {"sounds": sounds.rstrip(), "words": words}
    return out


def _spread(tokens: Any, count: int) -> tuple[str, list[list[int] | None]]:
    """The sounds of all tokens in a row, and the stretch of them that each of `count` written words has."""
    sounds, at = "", 0
    words: list[list[int] | None] = [None] * count
    for token in tokens:
        begin = len(sounds)
        sounds += token.phonemes or ""
        if len(sounds) > begin and at < count:
            so_far = words[at]
            words[at] = [begin if so_far is None else so_far[0], len(sounds)]
        if token.whitespace:
            sounds += " "
            at += 1
    if at != count - 1:
        words[-1] = None
    return sounds, words


# --- the sound of it ---------------------------------------------------------------------------------------

#: How fast a line is said, by the first pattern it fits; any other at the voice's own speed.
SPEED = {
    "hi.*": 0.92,
    "m.ear": 0.95,
    "ear.*": 0.95,
    "s.here": 0.92,
    "t.there": 0.84,
    "t.?.?": 1.0,
    "t.*": 0.94,
    "w.you": 0.9,
    "in.*": 0.96,
    "z.all": 0.92,
}
#: She breathes: at least so many milliseconds of nothing after these, inside a line.
PAUSE = {".": 400, "?": 420, ",": 150}

#: No sounds of their own.
SILENT = set('.,?!;:\u2014\u2026"\u201c\u201d\u02c8\u02cc\u02d0 ()')
#: The British voices sometimes put a small "uh" behind a line that ends in one of these ("That helps-uh").
HARD = set("stkpf\u03b8\u0283\u02a7z\u02a4")
SOFT = set("db\u0261g\u00f0v")


class Studio:
    def __init__(self, threads: int) -> None:
        import onnxruntime as ort
        from huggingface_hub import hf_hub_download

        self._get = hf_hub_download
        with open(self._get(MODEL, "config.json"), encoding="utf-8") as f:
            self._letters: dict[str, int] = json.load(f)["vocab"]
        how = ort.SessionOptions()
        how.intra_op_num_threads = threads
        there = ["CPUExecutionProvider"]
        self._model = ort.InferenceSession(self._get(TIMED, "onnx/model.onnx"), how, providers=there)
        self._styles: dict[str, Any] = {}

    def record(self, voice: str, british: bool, line: str, said: dict[str, Any]) -> dict[str, Any]:
        """One line in one voice: the clip as MP3 and everything the index says about its time."""
        sounds: str = said["sounds"]
        wave, at = self._speak(voice, sounds, next((s for p, s in SPEED.items() if fnmatch(line, p)), 1.0))
        wave = _breathe(wave, at, sounds)
        wave = _level(wave, at)
        if british:
            wave = _ends(wave, at, sounds)
        ms = round(len(wave) / 24)
        times = {i: [min(ms, max(0, round(t / 24))) for t in at[i]] for i in at}
        heard = [i for i in sorted(times) if sounds[i] != " "]
        words = []
        for begin, end in said["words"]:
            mine = [i for i in range(begin, end) if i in times]
            words.append([times[mine[0]][0], times[mine[-1]][1]])
        return {
            "mp3": _mp3(wave),
            "ms": ms,
            "sounds": "".join(sounds[i] for i in heard),
            "times": [*(times[i][0] for i in heard), times[heard[-1]][1]],
            "words": words,
        }

    def _speak(self, voice: str, sounds: str, speed: float) -> tuple[Any, dict[int, list[int]]]:
        """The wave as the model makes it, and where each sound lies in it, by its place in `sounds`."""
        import numpy as np

        known = [(self._letters[c], i) for i, c in enumerate(sounds) if c in self._letters]
        ids = np.array([[0, *(n for n, _ in known), 0]], np.int64)
        style = self._style(voice)[len(known) - 1].reshape(1, 256).astype(np.float32)
        names = [x.name for x in self._model.get_inputs()]
        fed = {names[0]: ids, names[1]: style, names[2]: np.array([speed], np.float32)}
        wave, lengths = self._model.run(None, fed)
        begins = np.r_[0, np.cumsum(np.round(lengths.ravel()).astype(int))] * STEP
        # the model puts a silent sound of its own before the first one
        return wave.ravel(), {i: [int(begins[j + 1]), int(begins[j + 2])] for j, (_, i) in enumerate(known)}

    def _style(self, voice: str) -> Any:
        if voice not in self._styles:
            import torch

            path = self._get(MODEL, f"voices/{voice}.pt")
            self._styles[voice] = torch.load(path, weights_only=True).numpy()
        return self._styles[voice]


def _loudness(wave: Any) -> Any:
    """At every sample, over the 15 ms around it."""
    import numpy as np

    return np.sqrt(np.convolve(wave * wave, np.ones(360) / 360, "same"))


def _breathe(wave: Any, at: dict[int, list[int]], sounds: str) -> Any:
    """Opens a real pause at the quietest point behind every full stop, question mark and comma inside a line.
    What comes later moves on, in `at` as well."""
    import numpy as np

    loud = _loudness(wave)
    top = np.percentile(loud, 97)
    pieces: list[Any] = []
    done = 0
    for i, sound in enumerate(sounds[:-1]):
        after = next((j for j in range(i + 1, len(sounds)) if j in at and sounds[j] != " "), None)
        if sound not in PAUSE or i not in at or after is None:
            continue
        moved = sum(len(p) for p in pieces) - done  # by the pauses before this one
        low = max(0, at[i][0] - moved - STEP)
        high = min(len(wave) - 1, at[after][0] - moved + 900)
        cut = low + int(np.argmin(loud[low:high]))
        begin = end = cut
        while begin > 0 and loud[begin] < 0.07 * top:
            begin -= 1
        while end < len(loud) - 1 and loud[end] < 0.07 * top:
            end += 1
        more = int(max(0, PAUSE[sound] * 24 - (end - begin)))
        pieces += [_faded(wave[done:cut], bool(pieces), True), np.zeros(more)]
        done = cut
        for j in at:
            if j >= after:
                at[j] = [t + more for t in at[j]]
    return np.concatenate([*pieces, _faded(wave[done:], bool(pieces), False)])


def _faded(wave: Any, begin: bool, end: bool) -> Any:
    """5 ms in, 5 ms out: a cut in the middle of a line makes no click."""
    import numpy as np

    out = wave.copy()
    n = min(120, len(out))
    if end:
        out[len(out) - n :] *= np.linspace(1, 0, n)
    if begin:
        out[:n] *= np.linspace(0, 1, n)
    return out


def _level(wave: Any, at: dict[int, list[int]]) -> Any:
    """Every line as loud as every other, without the silence before it and behind it."""
    import numpy as np

    loud = _loudness(wave)
    heard = loud > 0.035 * np.percentile(loud, 97)
    begin = max(0, int(np.argmax(heard)) - 1200)
    end = min(len(wave), len(wave) - int(np.argmax(heard[::-1])) + 3000)
    out = wave[begin:end] * (0.105 / np.sqrt(np.mean(loud[loud > 0.25 * loud.max()] ** 2)))
    out = out * min(1, 0.92 / np.abs(out).max())
    out[:120] *= np.linspace(0, 1, 120)
    out[-1200:] *= np.linspace(1, 0, 1200)
    for i in at:
        at[i] = [t - begin for t in at[i]]
    return out


def _ends(wave: Any, at: dict[int, list[int]], sounds: str) -> Any:
    """Nothing is heard behind the last sound: a voice that says "uh" there is cut before it, let go within
    12 ms and followed by 60 ms of nothing. The window's own voice has the same rule."""
    import numpy as np

    real = [i for i, c in enumerate(sounds) if c not in SILENT]
    if len(real) < 2 or sounds[real[-1]] not in HARD | SOFT or real[-1] not in at or real[-2] not in at:
        return wave
    # as in the index: whole milliseconds
    start, before = (round(at[i][0] / 24) * 24 for i in (real[-1], real[-2]))
    keep = _last(wave, start, before, sounds[real[-1]] in SOFT)
    if keep >= len(wave) - 1440:
        return wave
    out = wave[:keep].copy()
    n = min(288, len(out))
    out[-n:] *= np.linspace(1, 0, n) ** 0.7
    return np.concatenate([out, np.zeros(1440)])


def _last(wave: Any, start: int, before: int, soft: bool) -> int:
    """How many samples to keep: up to the end of the last sound where at least 30 ms of voice follow it (50
    behind a soft one), else all of them. `start` and `before`: where the last sound begins, and the one
    before it."""
    import numpy as np

    step = 120  # 5 ms
    # the model's own times run up to 45 ms late: the search begins earlier, but never before the middle of
    # the sound before
    late = int(0.045 * RATE)
    first = max(0, start - late, (start + before) // 2 - late // 2)
    tail = wave[first:]
    n = len(tail) // step - 1
    if n < 8:
        return len(wave)
    level = np.sqrt(np.convolve(wave * wave, np.ones(240) / 240, "same"))
    top = 20 * np.log10(np.percentile(level, 95) + 1e-9)
    frames = np.stack([tail[a * step : a * step + 2 * step] for a in range(n)])
    loud = 20 * np.log10(np.sqrt((frames**2).mean(1)) + 1e-9) - top
    # crossings of zero in a second: few in a voice, many in a hiss
    cross = (np.diff(np.sign(frames), axis=1) != 0).sum(1) * 50.0
    cross = np.median(np.stack([np.r_[cross[:1], cross[:-1]], cross, np.r_[cross[1:], cross[-1:]]]), 0)
    voiced = (cross < 2000) & (loud > -24)
    hiss = np.flatnonzero((cross > 3000) & (loud > -30))
    if not len(hiss):
        return len(wave)
    b = int(hiss[0])
    while b + 1 < n and (cross[b + 1] > 2200 or loud[b + 1] < -30):
        b += 1
    if voiced[b + 1 :].sum() * 5 < (50 if soft else 30):
        return len(wave)
    return first + (b + 1) * step + (480 if soft else 0)


def _ffmpeg(told: list[str], data: bytes) -> bytes:
    ran = subprocess.run(
        ["ffmpeg", "-v", "error", *told, "pipe:1"], input=data, stdout=subprocess.PIPE, check=True
    )
    return ran.stdout


def _mp3(wave: Any) -> bytes:
    pcm = (wave * 32767).astype("<i2").tobytes()
    raw = ["-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "pipe:0"]
    bare = ["-write_xing", "0", "-id3v2_version", "0"]
    return _ffmpeg([*raw, "-codec:a", "libmp3lame", "-b:a", "48k", *bare, "-f", "mp3"], pcm)


# --- what is heard -----------------------------------------------------------------------------------------

#: The recogniser writes some words another way than they stand in a line.
SAME = {"6": "six", "5": "five", "ok": "okay", "chat gpt": "chatgpt", "open ai": "openai"}


class Recogniser:
    def __init__(self, threads: int) -> None:
        import torch
        from transformers import WhisperForConditionalGeneration, WhisperProcessor

        torch.set_num_threads(threads)
        self._read = WhisperProcessor.from_pretrained(EAR)
        self._model = WhisperForConditionalGeneration.from_pretrained(EAR).eval()

    def hear(self, clips: dict[str, tuple[bytes, str]]) -> Iterator[tuple[str, tuple[float, str]]]:
        """line -> how much of its text was heard wrong (0: every word right), and the words heard."""
        import numpy as np
        import torch

        ids = list(clips)
        for begin in range(0, len(ids), 8):
            some = ids[begin : begin + 8]
            as_heard = ["-i", "pipe:0", "-f", "s16le", "-ar", "16000", "-ac", "1"]
            waves = [
                np.frombuffer(_ffmpeg(as_heard, clips[k][0]), "<i2").astype(np.float32) / 32768 for k in some
            ]
            fed = self._read(waves, sampling_rate=16000, return_tensors="pt").input_features
            with torch.no_grad():
                told = self._model.generate(fed, max_new_tokens=90)
            for k, words in zip(some, self._read.batch_decode(told, skip_special_tokens=True), strict=True):
                yield k, (round(_wrong(_plain(clips[k][1]), _plain(words)), 2), words.strip())


def _plain(text: str) -> list[str]:
    text = re.sub(r"[^\w\s']", " ", text.lower())
    for heard, meant in SAME.items():
        text = re.sub(rf"\b{heard}\b", meant, text)
    return text.split()


def _wrong(text: list[str], heard: list[str]) -> float:
    """Words that are wrong, missing or too many, as a part of the words of the text."""
    row = list(range(len(heard) + 1))
    for i, word in enumerate(text, 1):
        above, row = row, [i]
        for j, other in enumerate(heard, 1):
            row.append(min(above[j] + 1, row[j - 1] + 1, above[j - 1] + (word != other)))
    return row[-1] / max(1, len(text))


if __name__ == "__main__":
    # another Python asks for the pronunciation (`meeting_voice.sounds_of`); the last line is the answer
    print(json.dumps(pronounce(json.loads(sys.stdin.buffer.read()))))
