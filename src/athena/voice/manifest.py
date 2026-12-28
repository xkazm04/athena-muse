"""What a voice can run on, declared once: where the words go, the voices, and every download, pinned.
Four parts have files of their own: the two sides the daemon runs a program for (`hear`, `speak`, ADR 0069),
and the two a window runs by itself while a conversation with her is open (`ears`, `voice`, ADR 0112).

A download is an address that names one version and the SHA-256 of the file at it. The hashes were
computed on 2026-12-21 from the files fetched from these addresses; GitHub's own digests and Hugging
Face's agreed. `tree` is the hash of the unpacked files that are kept (`install.tree_digest`), so what
is on the disk is checked against this file and never against a note the installer wrote.

Athena ships none of these files and links to none: the person downloads them from their makers, and
a program among them runs as one of its own. Their licences are in the ADRs.
"""

from __future__ import annotations

import hashlib
import platform
import sys
from dataclasses import dataclass
from typing import Literal

from athena.contracts import LivePart, VoiceDirection, VoiceEngine, VoiceName

#: Whatever has files of its own: a side of the voice, or a part a window runs by itself.
VoicePart = VoiceDirection | LivePart

#: The providers whose words or audio leave this computer; local-only refuses these.
LEAVES_DEVICE: frozenset[VoiceEngine] = frozenset({"chatgpt"})

MIB = 1024 * 1024


@dataclass(frozen=True)
class Download:
    """One pinned file. `keep` names what is taken out of an archive, each under `root` inside it: a
    file, or a folder with everything below it. A `file` is kept whole, as `keep[0]`. `url` is "" where the
    file has no public address yet."""

    url: str
    sha256: str
    size: int
    kind: Literal["file", "zip", "tar.bz2"]
    keep: tuple[str, ...]
    root: str = ""


@dataclass(frozen=True)
class Package:
    """Everything one part needs on this computer: its downloads, the program among them, the hash of
    the unpacked files, and their size on the disk. With no program the files count by that hash alone."""

    downloads: tuple[Download, ...]
    program: str | None
    tree: str
    unpacked: int

    @property
    def size(self) -> int:
        return sum(d.size for d in self.downloads)

    @property
    def size_mb(self) -> int:
        return round(self.size / MIB)

    @property
    def room(self) -> int:
        """What it takes on the disk while it is put in place: an archive stands beside what comes out of it
        for a moment, a file kept whole is only moved."""
        return self.unpacked + sum(d.size for d in self.downloads if d.kind != "file")

    @property
    def offered(self) -> bool:
        """Every file has an address to come from."""
        return all(d.url for d in self.downloads)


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


# --- what a window runs by itself (ADR 0112) ---------------------------------------------------------
# The same files on every system: the window runs them with ONNX Runtime Web, whose own two scripts ship with
# the app. The sizes and hashes of her ears were compared with their makers' on 2026-12-27. Licences:
# onnxruntime-web, Silero VAD and Moonshine MIT, Smart Turn BSD-2-Clause, Kokoro-82M Apache-2.0.


def _file(name: str, size: int, sha256: str, url: str = "") -> Download:
    return Download(url=url, sha256=sha256, size=size, kind="file", keep=(name,))


def _own(name: str, size: int, sha256: str) -> Download:
    """A file of a release of ours that holds files alone, none of them a version of Athena."""
    return _file(
        name, size, sha256, f"https://github.com/xkazm04/athena-muse/releases/download/voice-1/{name}"
    )


def files_alone(*downloads: Download) -> Package:
    """A package of files kept as they come, none of them a program: the hash of the whole folder follows
    from theirs (`install.tree_digest`)."""
    whole = hashlib.sha256()
    for name, sha256 in sorted((d.keep[0], d.sha256) for d in downloads):
        whole.update(f"{name}\0{sha256}\n".encode())
    return Package(downloads, None, whole.hexdigest(), sum(d.size for d in downloads))


_RUNTIME = _file(
    "ort-wasm-simd-threaded.jspi.wasm",
    17_920_659,
    "b89a3efceeb6df2ba29a66fef59f48fd7b7c22a62af54c3cfe05e63863a07fd5",
    "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.jspi.wasm",
)
_MOONSHINE = (
    "https://huggingface.co/onnx-community/moonshine-base-ONNX/resolve/"
    "b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad/onnx/"
)
#: Finds speech, judges whether a thought is whole, writes it down.
_EARS = files_alone(
    _RUNTIME,
    _file(
        "silero-vad.onnx",
        2_243_022,
        "a4a068cd6cf1ea8355b84327595838ca748ec29a25bc91fc82e6c299ccdc5808",
        "https://huggingface.co/onnx-community/silero-vad/resolve/"
        "e71cae966052b992a7eca6b17738916ce0eca4ec/onnx/model.onnx",
    ),
    _file(
        "smart-turn-v3.2-cpu.onnx",
        8_679_182,
        "2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f",
        "https://huggingface.co/pipecat-ai/smart-turn-v3/resolve/"
        "f766f81d3cfdf7737ac64aad813d91bbfd56bf93/smart-turn-v3.2-cpu.onnx",
    ),
    _file(
        "moonshine-encoder.onnx",
        20_513_063,
        "1dd9ab0a7f987113d30affcba5a068d11c8f90fa0223caa3e491ade431ad9751",
        f"{_MOONSHINE}encoder_model_quantized.onnx",
    ),
    _file(
        "moonshine-decoder.onnx",
        42_498_870,
        "cc9f3cd6698a369c6008b41aa60aa3fb3322e7f03c9bdf19d8e6b7200afca4f3",
        f"{_MOONSHINE}decoder_model_merged_quantized.onnx",
    ),
)
#: Says words nobody recorded: our own small version of Kokoro-82M, its large weights as numbers of 8 bits,
#: with five of its voices. The files are a release of this repository (scripts/release/voice.mjs), and
#: none is ever replaced under its address.
_QUICK_VOICE = files_alone(
    _RUNTIME,
    _own("graph.onnx", 1_517_502, "4ede73f1d0bdafc0e322c2487e18e851810c13f0e8df661911e37861ebd91fe5"),
    _own("index.json", 7_687, "65928275483096034ea9a4647c32ea1266df6a0f313f2d6f8591fd07be4efea0"),
    _own("w1.bin", 27_197_440, "532b89abe6602b7f7e1b8cce223322eb79d0e0dcf18f94efc3537165ad45105e"),
    _own("w2.bin", 27_197_440, "5ba2c710b885a4e777c54f1f21527fb8bdca13c2e8c650a883bb14adf2f55466"),
    _own("w3.bin", 27_062_272, "a2a02f881ea2b510718c0fc1b5fa86abd0740f4f17bf6d9f2e2332d96cbcef41"),
    _own("heart.bin", 522_240, "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b"),
    _own("bella.bin", 522_240, "f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b"),
    _own("emma.bin", 522_240, "669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73"),
    _own("george.bin", 522_240, "c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc"),
    _own("michael.bin", 522_240, "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1"),
)


def package(part: VoicePart) -> Package | None:
    """What this part downloads on this computer. None where no build is pinned: the two sides that run a
    program have one for Windows only. The hearing program has no ARM build, so an ARM computer runs the x64
    one."""
    if part == "ears":
        return _EARS
    if part == "voice":
        return _QUICK_VOICE
    if sys.platform != "win32":
        return None
    arch = "arm64" if platform.machine().lower() in ("arm64", "aarch64") else "x64"
    return _WHISPER if part == "hear" else _KOKORO[arch]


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
