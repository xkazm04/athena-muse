"""Which reader a file is for, by what it holds and never by what its name says it is (ADR NEXT-in)."""

from __future__ import annotations

from pathlib import Path

from athena.intake.parts import CHARS_MAX, Enough, Sink, Unreadable

HEAD = 4096
_OLD_OFFICE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_TABLES = frozenset({".csv", ".tsv", ".tab"})
_PAGES = frozenset({".html", ".htm", ".xhtml"})
#: Letters of up to four bytes, and the marks between them.
TEXT_BYTES_MAX = CHARS_MAX * 4


def is_picture(head: bytes) -> str:
    """The kind of picture, by how it begins: "png", "jpeg", "gif", "webp", "bmp", "tiff", "heic" or ""."""
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if head.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    if head[:2] == b"BM" and head[6:10] == b"\0\0\0\0":
        return "bmp"
    if head.startswith((b"II*\0", b"MM\0*")):
        return "tiff"
    if head[4:8] == b"ftyp" and head[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"avif", b"hevc"):
        return "heic"
    return ""


def _is_mail(head: bytes, suffix: str) -> bool:
    if suffix == ".eml":
        return True
    first = head.split(b"\n", 1)[0].split(b":", 1)[0].lower()
    heads = head.lower()
    known = (b"received", b"return-path", b"delivered-to", b"mime-version", b"from", b"message-id")
    return first in known and b"\nfrom:" in b"\n" + heads and b"\nsubject:" in heads and b"\ndate:" in heads


def any_file(path: Path, name: str, out: Sink, depth: int = 0) -> None:
    """Reads one file by what it holds, never by what its name says it is."""
    with path.open("rb") as f:
        head = f.read(HEAD)
    suffix = Path(name.lower()).suffix
    if b"%PDF-" in head[:1024]:
        from athena.intake import pdf

        pdf.read(path, out)
    elif head.startswith(b"PK"):
        from athena.intake import office

        with path.open("rb") as f:
            office.read(f, out)
    elif head.startswith(_OLD_OFFICE):
        raise Unreadable(_old(path))
    elif kind := is_picture(head):
        if not out.room():
            raise Unreadable("files.unread.picture")
        from athena.intake import draw

        data, mime = draw.photo(path, kind)
        out.picture("i", {}, data, mime)
    elif head.startswith(b"{\\rtf"):
        raise Unreadable("files.unread.save_as")
    elif _is_mail(head, suffix):
        from athena.intake import mail

        mail.read(path, out, depth)
    else:
        from athena.intake import text

        if not text.is_text(head):
            raise Unreadable("files.unread.kind")
        with path.open("rb") as f:
            data = f.read(TEXT_BYTES_MAX + 1)
        words, guessed = text.decoded(data)
        if suffix in _TABLES:
            text.table(words, out)
        elif suffix in _PAGES or head.lstrip()[:15].lower().startswith((b"<!doctype html", b"<html")):
            text.plain(text.of_page(words), out)
        else:
            text.plain(words, out)
        if guessed:
            out.unread("files.unread.letters")
        if len(data) > TEXT_BYTES_MAX:
            raise Enough("files.unread.too_much", chars=CHARS_MAX)


def _old(path: Path) -> str:
    """An office file of before 2007, a mail of Outlook's own, or one of today's behind a password: all
    three are kept in the same old box, which names what is in it."""
    with path.open("rb") as f:
        data = f.read(4_000_000)
    if "EncryptedPackage".encode("utf-16-le") in data:
        return "files.unread.password"
    if "__substg1.0_".encode("utf-16-le") in data:
        return "files.unread.outlook"
    return "files.unread.save_as"


def any_bytes(data: bytes, name: str, out: Sink, depth: int) -> None:
    """An attachment: read like a file, and what stops it stops only it."""
    held = out.folder / f"held{depth}"
    held.write_bytes(data)
    try:
        any_file(held, name, out, depth)
    except Unreadable as e:
        out.unread(e.code, **e.values)
    finally:
        held.unlink(missing_ok=True)
