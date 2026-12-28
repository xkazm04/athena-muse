"""Plain words, tables of plain words and pages of the web, as a file (ADR NEXT-in)."""

from __future__ import annotations

import csv
import re
from html.parser import HTMLParser

from athena.intake.parts import Sink

_DELIMITERS = ",;\t|"
_BREAKS = frozenset(
    ("p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "table", "section", "article")
)
_BREAKS |= {"header", "footer", "blockquote", "pre", "dt", "dd", "hr"}
_SILENT = frozenset({"script", "style", "template", "noscript", "svg"})


def decoded(data: bytes) -> tuple[str, bool]:
    """The text of `data`, and whether its letters had to be guessed: an old file does not say which
    alphabet it was written in."""
    for mark, name in ((b"\xef\xbb\xbf", "utf-8-sig"), (b"\xff\xfe", "utf-16"), (b"\xfe\xff", "utf-16")):
        if data.startswith(mark):
            return data.decode(name, "replace"), False
    try:
        return data.decode("utf-8"), False
    except UnicodeDecodeError:
        # Arabic in its old Windows alphabet is nearly all high bytes; a western text has a few of them
        letters = re.sub(rb"[\x00-\x40]", b"", data[:200_000])
        high = sum(1 for b in letters if b >= 0xC0)
        return data.decode("cp1256" if letters and high / len(letters) > 0.5 else "cp1252", "replace"), True


def is_text(data: bytes) -> bool:
    """Whether the head of a file is words at all."""
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return True
    odd = sum(1 for b in data if b < 9 or 13 < b < 27 or 27 < b < 32)
    return b"\x00" not in data and odd <= len(data) / 100


def plain(text: str, out: Sink, at: str = "l", place: dict[str, object] | None = None) -> None:
    for n, line in enumerate(re.split(r"\r\n|\r|\n", text), 1):
        out.part(f"{at}{n}", {**(place or {}), "line": n}, line)


def table(text: str, out: Sink) -> None:
    """A table of plain words, a part for each of its lines, its columns named as a table program does."""
    from athena.intake.office import SEP, column_name

    csv.field_size_limit(10_000_000)
    head = "\n".join(text[:20_000].splitlines()[:20])
    delimiter = max(_DELIMITERS, key=lambda d: (min(_counts(head, d), default=0), head.count(d)))
    rows = csv.reader(
        re.split(r"(?<=\n)", text.replace("\r\n", "\n").replace("\r", "\n")), delimiter=delimiter
    )
    try:
        for n, row in enumerate(rows, 1):
            cells = [[column_name(i), c.strip()] for i, c in enumerate(row) if c.strip()]
            out.part(f"s1!{n}", {"row": n}, SEP.join(c for _, c in cells), cells)
    except csv.Error:
        out.unread("files.unread.rest", line=rows.line_num)


def _counts(head: str, delimiter: str) -> list[int]:
    return [line.count(delimiter) for line in head.splitlines() if line.strip()]


class _Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.words: list[str] = []
        self._silent = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _SILENT:
            self._silent += 1
        elif tag in _BREAKS:
            self.words.append("\n")
        elif tag in ("td", "th"):
            self.words.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag in _SILENT:
            self._silent = max(0, self._silent - 1)
        elif tag in _BREAKS:
            self.words.append("\n")

    def handle_data(self, data: str) -> None:
        if not self._silent:
            self.words.append(re.sub(r"\s+", " ", data))


def of_page(text: str) -> str:
    """The words of an HTML page, a line for each of its blocks."""
    page = _Page()
    page.feed(text)
    page.close()
    lines = (re.sub(r" +", " ", line).strip() for line in "".join(page.words).split("\n"))
    return "\n".join(line for line in lines if line)
