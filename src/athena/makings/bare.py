"""A picture the person brings, with nothing in it but the picture (ADR 0192).

A photograph says more than it shows: where it was taken, with what, when, a small copy from before it was
cut, a second picture behind its end. All of that is taken out before the file is kept, so that it is neither
on the disk nor in what a drawing program gets. Done by structure alone, box by box, as `athenas/still.py`
reads one, and what may stay is named: whatever is not here goes. The points themselves are not touched.

What stays beside the points is what their colours mean (a colour profile, the marks of JFIF and Adobe), and
of a photograph how it is to be turned, written anew: a camera held upright writes a picture that lies on its
side. A file that cannot be followed from its beginning to its end is none.
"""

from __future__ import annotations

import re
import struct

from athena.athenas import still
from athena.athenas.refused import Refused


def bare(data: bytes) -> bytes | None:
    """The picture alone. None when it is no JPEG, PNG or WebP, or one whose parts cannot be followed."""
    if data.startswith(b"\xff\xd8\xff"):
        return _jpeg(data)
    out = None
    if data.startswith(_PNG):
        out = _png(data)
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        out = _webp(data)
    try:
        return out if out is not None and still.read(out) else None  # one still picture and nothing besides
    except Refused:
        return None


# --- JPEG ------------------------------------------------------------------------------------------------

#: What the points are read with: the frame, the tables, the scans. C8 is reserved and is in no file.
_JPEG_NEEDS = frozenset(range(0xC0, 0xE0)) - {0xC8, *range(0xD0, 0xDA)} | {0xDA, 0xDB}
_FRAMES = frozenset(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}
_APPS, _WORDS, _SCAN, _END = range(0xE0, 0xF0), 0xFE, 0xDA, 0xD9
#: Where the points of a scan end: at a mark that is neither a stuffed byte nor one of the scan's own.
_SCAN_ENDS = re.compile(rb"\xff[\x01-\xcf\xd8-\xfe]")
_PROFILE, _EXIF = b"ICC_PROFILE\0", b"Exif\0\0"


def _jpeg(data: bytes) -> bytes | None:
    out, at = [b"\xff\xd8"], 2
    turning: int | None = None
    framed = scanned = False
    while True:
        if data[at : at + 1] != b"\xff":
            return None
        while data[at : at + 1] == b"\xff":  # a mark may have any number of these before it
            at += 1
        mark = data[at : at + 1]
        if mark == bytes([_END]):
            if not (framed and scanned):
                return None
            out.append(b"\xff\xd9")  # whatever stands behind it stays behind
            first = 2 if out[1].startswith(b"\xff\xe0") else 1  # JFIF's own part is the first of all
            return b"".join([*out[:first], *_turned(turning or 1), *out[first:]])
        long = int.from_bytes(data[at + 1 : at + 3], "big")
        body = data[at + 3 : at + 1 + long]
        if not mark or long < 2 or len(body) != long - 2:
            return None
        name, at = mark[0], at + 1 + long
        if name in _APPS or name == _WORDS:
            if name == 0xE1 and turning is None and body.startswith(_EXIF):
                turning = _turning(body[len(_EXIF) :])
            body = _app(name, body)
            if not body:
                continue
        elif name not in _JPEG_NEEDS:
            return None
        out.append(bytes([0xFF, name]) + (len(body) + 2).to_bytes(2, "big") + body)
        framed = framed or name in _FRAMES
        if name == _SCAN:
            end = _SCAN_ENDS.search(data, at)
            if end is None:
                return None
            out.append(data[at : end.start()])
            at, scanned = end.start(), True


def _app(name: int, body: bytes) -> bytes:
    """What stays of an application's part: how the colours are meant. JFIF's own small copy goes."""
    if name == 0xE0 and body.startswith(b"JFIF\0") and len(body) >= 14:
        return body[:12] + b"\0\0"
    if name == 0xE2 and body.startswith(_PROFILE):
        return body
    if name == 0xEE and body.startswith(b"Adobe") and len(body) >= 12:
        return body[:12]
    return b""


def _turning(tiff: bytes) -> int:
    """How the picture is to be turned, 1 to 8, out of what the camera wrote; 1, as it is, when it does not
    say."""
    order = {b"II*\0": "<", b"MM\0*": ">"}.get(tiff[:4])
    try:
        if order is not None:
            (at,) = struct.unpack_from(f"{order}L", tiff, 4)
            (many,) = struct.unpack_from(f"{order}H", tiff, at)
            for n in range(many):
                tag, kind, count, value = struct.unpack_from(f"{order}HHLH", tiff, at + 2 + 12 * n)
                if (tag, kind, count) == (0x0112, 3, 1) and 1 <= value <= 8:
                    return int(value)
    except struct.error:
        pass
    return 1


def _turned(turning: int) -> list[bytes]:
    """An EXIF of our own that says the turning and nothing else; none for a picture that stands right."""
    if turning == 1:
        return []
    body = _EXIF + b"MM\0*" + struct.pack(">LHHHLHHL", 8, 1, 0x0112, 3, 1, turning, 0, 0)
    return [b"\xff\xe1" + (len(body) + 2).to_bytes(2, "big") + body]


# --- PNG -------------------------------------------------------------------------------------------------

_PNG = b"\x89PNG\r\n\x1a\n"
#: Its size, colours, points and end, and how the colours are meant.
_PNG_STAYS = frozenset(b"IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP sBIT pHYs cICP".split())


def _png(data: bytes) -> bytes | None:
    out, at = [_PNG], len(_PNG)
    while at + 12 <= len(data):
        long, name = struct.unpack_from(">L4s", data, at)
        whole = data[at : at + 12 + long]
        if len(whole) != 12 + long or (name == b"IEND" and long):
            return None
        if name in _PNG_STAYS:
            out.append(whole)
        elif not name[0] & 0x20:  # a part the picture cannot be read without, and nobody knows it
            return None
        at += len(whole)
        if name == b"IEND":
            return b"".join(out)
    return None


# --- WebP ------------------------------------------------------------------------------------------------

_WEBP_STAYS = frozenset((b"VP8X", b"VP8 ", b"VP8L", b"ALPH", b"ICCP"))
_KEPT_FLAGS = 0x30  # a colour profile, and points one can see through


def _webp(data: bytes) -> bytes | None:
    end, at = int.from_bytes(data[4:8], "little") + 8, 12
    if end > len(data):
        return None
    out = []
    while at < end:
        name, long = data[at : at + 4], int.from_bytes(data[at + 4 : at + 8], "little")
        body = data[at + 8 : at + 8 + long]
        if at + 8 + long > end:
            return None
        if name == b"VP8X" and long == 10:
            if body[0] & 0x02:
                return None  # it moves
            body = bytes([body[0] & _KEPT_FLAGS, 0, 0, 0]) + body[4:]
        if name in _WEBP_STAYS:
            out.append(name + long.to_bytes(4, "little") + body + b"\0" * (long & 1))
        at += 8 + long + (long & 1)
    inside = b"WEBP" + b"".join(out)
    return b"RIFF" + len(inside).to_bytes(4, "little") + inside
