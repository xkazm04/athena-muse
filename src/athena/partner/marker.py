"""What an exchange is about, as she writes it: one short line before her reply, taken out of her words as
they stream. A reply without one, or one naming nothing there is, was about nothing she was sure of."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from athena.contracts import Focus
from athena.partner import sight

if TYPE_CHECKING:
    from athena.app import Daemon

OPEN = "<about>"
CLOSE = "</about>"
#: What she writes between them when it is no project's name. A project so named is never meant by it.
FREE = "just talking"
PROJECTS = "all projects"
NEW = "something new"

#: How much may stand before the end tag: twice the longest project name. Past it, `<about>` was no marker,
#: and it shows as she wrote it.
HELD_MAX = 120

_OPENS = re.compile(re.escape(OPEN), re.I | re.A)
_CLOSES = re.compile(re.escape(CLOSE), re.I | re.A)
_QUOTES = "\"'`\u201c\u201d\u2018\u2019\u00ab\u00bb"
#: A line with words in it, then the start of another: a marker is one line, so its end tag was left out.
_NEXT_LINE = re.compile(r"\s*(\S[^\n]*)\n\s*(?=\S)")


def _begins(buf: str, tag: str) -> int:
    """How many characters at the end of `buf` could begin `tag`."""
    for k in range(min(len(tag) - 1, len(buf)), 0, -1):
        if buf[-k:].lower() == tag[:k]:
            return k
    return 0


class Marker:
    """Her words as they stream, without the marker. `words` is what the first one said.

    What could still become a marker waits for the next delta; any other `<` is hers and shows. `end` is
    called whenever something other than words comes, and once more when the reply is over: a marker still
    open there is dropped. How the words were split into deltas never changes what is shown."""

    def __init__(self) -> None:
        self.words = ""
        self._held = ""
        #: The start tag as she wrote it, while its end tag has not come.
        self._tag = ""
        #: Nothing was shown yet, or it ended in a space: the space around a marker goes with it.
        self._gap = self._skip = True

    def feed(self, delta: str) -> str:
        buf, self._held, out = self._held + delta, "", []
        while buf:
            if not self._tag:
                if (opens := _OPENS.search(buf)) is not None:
                    out.append(self._show(buf[: opens.start()]))
                    self._tag, buf = opens.group(), buf[opens.end() :]
                    continue
                k = _begins(buf, OPEN)
                out.append(self._show(buf[: len(buf) - k]))
                self._held = buf[len(buf) - k :]
                break
            closes = _CLOSES.search(buf)
            words = closes.start() if closes is not None else len(buf) - _begins(buf, CLOSE)
            line = _NEXT_LINE.match(buf)
            if line is not None and line.end() < words and line.end() <= HELD_MAX:
                self._read(line.group(1))
                buf = buf[line.end() :]
            elif words > HELD_MAX:
                out.append(self._show(self._tag))
                self._tag = ""
            elif closes is not None:
                self._read(buf[:words])
                buf = buf[closes.end() :]
            else:
                self._held = buf
                break
        return "".join(out)

    def end(self) -> str:
        held, self._held = self._held, ""
        if self._tag:
            self._tag = ""
            return ""
        return self._show(held)

    def _read(self, words: str) -> None:
        self.words = self.words or " ".join(words.split())
        self._tag, self._skip = "", self._gap

    def _show(self, text: str) -> str:
        if self._skip:
            text = text.lstrip()
        if text:
            self._gap, self._skip = text[-1].isspace(), False
        return text


def without(reply: str) -> str:
    """Her whole reply with every marker taken out."""
    marker = Marker()
    return (marker.feed(reply) + marker.end()).strip()


def _bare(words: str) -> str:
    """What was written, on one line, without quotes around it."""
    line = " ".join(words.split())
    quoted = len(line) > 2 and line[0] in _QUOTES and line[-1] in _QUOTES
    return line[1:-1].strip() if quoted else line


def project(daemon: Daemon, name: str) -> str | None:
    """The one project a name means where nobody can be asked which (a marker, whom a fact is for), as
    `sight.named` finds it. None for no project, for two, and for one closed to her, all three alike."""
    found = sight.named(daemon, _bare(name))
    return None if isinstance(found, str) or "partner_sight" in found else found["id"]


def resolve(daemon: Daemon, words: str) -> Focus | None:
    """What the marker names: a reserved word first, then the one open project by that name."""
    key = _bare(words).casefold()
    if key == FREE:
        return {"kind": "free"}
    if key == PROJECTS:
        return {"kind": "projects"}
    if key == NEW:
        return {"kind": "new"}
    space_id = project(daemon, words)
    return {"kind": "project", "space_id": space_id} if space_id is not None else None
