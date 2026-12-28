"""A PDF's words, page by page and line by line (ADR NEXT-in).

PDFium reads it. It is a program of another language that reads what strangers wrote, so this is imported
only in the program that reads one file and ends with it (`athena.intake.worker`), never in the daemon.
"""

from __future__ import annotations

import ctypes
from pathlib import Path
from typing import Any

import pypdfium2 as pdfium
import pypdfium2.raw as raw

from athena.intake import draw
from athena.intake.parts import NAMED_MAX, PAGES_MAX, Sink, Unreadable

#: A page with fewer letters than this and a picture on it is a scan with a line of the scanner's on it.
WORDS_MIN = 40
#: The share of letters without a meaning at which a page's words are taken for no words: its fonts do not
#: say which letters they draw.
GARBLED = 0.2
#: A picture on a page of words is named when it covers this share of the page; a logo does not.
PICTURE_SHARE = 0.12


def _garbled(text: str) -> bool:
    letters = [c for c in text if not c.isspace()]
    strange = sum(1 for c in letters if c == "\ufffd" or "\ue000" <= c <= "\uf8ff" or c < " ")
    return bool(letters) and strange / len(letters) > GARBLED


def _large_pictures(page: Any) -> int:
    area = page.get_width() * page.get_height()
    found = 0
    for thing in page.get_objects(filter=[raw.FPDF_PAGEOBJ_IMAGE], max_depth=3):
        try:
            left, bottom, right, top = thing.get_bounds()
        except pdfium.PdfiumError:
            continue
        found += (right - left) * (top - bottom) >= PICTURE_SHARE * area
    return found


def _annotation(annot: Any, key: bytes) -> str:
    size = raw.FPDFAnnot_GetStringValue(annot, key, None, 0)
    if not 2 < size < 1_000_000:
        return ""
    buffer = ctypes.create_string_buffer(size)
    raw.FPDFAnnot_GetStringValue(annot, key, ctypes.cast(buffer, ctypes.POINTER(raw.FPDF_WCHAR)), size)
    return buffer.raw[: size - 2].decode("utf-16-le", "replace")


def _written_on(page: Any, n: int, out: Sink) -> bool:
    """What was typed into a form's fields and noted on the page, which are no part of its text."""
    found = False
    for i in range(min(raw.FPDFPage_GetAnnotCount(page), 5000)):
        annot = raw.FPDFPage_GetAnnot(page, i)
        if not annot:
            continue
        field = raw.FPDFAnnot_GetSubtype(annot) == raw.FPDF_ANNOT_WIDGET
        words = _annotation(annot, b"V" if field else b"Contents")
        raw.FPDFPage_CloseAnnot(annot)
        if words.strip():
            found = True
            aside = "field" if field else "comment"
            out.part(f"p{n}#{aside}{i + 1}", {"page": n, "aside": aside}, words)
    return found


def read(path: Path, out: Sink) -> None:
    try:
        doc = pdfium.PdfDocument(path)
    except pdfium.PdfiumError as e:
        locked = getattr(e, "err_code", None) == raw.FPDF_ERR_PASSWORD
        raise Unreadable("files.unread.password" if locked else "files.unread.damaged") from e
    try:
        pages = len(doc)
        broken: list[int] = []
        looked: list[int] = []  # pages that are a picture, past those that are looked at
        pictures = 0
        for i in range(min(pages, PAGES_MAX)):
            n = i + 1
            try:
                page = doc[i]
                text_page = page.get_textpage()
                text = text_page.get_text_range(errors="replace") if text_page.count_chars() else ""
                large = _large_pictures(page)
            except pdfium.PdfiumError:
                broken.append(n)
                continue
            written = _written_on(page, n, out)
            words = sum(1 for c in text if not c.isspace())
            scan = _garbled(text) or (words < WORDS_MIN and large > 0)
            if scan or (not words and not written and _drawn(page)):
                if out.room():
                    out.picture(f"p{n}.i", {"page": n}, draw.page(page), "image/png")
                else:
                    looked.append(n)
            else:
                pictures += large
            if not _garbled(text):
                lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
                for m, line in enumerate((x for x in lines if x.strip()), 1):
                    out.part(f"p{n}.{m}", {"page": n, "line": m}, line)
            text_page.close()
            page.close()
        if looked:
            out.unread("files.unread.scans", n=len(looked), pages=_ranges(looked))
        if broken:
            out.unread("files.unread.pages", n=len(broken), pages=_ranges(broken))
        if pictures:
            out.unread("files.unread.pictures", n=pictures)
        if pages > PAGES_MAX:
            out.unread("files.unread.pages_after", n=pages - PAGES_MAX, read=PAGES_MAX)
        if held := doc.count_attachments():
            out.unread("files.unread.held", n=held)
    finally:
        doc.close()


def _drawn(page: Any) -> bool:
    """Whether a page without a word has anything on it: words drawn as shapes are read by looking."""
    return next(iter(page.get_objects(max_depth=1)), None) is not None


def _ranges(pages: list[int]) -> list[str]:
    """[1, 2, 3, 7] as ["1-3", "7"], as many as one sentence names."""
    out: list[list[int]] = []
    for n in pages:
        if out and n == out[-1][1] + 1:
            out[-1][1] = n
        else:
            out.append([n, n])
    return [f"{a}-{b}" if b > a else str(a) for a, b in out[:NAMED_MAX]]
