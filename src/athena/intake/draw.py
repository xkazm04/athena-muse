"""A page or a photo made ready to be looked at: upright, grey and no larger than an engine looks at
(ADR NEXT-in). PDFium draws it, so this too is imported only in the program that reads one file.
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path
from typing import Any

import pypdfium2 as pdfium
import pypdfium2.raw as raw

from athena.intake.parts import Unreadable

#: The longer side of a picture that is sent; an engine makes a larger one this small itself.
SIDE_MAX = 1568
#: What one picture may weigh as it is sent, and its longest side when it is sent as it came.
BYTES_MAX = 3_700_000
AS_IT_IS_MAX = 8000


def png(wide: int, high: int, stride: int, grey: bytes) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    lines = b"".join(b"\0" + grey[y * stride : y * stride + wide] for y in range(high))
    head = struct.pack(">IIBBBBB", wide, high, 8, 0, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", head)
        + chunk(b"IDAT", zlib.compress(lines))
        + chunk(b"IEND", b"")
    )


def page(of: Any) -> bytes:
    """One page of a PDF as a picture."""
    longer = max(of.get_width(), of.get_height(), 1.0)
    bitmap = of.render(scale=SIDE_MAX / longer, grayscale=True)
    try:
        return png(bitmap.width, bitmap.height, bitmap.stride, bytes(bitmap.buffer))
    finally:
        bitmap.close()


def photo(path: Path, kind: str) -> tuple[bytes, str]:
    """A picture file as it is sent, and its media type. A JPEG that is too large or lies on its side is
    drawn anew; the others go as they are when an engine takes them so."""
    data = path.read_bytes()
    if kind == "jpeg":
        turned, longer = _jpeg(data)
        if turned == 0 and longer <= SIDE_MAX and len(data) <= BYTES_MAX:
            return _bare(data), "image/jpeg"
        return _redrawn(path, turned), "image/png"
    if kind not in ("png", "webp", "gif"):
        raise Unreadable("files.unread.picture_kind")
    if len(data) > BYTES_MAX or (kind == "png" and max(struct.unpack(">II", data[16:24])) > AS_IT_IS_MAX):
        raise Unreadable("files.unread.picture_large")
    return data, f"image/{kind}"


def _redrawn(path: Path, turned: int) -> bytes:
    doc = pdfium.PdfDocument.new()
    try:
        image = pdfium.PdfImage.new(doc)
        image.load_jpeg(path)
        wide, high = image.get_px_size()
        sheet = doc.new_page(wide, high)
        image.set_matrix(pdfium.PdfMatrix().scale(wide, high))
        sheet.insert_obj(image)
        sheet.gen_content()
        raw.FPDFPage_SetRotation(sheet, turned // 90)
        return page(sheet)
    except (pdfium.PdfiumError, ValueError) as e:
        raise Unreadable("files.unread.damaged") from e
    finally:
        doc.close()


#: What a camera writes of how it was held, as the turn that sets the picture upright. Mirrored ones, which
#: no camera takes, are left as they are.
_TURNS = {3: 180, 6: 90, 8: 270}


def _jpeg(data: bytes) -> tuple[int, int]:
    """(the turn that sets it upright, its longer side), from its head alone."""
    turned, at = 0, 2
    while at + 9 < len(data) and data[at] == 0xFF:
        mark, size = data[at + 1], int.from_bytes(data[at + 2 : at + 4], "big")
        if mark == 0xE1 and data[at + 4 : at + 10] == b"Exif\0\0":
            turned = _TURNS.get(_orientation(data[at + 10 : at + 2 + size]), 0)
        elif 0xC0 <= mark <= 0xCF and mark not in (0xC4, 0xC8, 0xCC):
            return turned, max(struct.unpack(">HH", data[at + 5 : at + 9]))
        elif mark == 0xDA:
            break
        at += 2 + size
    raise Unreadable("files.unread.damaged")


def _bare(data: bytes) -> bytes:
    """A JPEG without what its camera wrote beside the picture: where and when it was taken, and by what."""
    out, at = bytearray(data[:2]), 2
    while at + 4 <= len(data) and data[at] == 0xFF and data[at + 1] != 0xDA:
        mark, end = data[at + 1], at + 2 + int.from_bytes(data[at + 2 : at + 4], "big")
        if mark != 0xFE and not (0xE1 <= mark <= 0xEF and mark != 0xEE):  # 0xEE says how its colours are kept
            out += data[at:end]
        at = end
    return bytes(out) + data[at:]


def _orientation(tiff: bytes) -> int:
    order = {b"II": "<", b"MM": ">"}.get(tiff[:2])
    try:
        if order is None:
            return 1
        start = struct.unpack(f"{order}I", tiff[4:8])[0]
        for i in range(struct.unpack(f"{order}H", tiff[start : start + 2])[0]):
            entry = tiff[start + 2 + 12 * i : start + 14 + 12 * i]
            if struct.unpack(f"{order}H", entry[:2])[0] == 0x0112:
                return int(struct.unpack(f"{order}H", entry[8:10])[0])
    except struct.error:
        pass
    return 1
