"""What is kept of what a command printed. Of one that failed its end: outside words, so bounded, without
the codes a terminal would act on, and with what looks like a key held back. It is shown to the person as
the command's own output and goes into no prompt. Of one that passed, only whether it says that a test ran."""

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


#: How test programs count what passed: Node's own ("pass 3"); cargo, pytest, Jest, Vitest and Deno
#: ("3 passed"); Mocha ("3 passing").
_PASSED = re.compile(r"^(?:\u2139|#) pass (\d+)$|\b(\d+) pass(?:ed|ing)\b", re.M)
#: Python's unittest counts what ran and how much of that was skipped.
_UNITTEST = re.compile(
    r"^Ran (\d+) tests? in [^\n]*\n+(?:OK|NO TESTS RAN)(?: \(.*?\bskipped=(\d+).*\))?", re.M
)
#: Go counts nothing: a package it ran tests of is `ok`.
_GO = re.compile(r"^ok\s+\S+\s+(?:[\d.]+s|\(cached\))(?!.*\[no tests to run\])", re.M)
#: What says that there was none, or that each was skipped.
_NONE = re.compile(
    r"\[no test files\]|\[no tests to run\]|\bno tests? (?:files? )?found\b"
    r"|^(?:=+ )?\d+ skipped\b.* in [\d.]+s",
    re.I | re.M,
)


def ran_tests(raw: bytes) -> bool | None:
    """What a command that passed says of itself: True when a test ran, False when there was none to run,
    None when it says neither (a linter, say, or a test program whose words are not known here)."""
    text = _ESCAPES.sub("", raw.decode("utf-8", errors="replace")).replace("\r\n", "\n")
    counts = [int(one or other) for one, other in _PASSED.findall(text)]
    counts += [int(ran) - int(skipped or 0) for ran, skipped in _UNITTEST.findall(text)]
    if any(counts) or _GO.search(text):
        return True
    if len(raw) >= RAW_BYTES:  # its start is cut off, and may have said so there
        return None
    return False if counts or _NONE.search(text) else None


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
