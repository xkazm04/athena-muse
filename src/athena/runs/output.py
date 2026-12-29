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


#: How Vitest and Jest say that none of the files they were given is among those they look at. pytest and Node
#: take any file; what they say of one with no test in it is a fault of the file.
_FOUND_NONE = re.compile(r"^\s*No tests? (?:files )?found, exiting with code 1\b", re.M)


def found_none(raw: bytes) -> bool:
    """Whether a command that failed says it found no test where it was told to look, and ran none. It says
    nothing then of the work it was run on."""
    text = _ESCAPES.sub("", raw.decode("utf-8", errors="replace")).replace("\r\n", "\n")
    return _FOUND_NONE.search(text) is not None


#: How the same programs count the tests that failed. A file that could not be loaded is none: pytest counts
#: it as an error, Vitest and Jest among the files, and unittest and Node as a test that is taken off again.
_FAILED = re.compile(
    r"^(?:\u2139|#) fail (\d+)$|^test result: FAILED\. \d+ passed; (\d+) failed"
    r"|^\s*Tests:?\s+(\d+) failed\b|^(?:=+ )?(\d+) failed\b.* in [\d.]+s",
    re.M,
)
_UNITTEST_FAILED = re.compile(r"^FAILED \((?=.*(?:failures|errors)=)([^)\n]*)\)", re.M)
_GO_FAILED = re.compile(r"^\s*--- FAIL: ", re.M)
_NOT_LOADED = re.compile(r"^ERROR: .*\bunittest\.loader\._FailedTest\b|^\s+'test failed'$", re.M)


def failed_tests(text: str) -> int:
    """How many tests a command that failed says ran and failed: 0 when it stopped before one did. `text`: the
    end of what it printed, as `tail` keeps it."""
    counts = [int(n) for found in _FAILED.findall(text) for n in found if n]
    for listed in _UNITTEST_FAILED.findall(text):
        counts.append(sum(int(n) for n in re.findall(r"\b(?:failures|errors)=(\d+)", listed)))
    counts.append(len(_GO_FAILED.findall(text)))
    return max(0, max(counts) - len(_NOT_LOADED.findall(text)))


#: How test programs, and compilers, name what failed: Vitest and Jest (`FAIL  file > test`, or after a dot),
#: Node (after a cross), pytest, unittest, Go, cargo, and a compiler's `file(12,3): error TS2307: ...`.
_NAMED = re.compile(
    r"^\s*(?:FAIL(?:ED|:)?\s+(?P<a>(?!\([fe])\S.*)"
    r"|\u25cf\s+(?P<b>\S.*)|\u2716\s+(?P<g>\S.*)|--- FAIL:\s+(?P<c>\S+)"
    r"|test (?P<d>\S+) \.\.\. FAILED|not ok \d+ - (?P<e>\S.*)"
    r"|(?P<f>\S.*?[(:]\d+[,:]\d+\)?:? (?:- )?error\b.*))$",
    re.M,
)
#: What differs from one run to the next: how long it took, and in which line it stands.
_VARIES = re.compile(r"\s*\(?\b\d+(?:\.\d+)?\s?m?s\)?$|(?<=[(:])\d+[,:]\d+\)?")
#: So many are kept, and so much of each.
NAMES_MAX, NAME_CHARS = 60, 240


def failures(raw: bytes) -> list[str] | None:
    """The names of what a command that failed says has failed; None when it names none, or not all."""
    text = _ESCAPES.sub("", raw.decode("utf-8", errors="replace"))
    lines = "\n".join(_printed(line) for line in text.split("\n"))
    found: dict[str, bool] = {}  # by name, whether it is a test
    for one in _NAMED.finditer(lines):
        name = next(part for part in one.groups() if part is not None)
        name = name.partition(" - ")[0] if one["a"] is not None and "::" in name else name
        found[redact(_VARIES.sub("", name.strip()))[:NAME_CHARS]] = one["f"] is None
    tests = sum(found.values())
    if not found or len(found) > NAMES_MAX or tests < failed_tests(lines):
        return None
    return list(found)


def anew(now: list[str] | None, before: list[str] | None) -> list[str]:
    """What fails now and did not before; nothing where either did not say what failed."""
    return [name for name in now if name not in before] if now and before else []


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
