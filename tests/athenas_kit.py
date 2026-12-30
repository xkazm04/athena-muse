"""What the tests of packaged Athenas share: a good package and every part of it to spoil, a zip written by
hand so that it can lie, a signing key of the tests' own, and a network that answers from memory.

Nothing here is a picture of anybody: `webp` and `png` are the first bytes of a picture and noise after them,
which is all the daemon ever looks at."""

from __future__ import annotations

import binascii
import copy
import io
import json
import random
import struct
import zlib
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from pathlib import Path
from typing import IO, Any

from nacl import signing
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.athenas import archive, trust
from athena.athenas.shelf import Shelf
from athena.people.keys import b64
from athena.server import create_app

TOKEN = "t"
#: The tests' own key, and a second one nobody trusts. Never one of the app's.
KEY = signing.SigningKey(bytes(range(32)))
OTHER_KEY = signing.SigningKey(bytes(range(1, 33)))
PUBLIC = b64(bytes(KEY.verify_key))
ID = "x-0123456789ab"
OTHER_ID = "x-ba9876543210"
W, H = 640, 800

# --- her picture ------------------------------------------------------------------------------------------


def _noise(count: int, seed: int) -> bytes:
    return random.Random(seed).randbytes(count)


def box(name: bytes, body: bytes) -> bytes:
    return name + struct.pack("<L", len(body)) + body + b"\0" * (len(body) & 1)


def points(width: int, height: int, seed: int = 1, size: int = 3000) -> bytes:
    return box(b"VP8 ", b"\x10\0\0\x9d\x01\x2a" + struct.pack("<HH", width, height) + _noise(size, seed))


def cover(width: int, height: int, flags: int = 0x20) -> bytes:
    wide, high = (width - 1).to_bytes(3, "little"), (height - 1).to_bytes(3, "little")
    return box(b"VP8X", bytes([flags, 0, 0, 0]) + wide + high)


def riff(*boxes: bytes) -> bytes:
    body = b"WEBP" + b"".join(boxes)
    return b"RIFF" + struct.pack("<L", len(body)) + body


def webp(width: int = W, height: int = H, seed: int = 1, size: int = 3000) -> bytes:
    """As Chrome's canvas writes one: a cover, how the colours are meant, the points."""
    return riff(cover(width, height), box(b"ICCP", _noise(456, 0)), points(width, height, seed, size))


def png_box(name: bytes, body: bytes) -> bytes:
    return struct.pack(">L", len(body)) + name + body + struct.pack(">L", binascii.crc32(name + body))


def png(width: int = W, height: int = H, *between: bytes) -> bytes:
    head = png_box(b"IHDR", struct.pack(">LL5B", width, height, 8, 6, 0, 0, 0))
    rows = png_box(b"IDAT", zlib.compress(_noise(2000, 3)))
    return b"\x89PNG\r\n\x1a\n" + head + b"".join(between) + rows + png_box(b"IEND", b"")


def film(seed: int = 1) -> bytes:
    return webp(1728, 2112, seed)


# --- what is said about her -------------------------------------------------------------------------------


def places(width: int = W, height: int = H) -> dict[str, Any]:
    x, y = (lambda v: round(v * width, 1)), (lambda v: round(v * height, 1))

    def row(at: float) -> list[float]:
        return [y(at + 0.002 * abs(i - 4)) for i in range(9)]

    def eye(at: float) -> dict[str, Any]:
        rows = {"crease": row(0.38), "rim": row(0.39), "shut": row(0.41)}
        return {"x": [x(at - 0.05), x(at + 0.05)], **rows, "iris": [x(at), y(0.4), 9.5]}

    return {
        "eyes": [eye(0.4), eye(0.6)],
        "mouth": {
            "x": [x(0.44), x(0.56)],
            "seam": row(0.55),
            "open": [x(0.45), x(0.55)],
            "top": row(0.545),
            "bottom": row(0.555),
            "fall": [4.0 * (1 - abs(i - 4) / 5) for i in range(9)],
            "end": y(0.6),
            "height": 24.5,
        },
        "chin": [x(0.5), y(0.62)],
        "crown": [x(0.5), y(0.12)],
        "heart": [x(0.5), y(0.9)],
    }


MADE: dict[str, Any] = {
    "recipe": "athena",
    "version": 1,
    "matter": "embers",
    "colour": "gold",
    "pose": "front",
    "crop": "bust",
    "face": "plane",
    "eyes": "iris",
    "heart": "chest",
}


def about(**said: Any) -> dict[str, Any]:
    """A good manifest; a value given as None is left out of it."""
    whole = {
        "format": "athena-package/1",
        "id": ID,
        "name": "Vesper",
        "line": "I hold still until you speak.",
        "seed": 7,
        "day": True,
        "width": W,
        "height": H,
        "places": places(),
        "matter": "embers",
        "made": copy.deepcopy(MADE),
        "hues": [38, 210, 300],
        "by": "Somebody",
        "licence": "CC-BY-4.0",
        **said,
    }
    return {k: v for k, v in whole.items() if v is not None}


def at(path: str, value: Any, whole: dict[str, Any] | None = None) -> dict[str, Any]:
    """The manifest with one value changed: `at("places.eyes.0.iris", 4)`. `...` takes the key away."""
    out = copy.deepcopy(whole or about())
    *way, last = path.split(".")
    spot: Any = out
    for step in way:
        spot = spot[int(step) if isinstance(spot, list) else step]
    key: Any = int(last) if isinstance(spot, list) else last
    if value is ...:
        del spot[key]
    else:
        spot[key] = value
    return out


def text(said: Any) -> bytes:
    return json.dumps(said).encode()


def files(said: dict[str, Any] | None = None, look: bytes | None = None, **more: bytes) -> dict[str, bytes]:
    out = {"manifest.json": text(said or about()), "look.webp": webp() if look is None else look}
    return {**out, **more}


def packed(said: dict[str, Any] | None = None, look: bytes | None = None, **more: bytes) -> bytes:
    """A package as a file."""
    return archive.write(files(said, look, **more))


# --- one with a program ------------------------------------------------------------------------------------

CODE = {
    "being.js": b"(window.AVATAR = window.AVATAR || {}).x = {};\n",
    "data/one.js": b"window.AVATAR_DATA = {};\n",
}


def with_code(said: dict[str, Any] | None = None, code: Mapping[str, bytes] = CODE) -> dict[str, bytes]:
    """The files of one that brings a program, not signed yet. Her manifest is as the app writes it."""
    from athena.athenas import manifest

    whole = {**about(matter=None), **(said or {}), "code": list(code)}
    ours = manifest.written(manifest.checked(text(whole), W, H))
    return {"manifest.json": ours, "look.webp": webp(), **code}


def sign(held: Mapping[str, bytes], key: signing.SigningKey = KEY) -> dict[str, bytes]:
    return {**held, trust.SIGNATURE: trust.signed({n: trust.sha256(d) for n, d in held.items()}, key)}


def signed(said: dict[str, Any] | None = None, code: Mapping[str, bytes] = CODE) -> bytes:
    return archive.write(sign(with_code(said, code)))


# --- a zip that can lie -------------------------------------------------------------------------------------


def zipped(
    parts: list[tuple[str | bytes, bytes, dict[str, Any]]],
    *,
    before: bytes = b"",
    between: bytes = b"",
    behind: bytes = b"",
    **end: Any,
) -> bytes:
    """A zip out of `(name, bytes, what is said about them)`. What is said is true unless it is given:
    `flags`, `method`, `crc`, `packed`, `size`, `look` (the attributes), `at`, `extra`, `comment`, `disk`,
    and `body` for the bytes themselves; with `front_` before it, only in front of the part. `end` does the
    same for the last lines: `count`, `here`, `listed` (where the list begins), `long`, `comment`, `disk`."""
    out, listed = io.BytesIO(), []
    out.write(before)
    for name, data, said in parts:
        raw = name if isinstance(name, bytes) else name.encode()
        method = said.get("method", 0)
        body = said.get("body", data)
        if method == 8 and "body" not in said:
            press = zlib.compressobj(9, zlib.DEFLATED, -15)
            body = press.compress(data) + press.flush()
        true = {"flags": 0, "crc": binascii.crc32(data), "packed": len(body), "size": len(data)}
        has = {**true, **{k: v for k, v in said.items() if not k.startswith("front_")}}
        front = {**has, **{k[6:]: v for k, v in said.items() if k.startswith("front_")}}
        here, extra = out.tell(), said.get("front_extra", b"")
        shown = front.get("name", raw)
        out.write(
            struct.pack(
                "<4s5H3L2H", b"PK\x03\x04", 20, front["flags"], front.get("method", method), 0, 33,
                front["crc"], front["packed"], front["size"], len(shown), len(extra),
            )
        )  # fmt: skip
        out.write(shown + extra + body + said.get("gap", b""))
        more, remark = said.get("extra", b""), said.get("comment", b"")
        listed.append(
            struct.pack(
                "<4s6H3L5H2L", b"PK\x01\x02", said.get("made", 20), 20, has["flags"], method, 0, 33,
                has["crc"], has["packed"], has["size"], len(raw), len(more), len(remark),
                said.get("disk", 0), 0, said.get("look", 0), said.get("at", here),
            )
            + raw + more + remark
        )  # fmt: skip
    out.write(between)
    where, rows = out.tell(), b"".join(listed)
    out.write(rows)
    count, remark = end.get("count", len(parts)), end.get("comment", b"")
    out.write(
        struct.pack(
            "<4s4H2LH", b"PK\x05\x06", end.get("disk", 0), 0, end.get("here", count), count,
            end.get("long", len(rows)), end.get("listed", where), len(remark),
        )
        + remark + behind
    )  # fmt: skip
    return out.getvalue()


def two(said: dict[str, Any] | None = None, **look: Any) -> list[tuple[str | bytes, bytes, dict[str, Any]]]:
    """The two parts of a good package for `zipped`: `said` about the manifest, the rest about her picture."""
    good = files()
    return [("manifest.json", good["manifest.json"], said or {}), ("look.webp", good["look.webp"], look)]


# --- a daemon with a shelf of the test's own ---------------------------------------------------------------


class Net:
    """The world outside as a dictionary: what each address answers. A test reads what was asked for."""

    def __init__(self, **bodies: bytes) -> None:
        self.bodies: dict[str, bytes | Exception] = dict(bodies)
        self.asked: list[str] = []

    @contextmanager
    def fetch(self, url: str) -> Iterator[IO[bytes]]:
        self.asked.append(url)
        body = self.bodies.get(url, OSError("nobody answers"))
        if isinstance(body, Exception):
            raise body
        yield io.BytesIO(body)


def shelf(daemon: Daemon, **own: Any) -> Shelf:
    """The daemon's shelf anew, as after a start, with a key, a catalogue or a network of the test's."""
    own = {"pinned": [PUBLIC], "fetch": Net().fetch, "downloads": lambda: None, **own}
    daemon.athenas = Shelf(daemon.settings, daemon.events, daemon.store, daemon.data_dir, **own)
    return daemon.athenas


def client_of(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


def install(on: Shelf, raw: bytes | None = None) -> str:
    """Opens and takes a package; answers her id."""
    return on.take(on.open(packed() if raw is None else raw)["offer"])["id"]


def left(data: Path) -> dict[str, bytes]:
    """Every file below the Athenas' folder."""
    root = data / "athenas"
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}
