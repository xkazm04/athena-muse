"""Hearing and speaking with the programs on this computer. What Whisper wrote is captured
(fixtures/voice_whisper.json); the programs themselves run in scripts/voice_seam.py."""

from __future__ import annotations

import array
import io
import json
import logging
import math
import random
import sys
import threading
import time
import wave
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import VOICE_HEAR_MAX_S, VOICE_SAY_MAX
from athena.errors import ApiError
from athena.server import create_app
from athena.voice import kokoro, whisper
from athena.voice.children import ChildFailure, Children, Done, bare_env

CAPTURED = json.loads((Path(__file__).parent / "fixtures" / "voice_whisper.json").read_text(encoding="utf-8"))
SPOKEN = "Hello. Please say one short sentence about the color blue."


def wav(samples: list[int], hz: int = whisper.HZ, channels: int = 1) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setparams((channels, 2, hz, 0, "NONE", ""))
        w.writeframes(array.array("h", samples).tobytes())
    return out.getvalue()


def tone(seconds: float, level: float) -> list[int]:
    return [int(level * math.sin(i * 0.2)) for i in range(int(seconds * whisper.HZ))]


SILENCE = [0] * whisper.HZ
#: Loud and quiet by turns, as speech is.
SPEECH = [*SILENCE, *tone(0.4, 6000), *([0] * 3000), *tone(0.4, 3000), *SILENCE]


class Voices:
    """The daemon's voice with both sides' files said to be ready, and one program's work done by `work`."""

    def __init__(self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        self.data = tmp_path / "data"
        self.daemon = Daemon.open(self.data)
        self.http = TestClient(create_app(self.daemon, token="t"), headers={"Authorization": "Bearer t"})
        self.ran: list[list[str]] = []
        self.work: Callable[[list[str], Path], Done] = lambda argv, cwd: Done(0, b"")
        voice = self.daemon.voice
        monkeypatch.setattr(voice.installer, "side", lambda side: {"engine": "on_device", "state": "ready"})
        for side in ("hear", "speak"):
            (self.data / "voice" / side).mkdir(parents=True)

        def run(side: str, argv: list[str], cwd: Path, timeout_s: float) -> Done:
            self.ran.append(argv)
            return self.work(argv, cwd)

        monkeypatch.setattr(voice.children, "run", run)
        assert self.http.post("/settings/voice", json={"hear": "on_device", "speak": "on_device"}).is_success

    def hear(self, body: bytes) -> Any:
        return self.http.post("/voice/hear", content=body)

    def say(self, text: str) -> Any:
        return self.http.post("/voice/say", json={"text": text})

    def left(self) -> list[Path]:
        return list((self.data / "voice" / "tmp").glob("*"))


@pytest.fixture
def voices(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    made = Voices(tmp_path, monkeypatch)
    yield made
    made.daemon.store.close()


def writes(result: str) -> Callable[[list[str], Path], Done]:
    def work(argv: list[str], cwd: Path) -> Done:
        assert (cwd / argv[argv.index("-f") + 1]).is_file()
        (cwd / (argv[argv.index("-of") + 1] + ".json")).write_text(json.dumps(CAPTURED[result]), "utf-8")
        return Done(0, b"")

    return work


def speaks(argv: list[str], cwd: Path) -> Done:
    out = next(a for a in argv if a.startswith("--output-filename=")).partition("=")[2]
    (cwd / out).write_bytes(wav(tone(0.2, 3000), 24000))
    return Done(0, b"")


# --- hearing ------------------------------------------------------------------------------------------


def test_speech_silence_and_sound_without_words_are_told_apart(voices: Voices) -> None:
    voices.work = writes("speech")
    assert voices.hear(wav(SPEECH)).json() == {"text": SPOKEN, "heard": True}
    for result in ("hiss_marker", "nothing"):
        voices.work = writes(result)
        assert voices.hear(wav(SPEECH)).json() == {"text": "", "heard": False, "sound": True}
    ran = len(voices.ran)
    assert voices.hear(wav(SILENCE)).json() == {"text": "", "heard": False, "sound": False}
    assert len(voices.ran) == ran  # the model writes " you" for silence, so it is never asked
    assert not voices.left()


def test_the_quiet_ends_of_a_recording_are_left_out(voices: Voices) -> None:
    """Live, Whisper added " You" to a sentence followed by silence."""
    lengths: list[int] = []

    def work(argv: list[str], cwd: Path) -> Done:
        with wave.open(str(cwd / argv[argv.index("-f") + 1])) as w:
            lengths.append(w.getnframes())
        return writes("speech")(argv, cwd)

    voices.work = work
    sound = SPEECH[len(SILENCE) : -len(SILENCE)]
    voices.hear(wav([*SILENCE * 5, *sound, *SILENCE * 5]))
    margins = 2 * whisper.MARGIN * whisper.WINDOW
    assert len(sound) + margins - whisper.WINDOW <= lengths[0] <= len(sound) + margins + 2 * whisper.WINDOW


def test_a_steady_hiss_never_reaches_the_model_which_invents_words_for_it(voices: Voices) -> None:
    assert "1,5%" in CAPTURED["hiss_words"]["transcription"][0]["text"]
    voices.work = writes("hiss_words")
    noise = random.Random(1)
    hiss = [int(noise.gauss(0, 200)) for _ in range(2 * whisper.HZ)]
    for body in (hiss, tone(2, 2000)):
        assert voices.hear(wav(body)).json() == {"text": "", "heard": False, "sound": True}
    assert not voices.ran


def _raise(_: list[str], __: Path) -> Done:
    raise ChildFailure("it took too long and was stopped")


@pytest.mark.parametrize(
    "work",
    [lambda argv, cwd: Done(0, b""), lambda argv, cwd: Done(3, b""), _raise],
    ids=["empty", "code", "stopped"],
)
def test_a_failed_engine_is_an_error_never_nobody_spoke(voices: Voices, work: Any) -> None:
    """Measured: a recording it cannot read ends with code 0 and no result file."""
    voices.work = work
    for answer in (voices.hear(wav(SPEECH)), voices.say("Hello.")):
        assert answer.status_code == 503 and "failed" in answer.json()["reason"]
    assert not voices.left()


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"RIFF....",
        wav(SPEECH, hz=48000),
        wav(SPEECH, channels=2),
        wav([]),
        wav([1] * whisper.HZ * (VOICE_HEAR_MAX_S + 1)),
        b"x" * (whisper.BODY_MAX + 1),
    ],
    ids=["none", "cut", "rate", "stereo", "no_samples", "long", "huge"],
)
def test_what_is_not_a_recording_is_refused(voices: Voices, body: bytes) -> None:
    assert voices.hear(body).status_code == 400
    assert not voices.ran


# --- speaking -----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("line", "given"),
    [
        ("--sid=26 --help", "--sid=26 --help"),
        ('He said "stop" & left; `rm` $HOME %PATH%', 'He said "stop" & left; `rm` $HOME %PATH%'),
        ("“Zoë” owes €1,250.50…", '"Zoe" owes 1,250.50 euros...'),
        ("€1.5 million, or 412,50 €", "1.5 million euros, or 412.50 euros"),
        ("\u22125 °C in Kraków", "-5 degrees Celsius in Krakow"),
        ("One\nTwo 🎉", "One. Two"),
    ],
)
def test_a_line_is_the_last_argument_and_plain_ascii(voices: Voices, line: str, given: str) -> None:
    voices.work = speaks
    said = voices.say(line)
    assert said.status_code == 200 and said.headers["content-type"] == "audio/wav"
    assert said.headers["cache-control"] == "no-store"
    with wave.open(io.BytesIO(said.content)) as w:
        assert w.getnframes() == 3200
    assert voices.ran[-1][-2:] == ["--", given] and voices.ran[-1].count("--") == 1
    assert not voices.left()


@pytest.mark.parametrize(
    "line", ["مرحبا", "Привет, Jan", "x² + 1", "🎉", " -- ", "", "a" * (VOICE_SAY_MAX + 1)]
)
def test_a_line_it_cannot_read_whole_is_refused(voices: Voices, line: str) -> None:
    assert voices.say(line).status_code == 400
    assert not voices.ran


def test_the_chosen_voice_and_pace_reach_the_program(voices: Voices) -> None:
    voices.work = speaks
    assert voices.http.post("/settings/voice", json={"voice": "bm_george", "rate": 80}).is_success
    voices.say("Hello.")
    assert "--sid=26" in voices.ran[-1] and "--kokoro-length-scale=1.250" in voices.ran[-1]


# --- both ---------------------------------------------------------------------------------------------


def test_a_side_that_is_off_or_elsewhere_does_nothing_here(voices: Voices) -> None:
    voices.http.post("/settings/voice", json={"hear": "off", "speak": "chatgpt"})
    assert voices.hear(wav(SPEECH)).status_code == 503
    assert voices.say("Hello.").status_code == 400
    assert not voices.ran


def test_no_word_is_logged_or_kept(voices: Voices, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    voices.work = writes("speech")
    voices.hear(wav(SPEECH))
    voices.work = speaks
    voices.say("Kestrel Print is owed money.")
    assert "Kestrel" not in caplog.text and "color blue" not in caplog.text
    for path in voices.data.rglob("*"):
        assert not path.is_file() or b"Kestrel" not in path.read_bytes()


# --- the child programs -------------------------------------------------------------------------------


def test_a_child_gets_no_key_and_no_token(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    for name in ("ATHENA_TOKEN", "OPENAI_API_KEY", "META_API_KEY"):
        monkeypatch.setenv(name, "secret-1")
    assert "secret-1" not in str(bare_env())
    script = "import os; print(sorted(os.environ))"
    done = Children().run("hear", [sys.executable, "-I", "-c", script], tmp_path, 20)
    assert done.code == 0 and b"KEY" not in done.out and b"TOKEN" not in done.out


@pytest.mark.parametrize("how", ["late", "stopped"])
def test_a_child_that_is_late_or_stopped_ends_with_what_it_started(tmp_path: Path, how: str) -> None:
    script = (
        "import subprocess, sys, time, pathlib\n"
        "subprocess.Popen([sys.executable, '-I', '-c', \"import time, pathlib\\n"
        "for _ in range(200): pathlib.Path('beat').write_text(str(time.time())); time.sleep(0.02)\"])\n"
        "time.sleep(30)"
    )
    children, beat = Children(), tmp_path / "beat"
    if how == "stopped":

        def stop() -> None:
            while not beat.exists():
                time.sleep(0.01)
            children.stop("hear")

        threading.Thread(target=stop).start()
    with pytest.raises(ChildFailure, match="too long" if how == "late" else "stopped"):
        # late: long enough for two programs to start on a busy computer, or there is nothing to end
        children.run("hear", [sys.executable, "-I", "-c", script], tmp_path, 6 if how == "late" else 20)
    time.sleep(0.2)
    last = beat.read_text()
    time.sleep(0.2)
    assert beat.read_text() == last


def test_a_line_of_another_alphabet_says_why() -> None:
    with pytest.raises(ApiError) as refused:
        kokoro.speakable("Здравствуйте")
    assert refused.value.reason == kokoro.ENGLISH_ONLY
