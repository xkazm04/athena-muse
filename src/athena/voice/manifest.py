"""What a voice can run on, declared once: where the words go, the voices, and every download, pinned.

A download is an address that names one version and the SHA-256 of the file at it. The hashes were
computed on 2026-12-21 from the files fetched from these addresses; GitHub's own digests and Hugging
Face's agreed. `tree` is the hash of the unpacked files that are kept (`install.tree_digest`), so what
is on the disk is checked against this file and never against a note the installer wrote.

Athena ships none of these files and links to none: the person downloads them from their makers, and
each runs as a program of its own. Their licences are in the ADR.
"""

from __future__ import annotations

import platform
import sys
from dataclasses import dataclass
from typing import Literal

from athena.contracts import VoiceDirection, VoiceEngine, VoiceName

#: The providers whose words or audio leave this computer; local-only refuses these.
LEAVES_DEVICE: frozenset[VoiceEngine] = frozenset({"chatgpt"})

MIB = 1024 * 1024


@dataclass(frozen=True)
class Download:
    """One pinned file. `keep` names what is taken out of an archive, each under `root` inside it: a
    file, or a folder with everything below it. A `file` is kept whole, as `keep[0]`."""

    url: str
    sha256: str
    size: int
    kind: Literal["file", "zip", "tar.bz2"]
    keep: tuple[str, ...]
    root: str = ""


@dataclass(frozen=True)
class Package:
    """Everything one side needs on this computer: its downloads, the program among them, the hash of
    the unpacked files, and their size on the disk."""

    downloads: tuple[Download, ...]
    program: str
    tree: str
    unpacked: int

    @property
    def size(self) -> int:
        return sum(d.size for d in self.downloads)

    @property
    def size_mb(self) -> int:
        return round(self.size / MIB)


WHISPER_MODEL = "ggml-base.bin"
_WHISPER = Package(
    downloads=(
        Download(
            url="https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip",
            sha256="49dcc16de826f20bd53d44f947a1ae49dfa81f86cad67a64d80820cb192d674a",
            size=8_194_445,
            kind="zip",
            root="Release",
            keep=(
                "whisper-cli.exe",
                "whisper.dll",
                "ggml.dll",
                "ggml-base.dll",
                "ggml-cpu-alderlake.dll",
                "ggml-cpu-cannonlake.dll",
                "ggml-cpu-cascadelake.dll",
                "ggml-cpu-haswell.dll",
                "ggml-cpu-icelake.dll",
                "ggml-cpu-sandybridge.dll",
                "ggml-cpu-skylakex.dll",
                "ggml-cpu-sse42.dll",
                "ggml-cpu-x64.dll",
            ),
        ),
        Download(
            url=(
                "https://huggingface.co/ggerganov/whisper.cpp/resolve/"
                "5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin"
            ),
            sha256="60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
            size=147_951_465,
            kind="file",
            keep=(WHISPER_MODEL,),
        ),
    ),
    program="whisper-cli.exe",
    tree="4de1b2b961d00593cdf92dd2ae6e8c1af6c524d17c7a61b6e6381aa79403a531",
    unpacked=157_949_801,
)

_KOKORO_MODEL = Download(
    url=("https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2"),
    sha256="60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4",
    size=349_886_476,
    kind="tar.bz2",
    root="kokoro-multi-lang-v1_0",
    keep=("model.onnx", "voices.bin", "tokens.txt", "lexicon-us-en.txt", "LICENSE", "espeak-ng-data"),
)
_SHERPA_FILES = ("sherpa-onnx-offline-tts.exe", "onnxruntime.dll", "onnxruntime_providers_shared.dll")


def _sherpa(arch: str, sha256: str, size: int) -> Download:
    name = f"sherpa-onnx-v1.13.4-win-{arch}-shared-MT-Release"
    return Download(
        url=f"https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.4/{name}.tar.bz2",
        sha256=sha256,
        size=size,
        kind="tar.bz2",
        root=f"{name}/bin",
        keep=_SHERPA_FILES,
    )


_KOKORO = {
    "x64": Package(
        downloads=(
            _sherpa("x64", "c312b30e55258d291067537ce4a6f90e155f1c16b6a10381a5729924e98b7879", 24_378_225),
            _KOKORO_MODEL,
        ),
        program=_SHERPA_FILES[0],
        tree="166876bb144c00a39deba02cb1d22d6a1dbcf146a235191ddaf3451036c714f2",
        unpacked=397_922_545,
    ),
    "arm64": Package(
        downloads=(
            _sherpa("arm64", "5d5bf0841ba6dbbb9c14828ab06413c2f0cad8f4ad76b88364ff496074e61051", 22_884_506),
            _KOKORO_MODEL,
        ),
        program=_SHERPA_FILES[0],
        tree="0351e25c9a3e7d3d2b436bd7ab88975ff3e3285e8337c93c86fb46b72f55d9bc",
        unpacked=397_793_009,
    ),
}


def package(side: VoiceDirection) -> Package | None:
    """What this side downloads on this computer; None where no build is pinned (only Windows is). The
    hearing program has no ARM build, so an ARM computer runs the x64 one."""
    if sys.platform != "win32":
        return None
    arch = "arm64" if platform.machine().lower() in ("arm64", "aarch64") else "x64"
    return _WHISPER if side == "hear" else _KOKORO[arch]


@dataclass(frozen=True)
class DeviceVoice:
    id: str
    label: str
    sid: int  # the speaker's number in kokoro-multi-lang-v1_0; another package numbers them otherwise


#: Read from the package's own table (k2-fsa.github.io, 2026-12-21). The two best graded American voices
#: and the best graded British woman, American man and British man, by the model's own VOICES.md.
DEVICE_VOICES: tuple[DeviceVoice, ...] = (
    DeviceVoice("af_heart", "Heart, American", 3),
    DeviceVoice("af_bella", "Bella, American", 2),
    DeviceVoice("bf_emma", "Emma, British", 21),
    DeviceVoice("am_michael", "Michael, American", 16),
    DeviceVoice("bm_george", "George, British", 26),
)
#: Codex 0.177.4's `thread/realtime/start` takes no voice: it speaks in the one set in ChatGPT, and
#: Athena does not change a setting of the person's account.
CHATGPT_VOICE = VoiceName(id="account", label="The voice set in your ChatGPT")

DEFAULT_RATE = 100
RATES = (80, 120)


def voices(engine: VoiceEngine) -> list[VoiceName]:
    if engine == "on_device":
        return [{"id": v.id, "label": v.label} for v in DEVICE_VOICES]
    return [CHATGPT_VOICE] if engine == "chatgpt" else []


def chosen_voice(engine: VoiceEngine, stored: str) -> str:
    """The stored voice when the engine still has it, else its first; "" while speaking is off."""
    ids = [v["id"] for v in voices(engine)]
    return stored if stored in ids else (ids[0] if ids else "")


def device_voice(voice_id: str) -> DeviceVoice:
    return next(v for v in DEVICE_VOICES if v.id == voice_id)
