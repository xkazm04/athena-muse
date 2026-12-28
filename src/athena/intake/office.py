"""Word, Excel and PowerPoint files as they are kept today: a folder of XML in a zip (ADR NEXT-in).

Nothing of a file is trusted: what it unpacks to is counted as it unpacks, each part of the XML is let go as
soon as it is read, and a document type, which no office program writes, ends the reading.
"""

from __future__ import annotations

import io
import posixpath
import re
import zipfile
from collections.abc import Iterator
from datetime import datetime, timedelta
from typing import IO, Any
from xml.etree import ElementTree

from athena.intake.parts import NAMED_MAX, UNPACKED_MAX, Enough, Sink, Unreadable

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"
FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
#: What the strict edition of the format calls the same names.
STRICT = {
    "http://purl.oclc.org/ooxml/wordprocessingml/main": W,
    "http://purl.oclc.org/ooxml/spreadsheetml/main": S,
    "http://purl.oclc.org/ooxml/drawingml/main": A,
    "http://purl.oclc.org/ooxml/presentationml/main": P,
    "http://purl.oclc.org/ooxml/officeDocument/relationships": R,
}
SEP = " | "


class Package:
    """An office file: its parts by name, and one count of all it has unpacked."""

    def __init__(self, source: IO[bytes]) -> None:
        try:
            self._zip = zipfile.ZipFile(source)
        except (zipfile.BadZipFile, ValueError, OSError, NotImplementedError) as e:
            raise Unreadable("files.unread.damaged") from e
        self.names = set(self._zip.namelist())
        self._unpacked = 0

    def count(self, n: int) -> None:
        self._unpacked += n
        if self._unpacked > UNPACKED_MAX:
            raise Enough("files.unread.unpacks", mb=UNPACKED_MAX // 1_000_000)

    def open(self, name: str) -> IO[bytes]:
        try:
            info = self._zip.getinfo(name)
            if info.flag_bits & 1:
                raise Unreadable("files.unread.password")
            return io.BufferedReader(_Counted(self, self._zip.open(info)), 1 << 16)
        except (KeyError, zipfile.BadZipFile, NotImplementedError, RuntimeError) as e:
            raise Unreadable("files.unread.damaged") from e

    def related(self, name: str) -> dict[str, tuple[str, str]]:
        """What a part points to, by id: (the last word of its type, the name of the part)."""
        folder, base = posixpath.split(name)
        rels = f"{folder}/_rels/{base}.rels".lstrip("/")
        if rels not in self.names:
            return {}
        found: dict[str, tuple[str, str]] = {}
        for tag, element in ended(self.open(rels), {f"{REL}Relationship"}):
            del tag
            if element.get("TargetMode") == "External":
                continue  # an address outside the file is never followed
            target = str(element.get("Target", ""))
            where = target.lstrip("/") if target.startswith("/") else posixpath.join(folder, target)
            kind = str(element.get("Type", "")).rsplit("/", 1)[-1]
            found[str(element.get("Id"))] = (kind, posixpath.normpath(where))
        return found


class _Counted(io.RawIOBase):
    def __init__(self, package: Package, member: IO[bytes]) -> None:
        self._package, self._member = package, member

    def readable(self) -> bool:
        return True

    def readinto(self, buffer: Any) -> int:
        try:
            got = self._member.read(len(buffer))
        except (zipfile.BadZipFile, EOFError, OSError, ValueError) as e:
            raise Unreadable("files.unread.damaged") from e
        except Exception as e:  # zlib.error, lzma's and bz2's own
            raise Unreadable("files.unread.damaged") from e
        self._package.count(len(got))
        buffer[: len(got)] = got
        return len(got)


def _name(tag: str) -> str:
    """A tag by its usual name, whichever edition of the format wrote it."""
    if tag.startswith("{http://purl.oclc.org/"):
        space, _, local = tag[1:].partition("}")
        if space in STRICT:
            return STRICT[space] + local
    return tag


def walk(stream: IO[bytes], let_go: set[str]) -> Iterator[tuple[str, str, ElementTree.Element]]:
    """`(event, tag, element)` through a part. An element of `let_go` leaves the tree once it was seen, so
    a part of any length holds one line of it at a time."""
    head = stream.peek(4096)[:4096] if isinstance(stream, io.BufferedReader) else b""
    if b"<!DOCTYPE" in head:
        raise Unreadable("files.unread.damaged")
    path: list[ElementTree.Element] = []
    try:
        for event, element in ElementTree.iterparse(stream, events=("start", "end")):
            tag = _name(element.tag)
            if event == "start":
                path.append(element)
                yield event, tag, element
                continue
            path.pop()
            yield event, tag, element
            if tag in let_go and path:
                path[-1].remove(element)
    except ElementTree.ParseError as e:
        raise Unreadable("files.unread.damaged") from e


def ended(stream: IO[bytes], wanted: set[str]) -> Iterator[tuple[str, ElementTree.Element]]:
    for event, tag, element in walk(stream, wanted):
        if event == "end" and tag in wanted:
            yield tag, element


def _attr(element: ElementTree.Element, name: str) -> str:
    """An attribute by its local name, whichever edition wrote it."""
    for key, value in element.attrib.items():
        if key.rsplit("}", 1)[-1] == name and (key.startswith("{") or name != "id"):
            return value
    return ""


def _pictures(package: Package, folder: str, out: Sink) -> None:
    held = [n for n in package.names if n.startswith(f"{folder}/media/")]
    if held:
        out.unread("files.unread.pictures", n=len(held))


# --- Word --------------------------------------------------------------------------------------------


def _said(paragraph: ElementTree.Element) -> str:
    words: list[str] = []
    for element in paragraph.iter():
        tag = _name(element.tag)
        if tag == f"{W}t":
            words.append(element.text or "")
        elif tag == f"{W}tab":
            words.append("\t")
        elif tag in (f"{W}br", f"{W}cr"):
            words.append("\n")
        elif tag == f"{W}noBreakHyphen":
            words.append("-")
    return "".join(words)


def _story(package: Package, name: str, at: str, place: dict[str, Any], out: Sink) -> None:
    """One run of paragraphs and tables: the text itself, a head, the notes. A cell's paragraphs are one
    cell, a line of a table one part."""
    paragraph = table = fallback = 0
    tables: list[dict[str, Any]] = []  # the table being read, and one inside its cell after it
    let_go = {f"{W}p", f"{W}tbl", f"{W}tr", f"{W}tc"}
    for event, tag, element in walk(package.open(name), let_go):
        if tag == FALLBACK:  # an older drawing of what was read just before it
            fallback += 1 if event == "start" else -1
        elif fallback:
            continue
        elif tag == f"{W}tbl":
            if event == "start":
                table += 1
                tables.append({"n": table, "row": 0, "cells": [], "words": []})
            else:
                tables.pop()
        elif not tables:
            if tag == f"{W}p" and event == "end":
                paragraph += 1
                out.part(f"{at}{paragraph}", {**place, "paragraph": paragraph}, _said(element))
        elif event == "end":
            now = tables[-1]
            if tag == f"{W}p":
                now["words"].append(_said(element))
            elif tag == f"{W}tc":
                now["cells"].append("\n".join(w for w in now["words"] if w.strip()))
                now["words"] = []
            elif tag == f"{W}tr":
                now["row"] += 1
                cells = [[column_name(i), c] for i, c in enumerate(now["cells"]) if c.strip()]
                where = {**place, "table": now["n"], "row": now["row"]}
                out.part(f"{at}t{now['n']}.{now['row']}", where, SEP.join(c for _, c in cells), cells)
                now["cells"] = []


def word(package: Package, out: Sink) -> None:
    main = next((n for k, n in package.related("").values() if k == "officeDocument"), "word/document.xml")
    if main not in package.names:
        raise Unreadable("files.unread.damaged")
    _story(package, main, "", {}, out)
    asides = {"header": "header", "footer": "footer", "footnotes": "footnote", "endnotes": "footnote"}
    asides["comments"] = "comment"
    seen: dict[str, int] = {}
    for kind, name in sorted(set(package.related(main).values())):
        if (aside := asides.get(kind)) is not None and name in package.names:
            seen[aside] = seen.get(aside, 0) + 1
            _story(package, name, f"{aside}{seen[aside]}.", {"aside": aside}, out)
    _pictures(package, posixpath.dirname(main) or "word", out)


# --- Excel -------------------------------------------------------------------------------------------

#: The numbers that stand for a day or a time without a format of their own.
_DAYS = frozenset({*range(14, 23), *range(27, 37), *range(45, 48), *range(50, 59)})
_QUOTED = re.compile(r'"[^"]*"|\\.|\[[^\]]*\]|_.|\*.')
_REF = re.compile(r"([A-Z]{1,3})([0-9]{1,7})\Z")


def column_name(i: int) -> str:
    name = ""
    i += 1
    while i:
        i, rest = divmod(i - 1, 26)
        name = chr(65 + rest) + name
    return name


def _formats(package: Package, name: str) -> list[str]:
    """For each style of a cell: "day", "share" or ""."""
    if name not in package.names:
        return []
    codes: dict[str, str] = {}
    kinds: list[str] = []
    inside = False
    for event, tag, element in walk(package.open(name), set()):
        if tag == f"{S}cellXfs":
            inside = event == "start"
        elif event == "start":
            continue
        elif tag == f"{S}numFmt":
            codes[str(element.get("numFmtId"))] = str(element.get("formatCode", ""))
        elif tag == f"{S}xf" and inside:
            number = str(element.get("numFmtId", "0"))
            code = _QUOTED.sub("", codes.get(number, "")).lower()
            by_code = "day" if re.search(r"[dyhs]|mm", code) else "share" if "%" in code else ""
            own = number in codes
            kinds.append(
                by_code
                if own
                else "day"
                if _whole(number) in _DAYS
                else "share"
                if number in ("9", "10")
                else ""
            )
    return kinds


def _whole(text: str) -> int:
    return int(text) if text.isdigit() and len(text) < 9 else -1


def _shared(package: Package, name: str) -> list[str]:
    if name not in package.names:
        return []
    out: list[str] = []
    size = 0
    for _, element in ended(package.open(name), {f"{S}si"}):
        words = _strings(element)
        size += len(words)
        if size > UNPACKED_MAX // 4:
            raise Enough("files.unread.unpacks", mb=UNPACKED_MAX // 1_000_000)
        out.append(words)
    return out


def _strings(element: ElementTree.Element) -> str:
    """The words of a string, without the readings of its characters (`rPh`)."""
    words: list[str] = []
    for child in element:
        tag = _name(child.tag)
        if tag == f"{S}t":
            words.append(child.text or "")
        elif tag == f"{S}r":
            words += [t.text or "" for t in child if _name(t.tag) == f"{S}t"]
    return "".join(words)


def _number(raw: str, kind: str, since: datetime) -> str:
    try:
        value = float(raw)
    except ValueError:
        return raw
    if kind == "day" and 0 <= value < 2_958_466:
        when = since + timedelta(seconds=round(value * 86400))
        if value < 1:
            return when.strftime("%H:%M:%S").removesuffix(":00")
        day = f"{when.year:04d}-{when.month:02d}-{when.day:02d}"
        return day if value == int(value) else f"{day} {when:%H:%M:%S}".removesuffix(":00")
    if kind == "share":
        return f"{value * 100:.15g}%"
    return f"{value:.15g}" if abs(value) < 1e15 else raw


def _cell(
    cell: ElementTree.Element, shared: list[str], kinds: list[str], since: datetime
) -> tuple[str, bool]:
    """A cell's words, and whether it is a formula whose value the file does not hold."""
    kind, value, formula, words = cell.get("t", "n"), None, False, ""
    for child in cell:
        tag = _name(child.tag)
        if tag == f"{S}v":
            value = child.text
        elif tag == f"{S}f":
            formula = True
        elif tag == f"{S}is":
            words = _strings(child)
    if kind == "inlineStr":
        return words, False
    if value is None:
        return "", formula
    if kind == "s":
        i = _whole(value.strip())
        return (shared[i] if 0 <= i < len(shared) else ""), False
    if kind == "b":
        return ("TRUE" if value.strip() == "1" else "FALSE"), False
    if kind in ("str", "e", "d"):
        return value, False
    style = _whole(cell.get("s", "0"))
    return _number(value, kinds[style] if 0 <= style < len(kinds) else "", since), False


def _sheet(
    package: Package, part: str, n: int, name: str, book: tuple[list[str], list[str], datetime], out: Sink
) -> list[str]:
    """One sheet, a part for each line of it. Answers the formulas without a value."""
    row = 0
    empty: list[str] = []
    for _, element in ended(package.open(part), {f"{S}row"}):
        row = _whole(element.get("r", "")) if element.get("r") else row + 1
        cells: list[list[str]] = []
        column = -1
        for cell in element:
            if _name(cell.tag) != f"{S}c":
                continue
            ref = _REF.match(cell.get("r", ""))
            column += 1
            letters = ref.group(1) if ref else column_name(column)
            column = _index(letters)
            words, unsaved = _cell(cell, *book)
            if unsaved:
                empty.append(f"{name}!{letters}{row}")
            elif words.strip():
                cells.append([letters, words.strip()])
        out.part(f"s{n}!{row}", {"sheet": name, "row": row}, SEP.join(c for _, c in cells), cells)
    for kind, notes in package.related(part).values():
        if kind == "comments" and notes in package.names:
            for _, element in ended(package.open(notes), {f"{S}comment"}):
                at = element.get("ref", "")
                words = "".join(t.text or "" for t in element.iter() if _name(t.tag) == f"{S}t")
                out.part(f"s{n}!{at}#note", {"sheet": name, "cell": at, "aside": "comment"}, words)
    return empty


def _index(letters: str) -> int:
    i = 0
    for c in letters:
        i = i * 26 + ord(c) - 64
    return i - 1


def table(package: Package, out: Sink) -> None:
    main = next((n for k, n in package.related("").values() if k == "officeDocument"), "xl/workbook.xml")
    if main not in package.names:
        raise Unreadable("files.unread.damaged")
    parts = package.related(main)
    by_kind = {kind: name for kind, name in parts.values()}
    since, sheets = datetime(1899, 12, 30), []
    for event, tag, element in walk(package.open(main), set()):
        if event == "end" and tag == f"{S}workbookPr" and element.get("date1904") in ("1", "true"):
            since = datetime(1904, 1, 1)
        elif event == "end" and tag == f"{S}sheet":
            sheets.append((str(element.get("name", "")), _attr(element, "id")))
    book = (
        _shared(package, by_kind.get("sharedStrings", "")),
        _formats(package, by_kind.get("styles", "")),
        since,
    )
    empty: list[str] = []
    for n, (name, ref) in enumerate(sheets, 1):
        kind, part = parts.get(ref, ("", ""))
        if kind != "worksheet" or part not in package.names:
            out.unread("files.unread.sheet", sheet=name)  # a sheet that is only a chart, or is missing
            continue
        empty += _sheet(package, part, n, name, book, out)
    if empty:
        out.unread("files.unread.formulas", n=len(empty), cells=empty[:NAMED_MAX])
    _pictures(package, posixpath.dirname(main) or "xl", out)


# --- PowerPoint --------------------------------------------------------------------------------------


def _lines(package: Package, name: str, at: str, place: dict[str, Any], out: Sink) -> None:
    for line, (_, element) in enumerate(ended(package.open(name), {f"{A}p"}), 1):
        words = [
            e.text or "" if _name(e.tag) == f"{A}t" else "\n"
            for e in element.iter()
            if _name(e.tag) in (f"{A}t", f"{A}br")
        ]
        out.part(f"{at}{line}", {**place, "line": line}, "".join(words))


def slides(package: Package, out: Sink) -> None:
    main = next((n for k, n in package.related("").values() if k == "officeDocument"), "ppt/presentation.xml")
    if main not in package.names:
        raise Unreadable("files.unread.damaged")
    parts = package.related(main)
    order = [_attr(e, "id") for _, e in ended(package.open(main), {f"{P}sldId"})]
    for n, ref in enumerate(order, 1):
        name = parts.get(ref, ("", ""))[1]
        if name not in package.names:
            out.unread("files.unread.slide", slide=n)
            continue
        _lines(package, name, f"d{n}.", {"slide": n}, out)
        for kind, notes in package.related(name).values():
            if kind == "notesSlide" and notes in package.names:
                _lines(package, notes, f"d{n}#note", {"slide": n, "aside": "notes"}, out)
    _pictures(package, posixpath.dirname(main) or "ppt", out)


def read(source: IO[bytes], out: Sink) -> None:
    package = Package(source)
    if "[Content_Types].xml" not in package.names:
        raise Unreadable("files.unread.archive")
    kind = next((n for k, n in package.related("").values() if k == "officeDocument"), "")
    if kind.startswith("word/") or "word/document.xml" in package.names:
        word(package, out)
    elif kind.endswith(".bin"):
        raise Unreadable("files.unread.kind")
    elif kind.startswith("xl/") or "xl/workbook.xml" in package.names:
        table(package, out)
    elif kind.startswith("ppt/") or "ppt/presentation.xml" in package.names:
        slides(package, out)
    else:
        raise Unreadable("files.unread.kind")
