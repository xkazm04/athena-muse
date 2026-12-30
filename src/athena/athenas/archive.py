"""The file an Athena travels in: a zip read by hand, so that nothing is in it that was not looked at.

A zip says everything twice, in front of each part and in a list at its end, and programs differ in which of
the two they believe; bytes between, before and behind are seen by none. So here the file has to be gapless:
part after part from the first byte, the list, its end, and both tellings the same. Only parts as they are
and deflated ones are read. Links, folders, passwords, extra fields, comments and files split over several
disks are refused, each by its name. What a part unpacks to is held to what it said, while it is unpacked.

Everything the app writes (`write`) reads back; a file packed again by another program may not, and its
sentence says so.
"""

from __future__ import annotations

import io
import stat
import struct
import zipfile
import zlib
from collections.abc import Mapping
from dataclasses import dataclass

from athena.athenas.refused import Refused, too_big

#: The largest package there is: twice the largest of the fourteen (8 MB), for one that brings a program.
BYTES_MAX = 16_000_000
FILES_MAX = 64
#: How much larger a part may be unpacked than packed. A real manifest is about five times, a script eight.
RATIO_MAX = 50

_END = struct.Struct("<4s4H2LH")
_LISTED = struct.Struct("<4s6H3L5H2L")
_PART = struct.Struct("<4s5H3L2H")
_LOCKED = 0x2041  # a password, in its three ways
_HARMLESS = 0x0806  # how hard it was packed, and names in UTF-8
_DOS_FOLDER, _DOS_LINK = 0x10, 0x400


@dataclass(frozen=True)
class Part:
    name: str
    at: int  # where its bytes begin
    packed: int
    size: int
    crc: int
    deflated: bool


def _name(raw: bytes) -> str:
    try:
        name = raw.decode("ascii")
    except UnicodeDecodeError:
        raise Refused("stranger") from None
    if name.endswith("/"):
        raise Refused("folder")
    if any(ord(c) < 32 for c in name) or "\\" in name or ":" in name or name.startswith("/"):
        raise Refused("link")
    if any(p in ("", ".", "..") for p in name.split("/")):
        raise Refused("link")
    return name


def _attributes(value: int) -> None:
    kind = stat.S_IFMT(value >> 16)
    if value & _DOS_FOLDER or kind == stat.S_IFDIR:
        raise Refused("folder")
    if value & _DOS_LINK or kind not in (0, stat.S_IFREG):
        raise Refused("link")


def _end(raw: bytes) -> tuple[int, int, int]:
    """How many parts there are, and where their list begins and ends."""
    if len(raw) > BYTES_MAX:
        raise too_big(BYTES_MAX)
    begins, last = raw.startswith(b"PK\x03\x04"), raw.rfind(b"PK\x05\x06")
    if last < 0 or len(raw) == _END.size:  # no zip, or one with nothing in it
        raise Refused("damaged" if begins else "nothing")
    if last != len(raw) - _END.size or not begins:
        raise Refused("hidden" if len(raw) > last + _END.size or not begins else "damaged")
    _, disk, first, here, count, size, at, comment = _END.unpack_from(raw, last)
    if comment:
        raise Refused("damaged")
    if disk or first or here != count or 0xFFFF in (here, count) or 0xFFFFFFFF in (size, at):
        raise Refused("packing")
    if at + size != last:
        raise Refused("hidden" if at + size < last else "damaged")
    if count > FILES_MAX:
        raise Refused("many")
    return count, at, last


def parts(raw: bytes) -> list[Part]:
    """What is in the file, every rule about the file itself held; nothing is unpacked yet."""
    count, at, last = _end(raw)
    listed, out = at, []
    expects = total = 0
    names: set[str] = set()
    for _ in range(count):
        if at + _LISTED.size > last:
            raise Refused("damaged")
        sign, _, *same, n, extra, comment, disk, _, look, off = _LISTED.unpack_from(raw, at)
        _, flags, method, _, _, crc, packed, size = same  # told in front of the part as well
        at += _LISTED.size
        if sign != b"PK\x01\x02" or at + n > last:
            raise Refused("damaged")
        if flags & _LOCKED:
            raise Refused("locked")
        if flags & ~_HARMLESS or method not in (0, 8) or disk or 0xFFFFFFFF in (packed, size, off):
            raise Refused("packing")
        raw_name = raw[at : at + n]
        at += n
        if extra or comment:
            raise Refused("hidden")
        name = _name(raw_name)
        _attributes(look)
        if name.lower() in names:
            raise Refused("twice")
        names.add(name.lower())
        total += size
        if total > BYTES_MAX:
            raise too_big(BYTES_MAX)
        if size > RATIO_MAX * max(packed, 1):
            raise Refused("swells")
        if off != expects:
            raise Refused("hidden" if off > expects else "two_tales")
        if off + _PART.size + n > listed or raw[off : off + 4] != b"PK\x03\x04":
            raise Refused("damaged")
        again = _PART.unpack_from(raw, off)
        if [*again[1:9]] != same or again[9] != n:
            raise Refused("two_tales")
        if again[10]:
            raise Refused("hidden")
        begins = off + _PART.size + n
        if raw[begins - n : begins] != raw_name:
            raise Refused("two_tales")
        expects = begins + packed
        if expects > listed:
            raise Refused("damaged")
        out.append(Part(name, begins, packed, size, crc, method == 8))
    if at != last or expects != listed:
        raise Refused("hidden")
    if not out:
        raise Refused("nothing")
    return out


def unpack(raw: bytes, part: Part) -> bytes:
    """One part's bytes, never more than it said it holds."""
    held = raw[part.at : part.at + part.packed]
    if part.deflated:
        machine = zlib.decompressobj(-15)
        try:
            data = machine.decompress(held, part.size + 1)
        except zlib.error:
            raise Refused("damaged") from None
        if len(data) > part.size:
            raise Refused("swells")
        if not machine.eof or machine.unconsumed_tail:
            raise Refused("damaged")
        if machine.unused_data:
            raise Refused("hidden")
    else:
        data = held
    if len(data) != part.size:
        raise Refused("two_tales")
    if zlib.crc32(data) != part.crc:
        raise Refused("damaged")
    return data


def write(files: Mapping[str, bytes]) -> bytes:
    """The same files give the same bytes on every computer and at every hour."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for name, data in files.items():
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 0
            info.compress_type = (
                zipfile.ZIP_STORED if name.endswith((".webp", ".png")) else zipfile.ZIP_DEFLATED
            )
            z.writestr(info, data)
    return out.getvalue()
