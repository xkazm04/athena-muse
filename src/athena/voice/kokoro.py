"""Speaking on this computer: one line of Athena's in, a WAV out (Kokoro, through `sherpa-onnx-offline-tts`).

The program takes the line as an argument. Measured 2026-12-21 on v1.13.4 (Windows): without `--` in
front of it a line starting `--sid=...` was read as an option; with it, `--help` was spoken. It reads its
arguments in the computer's old code page, so "€412" lost its currency and "Zürich" its u. So a line is
always the last argument, after `--`, and is plain ASCII by then (`speakable`): amounts keep their
currency as a word, accents are folded, and a line holding what this English voice cannot read is
refused rather than read with holes in it.
"""

from __future__ import annotations

import io
import re
import unicodedata
import wave
from pathlib import Path

from athena.errors import ApiError
from athena.voice.children import ChildFailure, Children, threads
from athena.voice.manifest import device_voice

#: 1200 characters are about 80 s of speech; the slowest run seen made speech in 0.78 of its length.
TIMEOUT_S = 180.0

ENGLISH_ONLY = (
    "The voice on this computer reads English only, and this line holds letters or signs it cannot "
    "read. It is still there to read on the screen."
)
FAILED = "Speaking on this computer failed: {why}. Try again, or download it again in Settings."

_CURRENCY = {"€": "euros", "£": "pounds", "¥": "yen", "₹": "rupees", "₺": "lira", "₪": "shekels"}
_CURRENCY |= {"₩": "won", "₴": "hryvnias", "₽": "roubles", "₫": "dong", "₱": "pesos", "₿": "bitcoin"}
_SIGNS = "".join(_CURRENCY)
_BEFORE = re.compile(
    rf"(-?)([{_SIGNS}])\s?(-?\d(?:[\d.,]*\d)?)(\s(?:thousand|million|billion|trillion)\b)?", re.I
)
_WORDS = {
    "°C": " degrees Celsius",
    "°F": " degrees Fahrenheit",
    "°": " degrees",
    "\u00d7": " times ",
    "÷": " divided by ",
    "≥": " at least ",
    "≤": " at most ",
    "≈": " about ",
    "≠": " is not ",
    "±": " plus or minus ",
    "→": ", ",
    "←": ", ",
    "½": " 1/2",
    "¼": " 1/4",
    "¾": " 3/4",
    "⅓": " 1/3",
    "⅔": " 2/3",
    "Kč": " Czech crowns",
    "\u066b": ".",  # the Arabic decimal and thousands marks
    "\u066c": ",",
    "№": "number ",
    "™": "",
    "®": "",
    "©": "copyright ",
    "§": "section ",
    "…": "...",
    "•": ", ",
    "·": ", ",
}
_LETTERS = str.maketrans(
    {"ß": "ss", "æ": "ae", "Æ": "AE", "œ": "oe", "Œ": "OE", "ø": "o", "Ø": "O", "ł": "l", "Ł": "L"}
    | {"đ": "d", "Đ": "D", "ð": "d", "Ð": "D", "þ": "th", "Þ": "Th", "\u0131": "i"}
)
_GROUPED = re.compile(r"(?<!\d)\d{1,3}(?:[\u00a0\u202f\u2009]\d{3})+(?!\d)")

_COMMA = re.compile(rf"(?<=\d),(?=\d{{2}}\s?(?:[{_SIGNS}]|Kč|euros?\b|EUR\b|CZK\b))")  # 412,50 €


def speakable(text: str) -> str:
    """The line as printable ASCII that reads the same, or an ApiError: nothing that carries meaning is
    dropped without a word for it. Pictures (emoji) are not read."""
    text = _GROUPED.sub(lambda m: re.sub(r"\D", ",", m.group()), text)  # 10 000 held together by its spaces
    text = _COMMA.sub(".", text.replace("\u2212", "-"))
    text = _BEFORE.sub(lambda m: f"{m[1]}{m[3]}{m[4] or ''} {_CURRENCY[m[2]]}", text)
    for sign, word in {**_WORDS, **{s: f" {w}" for s, w in _CURRENCY.items()}}.items():
        text = text.replace(sign, word)
    text = re.sub(r"(?<=\w)\s*[\r\n]+\s*", ". ", text)  # a line without a full stop still ends there
    out: list[str] = []
    for ch in unicodedata.normalize("NFD", text.translate(_LETTERS)):
        kind = unicodedata.category(ch)
        if ch.isascii():
            out.append(ch if ch.isprintable() else " ")
        elif kind == "Nd":
            out.append(str(unicodedata.decimal(ch)))
        elif kind in ("Pd", "Pi", "Pf", "Ps", "Pe", "Po", "Pc"):
            out.append({"Pd": "-", "Pi": '"', "Pf": '"'}.get(kind, ","))
            if ch in "\u2018\u2019":
                out[-1] = "'"
        elif kind.startswith("Z"):
            out.append(" ")
        elif kind in ("Mn", "Me", "Cf", "So", "Sk", "Cs", "Co", "Cn"):
            continue  # an accent, an invisible mark, a picture
        else:  # another alphabet, a raised figure, a sign with a meaning of its own
            raise ApiError("bad_request", ENGLISH_ONLY)
    said = " ".join("".join(out).split())
    if not re.search(r"[A-Za-z0-9]", said):
        raise ApiError("bad_request", "There is nothing to read out in that line.")
    return said


def argv(folder: Path, out: str, voice: str, rate: int, line: str) -> list[str]:
    return [
        str(folder / "sherpa-onnx-offline-tts.exe"),
        "--kokoro-model=model.onnx",
        "--kokoro-voices=voices.bin",
        "--kokoro-tokens=tokens.txt",
        "--kokoro-data-dir=espeak-ng-data",
        "--kokoro-lexicon=lexicon-us-en.txt",
        f"--kokoro-length-scale={100 / rate:.3f}",
        f"--num-threads={threads()}",
        f"--sid={device_voice(voice).sid}",
        f"--output-filename={out}",
        "--",
        line,
    ]


def say(children: Children, folder: Path, tmp: Path, text: str, voice: str, rate: int) -> bytes:
    """The line as a WAV. `folder` holds the checked files, `tmp` is an empty folder the caller deletes."""
    line = speakable(text)
    out = tmp / "out.wav"
    command = argv(folder, f"../{tmp.parent.name}/{tmp.name}/{out.name}", voice, rate, line)
    try:
        done = children.run("speak", command, folder, TIMEOUT_S)
    except ChildFailure as e:
        raise ApiError("engine_unavailable", FAILED.format(why=e)) from None
    try:
        sound = out.read_bytes()
        with wave.open(io.BytesIO(sound)) as w:
            frames = w.getnframes()
    except (OSError, wave.Error, EOFError):
        frames = 0
    if done.code != 0 or not frames:
        why = f"it ended with nothing said (code {done.code})"
        raise ApiError("engine_unavailable", FAILED.format(why=why))
    return sound
