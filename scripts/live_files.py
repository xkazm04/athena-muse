"""Puts the files of her ears and of her quick voice where a daemon looks for them, from a folder on this
computer: for trying the first meeting without a download (ADR 0112).

    uv run python scripts/live_files.py --from <the prototype's live folder> --data <a daemon's data folder>
        --part ears     # one of them only; both without it

The installer itself does it (`athena.voice.install`), with that folder in place of the network: the same
sizes and hashes, the same place, the same rename at the end. What stands there afterwards is what a download
would have left, and a file that is not the pinned one is not used. A daemon that runs on the data folder
finds them the next time it is asked (`GET /voice/live`).

The prototype has other names for some files, and the decoder in two pieces: `PLACES` says which is which.
The data folder of the Athena a person uses is refused, unless `--real` says that it is meant.
"""

from __future__ import annotations

import argparse
import sys
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import replace
from pathlib import Path
from typing import IO, cast

from athena.contracts import LivePart
from athena.errors import ApiError
from athena.link_bridge import default_data
from athena.voice.children import Children
from athena.voice.install import Installer, InstallFailure
from athena.voice.live import FOLDER, PARTS
from athena.voice.manifest import Package, VoicePart, package

#: Where a file lies in the prototype's folder. Every other one is `voice/` and its own name.
PLACES = {
    "ort-wasm-simd-threaded.jspi.wasm": ("run/ort-wasm-simd-threaded.jspi.wasm",),
    "silero-vad.onnx": ("ears/voice.onnx",),
    "smart-turn-v3.2-cpu.onnx": ("ears/turn.onnx",),
    "moonshine-encoder.onnx": ("ears/listen.onnx",),
    "moonshine-decoder.onnx": ("ears/write-1.bin", "ears/write-2.bin"),
}
#: The folder's name on every system (`link_bridge.default_data`).
APP = "ai.athena.meta"


class Joined:
    """Several files read as one."""

    def __init__(self, paths: list[Path]) -> None:
        self._left = [path.open("rb") for path in paths]

    def read(self, n: int = -1) -> bytes:
        while self._left:
            got = self._left[0].read(n)
            if got:
                return got
            self._left.pop(0).close()
        return b""

    def close(self) -> None:
        while self._left:
            self._left.pop().close()


def places(source: Path, name: str) -> list[Path]:
    return [source / place for place in PLACES.get(name, (f"voice/{name}",))]


def somebodys(data: Path) -> bool:
    """Whether this is the data folder of an Athena a person uses, or lies in one."""
    at = data.resolve()
    names = {at.name.casefold(), *(p.name.casefold() for p in at.parents)}
    return at == default_data().resolve() or APP in names


def put(
    source: Path, data: Path, part: LivePart, package_of: Callable[[VoicePart], Package | None] = package
) -> str | None:
    """Puts one part in its place. None once it is there and whole, else why it is not."""
    pinned = package_of(part)
    assert pinned is not None
    # Each file is asked for by its own name, which here is all the address it needs.
    local = replace(pinned, downloads=tuple(replace(d, url=d.keep[0]) for d in pinned.downloads))
    reading = ""

    @contextmanager
    def fetch(name: str) -> Iterator[IO[bytes]]:
        nonlocal reading
        reading = name
        paths = places(source, name)
        missing = [path for path in paths if not path.is_file()]
        if missing:
            raise InstallFailure(f"there is no {missing[0]}")
        joined = Joined(paths)
        try:
            yield cast("IO[bytes]", joined)
        finally:
            joined.close()

    root = data / FOLDER
    installer = Installer(
        root, Children(), lambda: None, parts=PARTS, fetch=fetch, package_of=lambda _: local
    )
    try:
        installer.start(part, local.size_mb)
    except ApiError as refused:
        return refused.reason
    while (now := installer.side(part))["state"] == "installing":
        time.sleep(0.05)
    return None if now["state"] == "ready" else f"{reading}: {now.get('reason', now['state'])}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="live_files")
    parser.add_argument("--from", dest="source", type=Path, required=True, help="the prototype's live folder")
    parser.add_argument("--data", type=Path, required=True, help="a daemon's data folder")
    parser.add_argument("--part", choices=PARTS, help="one part only")
    parser.add_argument("--real", action="store_true", help="also into the folder of the Athena you use")
    args = parser.parse_args(argv)
    if somebodys(args.data) and not args.real:
        print(f"{args.data} is the data folder of an Athena somebody uses. Name another.", file=sys.stderr)
        return 2
    failed = False
    for part in (args.part,) if args.part else PARTS:
        why = put(args.source, args.data, part)
        failed = failed or why is not None
        print(f"{part}: {'ready in ' + str(args.data / FOLDER / part) if why is None else why}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
