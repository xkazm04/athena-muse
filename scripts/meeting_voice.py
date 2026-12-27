"""Her recorded lines of the first meeting (ADR 0113): a pack of clips for each of her five voices, and one
with the short previews of all five.

    python scripts/meeting_voice.py status   what is new, changed or no longer used; exit 1 when anything is
    python scripts/meeting_voice.py make     records only that, and writes the packs and their indexes again
    python scripts/meeting_voice.py check    a speech recogniser hears every clip, compared with its text

The words stand in `en.meeting.ts`, one entry on one line, `^` before a word on which something appears:

    "meet.line.hi.e": "Good evening. I'm ^Athena.",

A pack is `<voice>.bin`, all clips one after the other, and `<voice>.json`, the index: where each clip lies,
its sounds and words with their times, and the exact text that was spoken. That text is what makes a stale
recording visible, so a line is recorded again when its words differ from it and for no other reason
(`--again` forces it). When only a `^` moved, the clip stays and the index is written.

`status` needs nothing but Python. `make` and `check` need Kokoro-82M (Apache-2.0) and Whisper base.en in the
Hugging Face cache of this computer and `ffmpeg` on the path; they never go online. What each needs installed
stands in `meeting_voice_clips.py`. Where one Python has not got everything, `--sounds-python` names the one
that has `misaki`, and the way a line is pronounced is asked of that one.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from collections.abc import Iterable
from dataclasses import asdict, dataclass, field
from fnmatch import fnmatch
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
LINES = ROOT / "apps/desktop/src/lumen/locale/en.meeting.ts"
PACKS = ROOT / "apps/desktop/public/meeting/voices"

#: Her five voices, by the ids the app uses, and which English each of them speaks (a: American, b: British).
VOICES = {"af_heart": "a", "af_bella": "a", "bf_emma": "b", "am_michael": "a", "bm_george": "b"}
#: Most people hear her first voice until they choose one. Who comes back, or opens the meeting again from the
#: settings, may have chosen another before, so the beginning is there in every voice. Only the seven days are
#: missing there: she says something else (`dayLine` in `talk/first.ts`).
FIRST = "af_heart"
FIRST_ONLY = ("t.[0-6].*",)
#: The previews: how a voice sounds, and the first line after it was chosen. A small pack of their own, so
#: that nobody waits for five large ones to hear five voices.
PREVIEWS = "previews"
PREVIEW_LINES = ("v.pv", "v.a")

ENTRY = re.compile(r'^\s*"meet\.line\.([\w.]+)":\s*("(?:[^"\\]|\\.)*"),?\s*$', re.M)
ANY_ENTRY = re.compile(r"^\s*[\"']meet\.line\.", re.M)


class Refused(Exception):
    """Something does not fit, and going on would lose or spoil a recording."""


@dataclass
class Clip:
    """One recorded line. The fields but `mp3` stand in the index, beside where the clip lies in the pack."""

    text: str
    mp3: bytes = field(repr=False)
    ms: int
    sounds: str
    #: when each sound begins, and when the last one ends
    times: list[int]
    #: when each word begins and ends
    words: list[list[int]]
    #: the words on which something appears
    cues: list[int]


Pack = dict[str, dict[str, Clip]]  # voice -> line -> clip


# --- the words -------------------------------------------------------------------------------------------


def read_lines(source: str) -> dict[str, str]:
    """Every line she can say. Refuses an entry it cannot read: it would be taken for one that is gone."""
    found = [(m[1], json.loads(m[2])) for m in ENTRY.finditer(source)]
    there = len(ANY_ENTRY.findall(source))
    if not found or len(found) != there:
        raise Refused(f"{there - len(found)} of {there} lines are not one entry on one line")
    lines = dict(found)
    if len(lines) != len(found):
        raise Refused("a line stands there twice")
    return lines


def plain(text: str) -> str:
    return text.replace("^", "")


def cues(text: str) -> list[int]:
    return [i for i, word in enumerate(text.split()) if word.startswith("^")]


def lines_of(voice: str, lines: dict[str, str]) -> dict[str, str]:
    """What this voice has to say."""
    if voice == FIRST:
        return lines
    return {k: t for k, t in lines.items() if not any(fnmatch(k, p) for p in FIRST_ONLY)}


# --- a pack and its index --------------------------------------------------------------------------------


def write_pack(folder: Path, name: str, pack: Pack) -> int:
    """Writes the clips and their index, each whole or not at all. The size of the clips, in bytes."""
    at = 0
    rows: list[str] = []
    for voice, clips in pack.items():
        entries = []
        for line, clip in clips.items():
            told = {k: v for k, v in asdict(clip).items() if k != "mp3"}
            told = {"at": at, "size": len(clip.mp3), **told}
            entries.append(
                f"{json.dumps(line)}: {json.dumps(told, ensure_ascii=False, separators=(',', ':'))}"
            )
            at += len(clip.mp3)
        rows.append(f"{json.dumps(voice)}: {{\n" + ",\n".join(entries) + "\n}")
    made = "Kokoro-82M (Apache-2.0), written by scripts/meeting_voice.py"
    index = f'{{"from": {json.dumps(made)}, "size": {at}, "voices": {{\n' + ",\n".join(rows) + "\n}}\n"
    folder.mkdir(parents=True, exist_ok=True)
    sound = b"".join(clip.mp3 for clips in pack.values() for clip in clips.values())
    for path, data in ((folder / f"{name}.bin", sound), (folder / f"{name}.json", index.encode())):
        part = path.with_suffix(path.suffix + ".part")
        part.write_bytes(data)
        os.replace(part, path)
    return at


def read_pack(folder: Path, name: str) -> Pack:
    """A pack as it was written; an empty one when there is none yet."""
    path = folder / f"{name}.json"
    if not path.exists():
        return {}
    index: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    sound = (folder / f"{name}.bin").read_bytes()
    if len(sound) != index["size"]:
        raise Refused(f"{name}.bin holds {len(sound)} bytes, its index says {index['size']}")
    pack: Pack = {}
    for voice, entries in index["voices"].items():
        pack[voice] = {}
        for line, e in entries.items():
            told = {k: v for k, v in e.items() if k not in ("at", "size")}
            pack[voice][line] = Clip(mp3=sound[e["at"] : e["at"] + e["size"]], **told)
    return pack


# --- what is to do ---------------------------------------------------------------------------------------


@dataclass
class Plan:
    """What stands between a voice's recordings and the words she is to say."""

    new: list[str]
    changed: list[str]
    #: the words are the same, only a `^` stands somewhere else: nothing to record
    marks: list[str]
    unused: list[str]

    def __bool__(self) -> bool:
        return bool(self.new or self.changed or self.marks or self.unused)


def plan(lines: dict[str, str], clips: dict[str, Clip]) -> Plan:
    both = [k for k in lines if k in clips]
    return Plan(
        new=[k for k in lines if k not in clips],
        changed=[k for k in both if plain(lines[k]) != plain(clips[k].text)],
        marks=[k for k in both if lines[k] != clips[k].text and plain(lines[k]) == plain(clips[k].text)],
        unused=[k for k in clips if k not in lines],
    )


def settled(lines: dict[str, str], clips: dict[str, Clip]) -> dict[str, Clip]:
    """The clips in the order of the lines, with today's marks, without the ones nobody says any more."""
    out = {}
    for k, text in lines.items():
        if k in clips and plain(clips[k].text) == plain(text):
            out[k] = Clip(**{**vars(clips[k]), "text": text, "cues": cues(text)})
    return out


def previews(voices: Pack) -> Pack:
    return {v: {k: clips[k] for k in PREVIEW_LINES if k in clips} for v, clips in voices.items()}


# --- the commands ----------------------------------------------------------------------------------------


def status(args: argparse.Namespace) -> int:
    lines = read_lines(args.lines.read_text(encoding="utf-8"))
    todo = 0
    for voice in args.voice:
        clips = read_pack(args.packs, voice).get(voice, {})
        p = plan(lines_of(voice, lines), clips)
        seconds = sum(c.ms for c in clips.values()) // 1000
        size = sum(len(c.mp3) for c in clips.values())
        print(f"{voice}: {len(clips)} recordings, {seconds} s, {size:,} bytes")
        for word in ("new", "changed", "marks", "unused"):
            ids = getattr(p, word)
            if ids:
                print(f"  {word:8}{len(ids):4}  {' '.join(ids)}")
        todo += bool(p)
    return 1 if todo else 0


def sounds_of(texts: dict[str, dict[str, str]], python: str | None) -> dict[str, dict[str, Any]]:
    """How each text is pronounced, by accent: asked here, or of another Python that has `misaki`."""
    if python is None:
        import meeting_voice_clips

        return meeting_voice_clips.pronounce(texts)
    script = str(Path(__file__).with_name("meeting_voice_clips.py"))
    asked = json.dumps(texts).encode()
    ran = subprocess.run([python, script], input=asked, stdout=subprocess.PIPE, check=True)
    answer: dict[str, dict[str, Any]] = json.loads(ran.stdout.decode().splitlines()[-1])
    return answer


def make(args: argparse.Namespace) -> int:
    lines = read_lines(args.lines.read_text(encoding="utf-8"))
    have = {v: read_pack(args.packs, v).get(v, {}) for v in VOICES}
    want: dict[str, list[str]] = {}
    for voice in args.voice:
        mine = lines_of(voice, lines)
        p = plan(mine, have[voice])
        ids: Iterable[str] = mine if args.again else (*p.new, *p.changed)
        want[voice] = [k for k in ids if fnmatch(k, args.only)]
    texts: dict[str, dict[str, str]] = {}
    for voice, ids in want.items():
        texts.setdefault(VOICES[voice], {}).update({k: plain(lines[k]) for k in ids})
    if any(texts.values()):
        import meeting_voice_clips

        said = sounds_of({a: t for a, t in texts.items() if t}, args.sounds_python)
        studio = meeting_voice_clips.Studio(args.threads)
        for voice, ids in want.items():
            for n, k in enumerate(ids, 1):
                made = studio.record(voice, VOICES[voice] == "b", k, said[VOICES[voice]][k])
                have[voice][k] = Clip(text=lines[k], cues=cues(lines[k]), **made)
                print(f"{voice} {n}/{len(ids)} {k} {made['ms']} ms", flush=True)
    for voice in args.voice:
        have[voice] = settled(lines_of(voice, lines), have[voice])
        size = write_pack(args.packs, voice, {voice: have[voice]})
        left = plan(lines_of(voice, lines), have[voice])
        print(f"{voice}: {len(have[voice])} recordings, {size:,} bytes, {len(left.new)} still to record")
    size = write_pack(args.packs, PREVIEWS, previews(have))
    print(f"{PREVIEWS}: {size:,} bytes")
    return 0


def check(args: argparse.Namespace) -> int:
    import meeting_voice_clips

    ear = meeting_voice_clips.Recogniser(args.threads)
    heard = []
    for voice in args.voice:
        clips = read_pack(args.packs, voice).get(voice, {})
        ids = [k for k in clips if fnmatch(k, args.only)]
        for k, (error, words) in ear.hear({k: (clips[k].mp3, plain(clips[k].text)) for k in ids}):
            heard.append((error, voice, k, plain(clips[k].text), words))
    heard.sort(key=lambda h: -h[0])
    for error, voice, k, text, words in heard[: args.worst]:
        if error:
            print(f"{error:.2f} {voice} {k}\n     said  {text}\n     heard {words}")
    fine = sum(1 for h in heard if not h[0])
    mean = sum(h[0] for h in heard) / max(1, len(heard))
    print(f"{len(heard)} clips, {fine} understood word for word, mean word error {mean:.4f}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Her recorded lines: what is stale, and recording it again.")
    ap.add_argument("command", choices=("status", "make", "check"))
    ap.add_argument("--lines", type=Path, default=LINES, help="where the words stand")
    ap.add_argument("--packs", type=Path, default=PACKS, help="the folder of the packs")
    ap.add_argument("--voice", action="append", choices=tuple(VOICES), help="this voice only (repeatable)")
    ap.add_argument("--only", default="*", help="these lines only, such as 'v.*'")
    ap.add_argument(
        "--again", action="store_true", help="make: record them even where the words are the same"
    )
    ap.add_argument("--sounds-python", help="make: the Python that has misaki, where this one has not")
    ap.add_argument("--threads", type=int, default=6)
    ap.add_argument("--worst", type=int, default=12, help="check: how many clips to show")
    args = ap.parse_args()
    args.voice = args.voice or list(VOICES)
    try:
        return {"status": status, "make": make, "check": check}[args.command](args)
    except Refused as e:
        print(f"refused: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
