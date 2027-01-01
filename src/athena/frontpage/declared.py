"""What a page says it reads (`files.json`), held to what may be read at all: kinds of data and text inside
the project's folder, nothing hidden and nothing that holds secrets by its name. Pure: it opens nothing."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import Any

from athena.codes import said
from athena.contracts import FRONT_PATHS_MAX
from athena.errors import ApiError
from athena.openwork.reader import secret_name

KINDS = (".json", ".jsonl", ".csv", ".md", ".txt")
PATH_MAX = 300
#: Names Windows gives to devices, whatever stands after the first dot.
_DEVICES = frozenset(
    {"con", "prn", "aux", "nul", "conin$", "conout$", "clock$"}
    | {f"{port}{n}" for port in ("com", "lpt") for n in "0123456789\u00b9\u00b2\u00b3"}
)
#: What no name has in it on every system, and what would name a stream of a file or a drive.
_NO_SIGN = frozenset('\\:<>"|?')


@dataclass(frozen=True)
class Wanted:
    path: str  # as it was declared
    folder: bool  # read from the working folder, not from git

    @property
    def parts(self) -> tuple[str, ...]:
        return tuple(self.path.split("/"))

    @property
    def literal(self) -> bool:
        return "*" not in self.path


def _bad(code: str, path: str) -> ApiError:
    return ApiError("bad_request", said(f"front.files.{code}", path=shown(path)))


def shown(path: str) -> str:
    """A path as a sentence holds it: one line, no sign that reorders it, and not without end."""
    return "".join(c if c.isprintable() else "?" for c in path)[:120]


def hidden(name: str) -> bool:
    return name.startswith(".")


def _checked(path: Any) -> str:
    if not isinstance(path, str) or not path or len(path) > PATH_MAX:
        raise ApiError("bad_request", said("front.files.shape"))
    parts = path.split("/")
    for part in parts:
        if (
            part in ("", ".", "..")
            or part[-1] in ". "  # Windows opens the name without it: another file than the one that is named
            or part[0] in " ~"
            or any(c in _NO_SIGN or not c.isprintable() for c in part)
            or part.split(".", 1)[0].strip().casefold() in _DEVICES
        ):
            raise _bad("path", path)
        if "**" in part:
            raise _bad("star", path)
        if hidden(part):
            raise _bad("hidden", path)
        if secret_name(part):
            raise _bad("secret", path)
    if PurePosixPath(parts[-1]).suffix.lower() not in KINDS:
        raise _bad("kind", path)
    return path


def read(raw: Any) -> list[Wanted]:
    """`files.json` as it is meant. Raises ApiError in plain words for the first thing that is not right."""
    shape = ApiError("bad_request", said("front.files.shape"))
    if not isinstance(raw, dict) or set(raw) != {"files"} or not isinstance(raw["files"], list):
        raise shape
    if len(raw["files"]) > FRONT_PATHS_MAX:
        raise ApiError("bad_request", said("front.files.many", n=FRONT_PATHS_MAX))
    out: dict[Wanted, None] = {}
    for one in raw["files"]:
        if not isinstance(one, dict) or not {"path"} <= set(one) <= {"path", "from"}:
            raise shape
        if one.get("from", "folder") != "folder":
            raise shape
        out[Wanted(_checked(one["path"]), "from" in one)] = None
    return list(out)


def wire(files: list[Wanted]) -> dict[str, Any]:
    """The same as it is kept and told."""
    return {"files": [{"path": w.path, **({"from": "folder"} if w.folder else {})} for w in files]}


def fits(part: str, name: str) -> bool:
    """Whether a name on the disk or in git is what one part of a path says; `*` is any part of a name. Names
    are compared as they are written, so no other spelling of one reaches a file."""
    if "*" not in part:
        return part == name
    first, *between, last = part.split("*")
    if len(name) < len(first) + len(last) or not name.startswith(first) or not name.endswith(last):
        return False
    at, end = len(first), len(name) - len(last)
    for piece in between:
        found = name.find(piece, at, end)
        if found < 0:
            return False
        at = found + len(piece)
    return True
