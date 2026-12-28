"""Invented files of every kind she reads, made here byte by byte (ADR NEXT-in)."""

from __future__ import annotations

import io
import re
import struct
import time
import zipfile
import zlib
from email.message import EmailMessage
from typing import Any
from xml.sax.saxutils import escape, quoteattr

from athena.app import Daemon
from athena.contracts import FileItem, FilePart
from athena.intake import reading

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
P = 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
R = f'xmlns:r="{RNS}"'


# --- into a project ----------------------------------------------------------------------------------


def put(daemon: Daemon, space: str, name: str, data: bytes) -> FileItem:
    """Keeps a file and begins to read it, as the window's drop does."""
    part = daemon.files.incoming(space) / "up_test"
    part.write_bytes(data)
    return reading.begin(daemon, space, daemon.files.ingest(space, part, name, "you"))


def settled(daemon: Daemon, item: FileItem, seconds: float = 60) -> FileItem:
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        now = daemon.files.get(item["space_id"], item["id"])
        if now.get("reading") != "waiting":
            return now
        time.sleep(0.02)
    raise AssertionError(f"{item['name']} still waits")


def read(daemon: Daemon, space: str, name: str, data: bytes) -> tuple[FileItem, list[FilePart]]:
    item = settled(daemon, put(daemon, space, name, data))
    return item, reading.parts(daemon, space, item["id"])["parts"]


def by_place(parts: list[FilePart]) -> dict[str, str]:
    return {p["at"]: p["text"] for p in parts}


def unread(item: FileItem) -> list[str]:
    """The codes of what could not be read, the attachment's own inside `within`."""
    out = []
    for p in item.get("unread_code", []):
        code: Any = p
        while code["code"] == "files.unread.within":
            code = code["values"]["what"]
        out.append(code["code"].removeprefix("files.unread."))
    return out


# --- office files --------------------------------------------------------------------------------------


def zipped(parts: dict[str, str | bytes]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in parts.items():
            z.writestr(name, data)
    return out.getvalue()


def rels(targets: dict[str, tuple[str, str]]) -> str:
    items = "".join(
        f'<Relationship Id="{i}" Type="{RNS}/{kind}" Target="{to}"/>' for i, (kind, to) in targets.items()
    )
    space = "http://schemas.openxmlformats.org/package/2006/relationships"
    return f'<Relationships xmlns="{space}">{items}</Relationships>'


def _package(main: str, parts: dict[str, str | bytes]) -> bytes:
    return zipped(
        {
            "[Content_Types].xml": "<Types/>",
            "_rels/.rels": rels({"r1": ("officeDocument", main)}),
            **parts,
        }
    )


def para(text: str, look: str = "") -> str:
    """A paragraph; `look` is what stands in its run's properties ("<w:vanish/>")."""
    return f'<w:p><w:r><w:rPr>{look}</w:rPr><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>'


WHITE = '<w:color w:val="FFFFFF"/>'


def docx(*body: str | list[list[str]], comments: list[str] | None = None, **more: str | bytes) -> bytes:
    """A Word file. A string of XML goes in as it is, any other as a paragraph, a list of rows as a table."""
    out = []
    for piece in body:
        if isinstance(piece, list):
            rows = "".join(
                "<w:tr>" + "".join(f"<w:tc>{para(c)}</w:tc>" for c in row) + "</w:tr>" for row in piece
            )
            out.append(f"<w:tbl>{rows}</w:tbl>")
        else:
            out.append(piece if piece.startswith("<") else para(piece))
    parts: dict[str, str | bytes] = {
        "word/document.xml": f"<w:document {W}><w:body>{''.join(out)}</w:body></w:document>"
    }
    if comments:
        said = "".join(f"<w:comment>{para(c)}</w:comment>" for c in comments)
        parts["word/comments.xml"] = f"<w:comments {W}>{said}</w:comments>"
        parts["word/_rels/document.xml.rels"] = rels({"c": ("comments", "comments.xml")})
    return _package("word/document.xml", {**parts, **{k.replace("__", "/"): v for k, v in more.items()}})


#: The styles of a cell in `xlsx`: plain, a day, a share, a day and a time.
DAY, SHARE, MOMENT = 1, 2, 3
_STYLES = (
    f'<styleSheet {S}><numFmts count="1"><numFmt numFmtId="170" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts>'
    '<cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="9"/><xf numFmtId="170"/></cellXfs>'
    "</styleSheet>"
)


def cell(ref: str, value: Any) -> str:
    """A number, words, (number, style), or {"f": formula, "v": the value kept for it, or None}."""
    if isinstance(value, dict):
        kept = "" if value["v"] is None else f"<v>{value['v']}</v>"
        return f'<c r="{ref}"><f>{escape(value["f"])}</f>{kept}</c>'
    if isinstance(value, tuple):
        return f'<c r="{ref}" s="{value[1]}"><v>{value[0]}</v></c>'
    if isinstance(value, str):
        return f'<c r="{ref}" t="inlineStr"><is><t>{escape(value)}</t></is></c>'
    return f'<c r="{ref}"><v>{value}</v></c>'


def xlsx(sheets: dict[str, dict[str, Any]], notes: dict[str, str] | None = None) -> bytes:
    """An Excel file: for each sheet its cells by name. `notes`: comments on the first sheet's cells."""
    parts: dict[str, str | bytes] = {"xl/styles.xml": _STYLES}
    links = {"st": ("styles", "styles.xml")}
    named = ""
    for n, (name, cells) in enumerate(sheets.items(), 1):
        rows: dict[int, list[str]] = {}
        for ref, value in cells.items():
            rows.setdefault(int(ref.lstrip("ABCDEFGHIJKLMNOPQRSTUVWXYZ")), []).append(cell(ref, value))
        lines = "".join(f'<row r="{r}">{"".join(c)}</row>' for r, c in sorted(rows.items()))
        parts[f"xl/worksheets/sheet{n}.xml"] = f"<worksheet {S}><sheetData>{lines}</sheetData></worksheet>"
        links[f"s{n}"] = ("worksheet", f"worksheets/sheet{n}.xml")
        named += f'<sheet name={quoteattr(name)} sheetId="{n}" r:id="s{n}"/>'
    if notes:
        said = "".join(
            f'<comment ref="{r}"><text><t>{escape(t)}</t></text></comment>' for r, t in notes.items()
        )
        parts["xl/comments1.xml"] = f"<comments {S}><commentList>{said}</commentList></comments>"
        parts["xl/worksheets/_rels/sheet1.xml.rels"] = rels({"n": ("comments", "../comments1.xml")})
    parts["xl/workbook.xml"] = f"<workbook {S} {R}><sheets>{named}</sheets></workbook>"
    parts["xl/_rels/workbook.xml.rels"] = rels(links)
    return _package("xl/workbook.xml", parts)


def pptx(slides: list[list[str]], notes: dict[int, str] | None = None) -> bytes:
    def lines(words: list[str]) -> str:
        return "".join(f"<a:p><a:r><a:t>{escape(w)}</a:t></a:r></a:p>" for w in words)

    parts: dict[str, str | bytes] = {}
    links, order = {}, ""
    for n, words in enumerate(slides, 1):
        parts[f"ppt/slides/slide{n}.xml"] = f"<p:sld {P} {A}>{lines(words)}</p:sld>"
        links[f"s{n}"] = ("slide", f"slides/slide{n}.xml")
        order += f'<p:sldId id="{255 + n}" r:id="s{n}"/>'
        if note := (notes or {}).get(n):
            parts[f"ppt/notesSlides/notes{n}.xml"] = f"<p:notes {P} {A}>{lines([note])}</p:notes>"
            to = {"n": ("notesSlide", f"../notesSlides/notes{n}.xml")}
            parts[f"ppt/slides/_rels/slide{n}.xml.rels"] = rels(to)
    parts["ppt/presentation.xml"] = (
        f"<p:presentation {P} {R}><p:sldIdLst>{order}</p:sldIdLst></p:presentation>"
    )
    parts["ppt/_rels/presentation.xml.rels"] = rels(links)
    return _package("ppt/presentation.xml", parts)


# --- PDF -------------------------------------------------------------------------------------------------


def _objects(objects: list[bytes], trailer: str = "") -> bytes:
    out, at = b"%PDF-1.7\n", []
    for n, body in enumerate(objects, 1):
        at.append(len(out))
        out += b"%d 0 obj\n" % n + body + b"\nendobj\n"
    start = len(out)
    table = "".join(f"{o:010d} 00000 n \n" for o in at)
    size = len(objects) + 1
    end = f"xref\n0 {size}\n0000000000 65535 f \n{table}trailer\n<</Size {size}/Root 1 0 R{trailer}>>\n"
    return out + end.encode() + f"startxref\n{start}\n%%EOF".encode()


def _stream(data: bytes, head: str = "") -> bytes:
    packed = zlib.compress(data)
    return f"<<{head}/Filter/FlateDecode/Length {len(packed)}>>stream\n".encode() + packed + b"\nendstream"


def _drawn(line: str) -> str:
    """A line as it lies on the page from left to right: Arabic runs the other way, its figures do not."""
    if not re.search("[\u0600-\u06ff]", line):
        return line
    runs = re.findall(r"[0-9A-Za-z][0-9A-Za-z/.:$-]*|.", line)
    return "".join(reversed(runs))


def pdf(
    pages: list[list[str]],
    *,
    white: str = "",
    scans: dict[int, tuple[int, int, bytes]] | None = None,
    notes: dict[int, str] | None = None,
) -> bytes:
    """A PDF: the lines of each page, in any alphabet. `white`: words in white at the foot of the first
    page. `scans`: a page by its number that is one grey picture (width, height, bytes). `notes`: a comment
    on a page."""
    letters = sorted(
        {ord(c) for page in [*pages, [white]] for line in page for c in line if ord(c) < 0x10000}
    )
    blocks = [letters[i : i + 100] for i in range(0, len(letters), 100)]
    unicode_map = "".join(
        f"{len(b)} beginbfchar\n" + "".join(f"<{c:04X}><{c:04X}>\n" for c in b) + "endbfchar\n"
        for b in blocks
    )
    to_unicode = (
        "/CIDInit/ProcSet findresource begin 12 dict begin begincmap/CMapType 2 def\n"
        f"1 begincodespacerange<0000><FFFF>endcodespacerange\n{unicode_map}endcmap end end"
    )
    objects: list[bytes] = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"",
        b"<</Type/Font/Subtype/Type0/BaseFont/Arial/Encoding/Identity-H/DescendantFonts[4 0 R]"
        b"/ToUnicode 5 0 R>>",
        b"<</Type/Font/Subtype/CIDFontType2/BaseFont/Arial/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)"
        b"/Supplement 0>>/FontDescriptor 6 0 R/DW 550>>",
        _stream(to_unicode.encode()),
        b"<</Type/FontDescriptor/FontName/Arial/Flags 32/FontBBox[0 -200 1000 900]/ItalicAngle 0/Ascent 900"
        b"/Descent -200/CapHeight 700/StemV 80>>",
    ]

    def add(body: bytes) -> int:
        objects.append(body)
        return len(objects)

    def show(line: str, y: int) -> str:
        return f"BT /F 11 Tf 50 {y} Td <{_drawn(line).encode('utf-16-be').hex()}> Tj ET\n"

    kids = []
    for n, lines in enumerate(pages, 1):
        drawn = "".join(show(line, 790 - 14 * i) for i, line in enumerate(lines))
        if white and n == 1:
            drawn += "1 1 1 rg\n" + show(white, 20)
        resources = "/Font<</F 3 0 R>>"
        if scans and n in scans:
            wide, high, grey = scans[n]
            grey8 = "/ColorSpace/DeviceGray/BitsPerComponent 8"
            head = f"/Type/XObject/Subtype/Image/Width {wide}/Height {high}{grey8}"
            image = add(_stream(grey, head))
            resources += f"/XObject<</I {image} 0 R>>"
            drawn += "q 595 0 0 842 0 0 cm /I Do Q\n"
        content = add(_stream(drawn.encode()))
        annots = ""
        if notes and n in notes:
            said = notes[n].encode("utf-16-be").hex()
            note = add(f"<</Type/Annot/Subtype/Text/Rect[10 10 30 30]/Contents<FEFF{said}>>>".encode())
            annots = f"/Annots[{note} 0 R]"
        size = "/MediaBox[0 0 595 842]"
        drawn_by = f"/Resources<<{resources}>>/Contents {content} 0 R"
        page = f"<</Type/Page/Parent 2 0 R{size}{drawn_by}{annots}>>"
        kids.append(add(page.encode()))
    named = " ".join(f"{k} 0 R" for k in kids)
    objects[1] = f"<</Type/Pages/Count {len(kids)}/Kids[{named}]>>".encode()
    return _objects(objects)


def locked_pdf() -> bytes:
    """One behind a password nobody has."""
    locked = (
        "/Encrypt<</Filter/Standard/V 1/R 2/O<" + "ab" * 32 + ">/U<" + "cd" * 32 + ">/P -4>>/ID[<00><00>]"
    )
    pages = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Count 0/Kids[]>>"]
    return _objects(pages, locked)


#: A page that is one grey picture, for `scans`.
SCAN = (20, 28, b"\x90" * 560)


# --- mail and pictures ----------------------------------------------------------------------------------


def eml(body: str, attached: dict[str, bytes] | None = None, html: str = "", **head: str) -> bytes:
    message = EmailMessage()
    names = {"From": "Rana Haddad <rana@clinic.example>", "To": "me@home.example", "Subject": "Your visit"}
    for name, value in {**names, "Date": "Mon, 05 Jan 2026 10:00:00 +0000", **head}.items():
        message[name] = value
    message.set_content(body)
    if html:
        message.add_alternative(html, subtype="html")
    for name, data in (attached or {}).items():
        message.add_attachment(data, maintype="application", subtype="octet-stream", filename=name)
    return message.as_bytes()


def png(wide: int = 8, high: int = 8, says: str = "") -> bytes:
    """A grey picture. `says`: words the scripted engine reads from it."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    out = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 0, 0, 0, 0))
    if says:
        out += chunk(b"iTXt", b"says\0\0\0\0\0" + says.encode())
    return out + chunk(b"IDAT", zlib.compress((b"\0" + b"\x80" * wide) * high)) + chunk(b"IEND", b"")


def jpeg(wide: int, high: int, held: int = 1) -> bytes:
    """A photo of any size, its upper half grey and its lower half white. `held`: how the camera was
    held, as it writes it (6: on its side)."""

    def part(mark: int, data: bytes) -> bytes:
        return bytes([0xFF, mark]) + struct.pack(">H", len(data) + 2) + data

    exif = b"Exif\0\0MM\0*\0\0\0\x08" + struct.pack(">HHHIHHI", 1, 0x0112, 3, 1, held, 0, 0)
    same = bytes([1]) + bytes(15) + b"\0"  # one code, "0": nothing more
    change = bytes([1, 1]) + bytes(14) + b"\0\x0a"  # "0": as before, "10": lighter by the ten bits after it
    across, down = -(-wide // 8), -(-high // 8)
    upper = across * (down // 2)
    bits = "00" * upper + "10" + "1" * 10 + "0" + "00" * (across * down - upper - 1)
    bits += "1" * (-len(bits) % 8)
    drawn = int(bits, 2).to_bytes(len(bits) // 8).replace(b"\xff", b"\xff\0")
    return (
        b"\xff\xd8"
        + part(0xE1, exif)
        + part(0xDB, b"\0" + b"\1" * 64)
        + part(0xC0, struct.pack(">BHHBBBB", 8, high, wide, 1, 1, 0x11, 0))
        + part(0xC4, b"\x00" + change + b"\x10" + same)
        + part(0xDA, b"\1\1\0\0\x3f\0")
        + drawn
        + b"\xff\xd9"
    )
