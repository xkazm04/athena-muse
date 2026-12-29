"""The files and folders a piece of a swarm may change: what is one, what lies in one, and where two meet."""

from __future__ import annotations

from collections.abc import Iterable


def area_of(text: str) -> str | None:
    """A folder or file inside the repository, written from its top; None when it is not one."""
    path = text.strip().replace("\\", "/").strip("/") if not text.strip().startswith(("/", "\\")) else ""
    parts = path.split("/")
    if not path or len(path) > 300 or any(c in path for c in ':*?"<>|') or not path.isprintable():
        return None
    if any(part.strip() in ("", ".", "..") or part.casefold() == ".git" for part in parts):
        return None
    return path


def _below(path: str, of: str) -> bool:
    path, of = path.casefold(), of.casefold()  # one file under two spellings, on Windows and on a Mac
    return path == of or path.startswith(f"{of}/")


def within(path: str, area: Iterable[str]) -> bool:
    return any(_below(path, one) for one in area)


def overlap(one: Iterable[str], other: Iterable[str]) -> bool:
    """Whether two areas share a file, there already or not."""
    others = list(other)
    return any(_below(a, b) or _below(b, a) for a in one for b in others)
