"""What a file is read into: its parts, each with its place, and what could not be read (ADR NEXT-in).

Only the standard library is imported here: the readers run in a program of their own, which has to start
at once.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import IO, Any

#: Pages of one file read whole; what comes after them is named.
PAGES_MAX = 2000
#: Characters of one file, all parts together.
CHARS_MAX = 20_000_000
#: Parts of one file. A table of a million lines is stopped here and said.
PARTS_MAX = 1_000_000
#: What an office file may unpack to, counted as it is unpacked and never taken from its own word.
UNPACKED_MAX = 600_000_000
#: Characters of one part; a longer line is cut into several at the same place.
PART_MAX = 8000
#: Pictures of one file that are looked at, each a call of its own; the rest are named.
PICTURES_MAX = 20
#: How many places one sentence about the unread names; the rest are counted.
NAMED_MAX = 8


class Unreadable(Exception):
    """The file, or the rest of it, cannot be read. `code` is a code of `athena.codes.files`."""

    def __init__(self, code: str, **values: Any) -> None:
        super().__init__(code)
        self.code, self.values = code, values


class Enough(Exception):
    """A limit was reached: what was read stands, and `code` says that it stopped."""

    def __init__(self, code: str, **values: Any) -> None:
        super().__init__(code)
        self.code, self.values = code, values


class Sink:
    """Where a reader puts what it finds, one line of JSON each, so that whatever ends the reader leaves
    all it had read until then."""

    def __init__(self, out: IO[str], folder: Path) -> None:
        self._out = out
        self.folder = folder  # this reading's own, where an attachment or a picture is put
        self._within: list[str] = []  # the attachment being read, the outermost first
        self._prefix = ""
        self.pictures = 0
        self.chars = 0
        self.parts = 0

    def _line(self, kind: str, value: Any) -> None:
        self._out.write(json.dumps({kind: value}, ensure_ascii=False, separators=(",", ":")) + "\n")

    def part(self, at: str, place: dict[str, Any], text: str, cells: list[list[str]] | None = None) -> None:
        """One line of the file. `at` is its name within the file and never changes; `place` is what a
        window words. `cells`: the column and the words of each, for a line of a table."""
        text = clean(text)
        if not text:
            return
        if self._within:
            place = {**place, "within": list(self._within)}
        for start in range(0, len(text), PART_MAX):
            piece = text[start : start + PART_MAX]
            self.chars += len(piece)
            self.parts += 1
            if self.chars > CHARS_MAX or self.parts > PARTS_MAX:
                raise Enough("files.unread.too_much", chars=CHARS_MAX)
            made: dict[str, Any] = {"at": self._prefix + at, "place": place, "text": piece}
            if cells and len(text) <= PART_MAX:
                made["cells"] = cells
            self._line("part", made)

    def unread(self, code: str, **values: Any) -> None:
        if self._within:
            self._line("unread", {"code": code, "values": values, "within": list(self._within)})
        else:
            self._line("unread", {"code": code, "values": values})

    def room(self) -> bool:
        """Whether one more picture of this file is looked at."""
        return self.pictures < PICTURES_MAX

    def picture(self, at: str, place: dict[str, Any], data: bytes, mime: str) -> None:
        """A page or a picture without text of its own, kept for an engine to look at. `at` begins the names
        of its lines."""
        self.pictures += 1
        name = f"look{self.pictures}"
        (self.folder / name).write_bytes(data)
        if self._within:
            place = {**place, "within": list(self._within)}
        self._line("picture", {"at": self._prefix + at, "place": place, "name": name, "mime": mime})

    @contextmanager
    def inside(self, prefix: str, name: str) -> Iterator[None]:
        """While an attachment is read: its parts are named under `prefix` and carry its name."""
        before = self._prefix
        self._within.append(name)
        self._prefix = f"{before}{prefix}/"
        try:
            yield
        finally:
            self._within.pop()
            self._prefix = before

    def flush(self) -> None:
        self._out.flush()


def clean(text: str) -> str:
    """Without control characters, which a window draws as nothing or as boxes."""
    if text.isprintable():
        return text.strip()
    return "".join(" " if _is_control(c) else c for c in text).strip()


def _is_control(c: str) -> bool:
    if c < " ":
        return c not in "\n\t"
    return "\x7f" <= c < "\xa0" or "\ud800" <= c <= "\udfff"
