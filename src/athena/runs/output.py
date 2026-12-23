"""What is kept of a command that failed: the end of what it printed. Outside words, so bounded, without
the codes a terminal would act on, and with what looks like a key held back. It is shown to the person as
the command's own output and goes into no prompt."""

from __future__ import annotations

import re
import unicodedata

from athena.openwork.reader import redact

#: The raw output held while a command runs: enough for the longest tail with its colour codes.
RAW_BYTES = 64 * 1024
#: The hard cap of a kept tail, whatever the number of lines set.
TAIL_CHARS = 4000

#: Terminal escapes: a control sequence (colours, cursor), a title and its kin, and the short ones.
_ESCAPES = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b[\]P^_][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[ -/]*[0-~]?")
#: Characters that reorder the line they are in.
_BIDI = frozenset("\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")


def _printed(line: str) -> str:
    """A line as a terminal would have left it: what a carriage return wrote over is gone."""
    line = line.rstrip("\r").rsplit("\r", 1)[-1]
    return "".join(c for c in line if c == "\t" or (unicodedata.category(c) != "Cc" and c not in _BIDI))


def tail(raw: bytes, lines: int) -> str:
    """The last `lines` lines of `raw`, at most TAIL_CHARS characters of them."""
    text = _ESCAPES.sub("", raw.decode("utf-8", errors="replace"))
    kept = [_printed(line) for line in text.split("\n")]
    while kept and not kept[-1].strip():
        kept.pop()
    # cut with room to spare first, so the holding back never reads more than this
    end = "\n".join(kept[-lines:])[-2 * TAIL_CHARS :]
    return redact(end)[-TAIL_CHARS:]
