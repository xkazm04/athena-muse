"""Her picture, read from its bytes before anything draws it: a still WebP or PNG and nothing besides.

A picture file is a row of labelled boxes. All of them are looked at, so that nothing travels in it that no
picture needs (a place it was taken at, a text, bytes behind its end), and the size its cover names has to be
the size of what is inside. A window whose engine writes no WebP (WebKit's) writes a PNG under the same name,
so the bytes say what it is and never the name.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

from athena.athenas.refused import Refused

LEAST, MOST = 512, 2048  # points on a side

_PNG = b"\x89PNG\r\n\x1a\n"
#: The boxes of a still PNG: its size, colours, points, end, and how its colours are meant.
_PNG_BOXES = frozenset(b"IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP sBIT pHYs cICP".split())
_PNG_MOVES = frozenset(b"acTL fcTL fdAT".split())
_WEBP_BOXES = frozenset((b"VP8X", b"VP8 ", b"VP8L", b"ALPH", b"ICCP"))
_WEBP_MOVES = frozenset((b"ANIM", b"ANMF"))


@dataclass(frozen=True)
class Still:
    type: str  # its media type
    width: int
    height: int


def read(raw: bytes) -> Still:
    """What the picture is; refused when it is no still WebP or PNG, whole and with nothing besides."""
    if raw.startswith(_PNG):
        return _png(raw)
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return _webp(raw)
    raise Refused("picture")


def _png(raw: bytes) -> Still:
    at, size, points = len(_PNG), None, False
    while at + 12 <= len(raw):
        long, name = struct.unpack_from(">L4s", raw, at)
        if at + 12 + long > len(raw):
            raise Refused("picture")
        if name in _PNG_MOVES:
            raise Refused("picture_moves")
        if name not in _PNG_BOXES:
            raise Refused("picture_more")
        if (size is None) != (name == b"IHDR"):
            raise Refused("picture")
        if name == b"IHDR":
            if long != 13:
                raise Refused("picture")
            size = struct.unpack_from(">LL", raw, at + 8)
        points = points or name == b"IDAT"
        at += 12 + long
        if name == b"IEND":
            if at != len(raw):
                raise Refused("picture_more")
            if size is None or not points:
                break
            return Still("image/png", *size)
    raise Refused("picture")


def _inside(name: bytes, body: bytes) -> tuple[int, int]:
    """The size the points themselves have, whatever the cover says."""
    if name == b"VP8 " and body[3:6] == b"\x9d\x01\x2a" and len(body) >= 10 and not body[0] & 1:
        wide, high = struct.unpack_from("<HH", body, 6)
        return wide & 0x3FFF, high & 0x3FFF
    if name == b"VP8L" and len(body) >= 5 and body[0] == 0x2F:
        bits = int.from_bytes(body[1:5], "little")
        return (bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1
    raise Refused("picture")


def _webp(raw: bytes) -> Still:
    said = int.from_bytes(raw[4:8], "little") + 8
    if said != len(raw):
        raise Refused("picture_more" if said < len(raw) else "picture")
    at = 12
    cover = size = None
    while at < len(raw):
        if at + 8 > len(raw):
            raise Refused("picture")
        name, long = raw[at : at + 4], int.from_bytes(raw[at + 4 : at + 8], "little")
        body = raw[at + 8 : at + 8 + long]
        if len(body) != long:
            raise Refused("picture")
        if name in _WEBP_MOVES:
            raise Refused("picture_moves")
        if name not in _WEBP_BOXES:
            raise Refused("picture_more")
        if name == b"VP8X":
            if at != 12 or long != 10:
                raise Refused("picture")
            if body[0] & 0x02:
                raise Refused("picture_moves")
            cover = int.from_bytes(body[4:7], "little") + 1, int.from_bytes(body[7:10], "little") + 1
        elif name in (b"VP8 ", b"VP8L"):
            if size is not None:
                raise Refused("picture_more")
            size = _inside(name, body)
        at += 8 + long + (long & 1)
    if size is None or (cover is not None and cover != size) or at != len(raw):
        raise Refused("picture")
    return Still("image/webp", *size)
