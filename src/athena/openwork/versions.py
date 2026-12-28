"""The versions of a project's folder, for somebody who has never heard of git (ADR NEXT-vs).

A version is a commit on the line the folder shows: the first one, a piece that was put in, what the person
changed by hand and kept, going back to an earlier one, or whatever another program committed. Numbers only
count up, so going back makes a new version with the files of an old one, and nothing is lost. A folder that
had a history of its own before gets no numbers: its owner may rewrite that history, and a number would lie.

What is never kept in a version (keys, a program's data, what programs leave behind, very large files) is
neither kept nor touched by going back."""

from __future__ import annotations

import base64
import json
import mimetypes
import re
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal, cast

from athena import clock
from athena.codes import Said, said
from athena.contracts import (
    ChangedLines,
    FileChange,
    LeftOut,
    PhraseValue,
    Told,
    Version,
    VersionChanges,
    VersionFile,
    VersionFileText,
    VersionLook,
    Versions,
)
from athena.errors import ApiError
from athena.runs.git import Entry, Git, GitError, Lines
from athena.runs.store import Run, RunTable
from athena.runs.store import kept as work_kept

if TYPE_CHECKING:
    from athena.app import Daemon

#: The line at the end of a commit's message in which Athena says what the version is.
KEY = "Athena-Version"
#: What the first commit of a folder she made says (`buildup/idea.py`), also from before `KEY`.
FIRST = "The idea, as it was told"
_PIECE = re.compile(r"^Merge athena/\S+: (.+)$")

#: How many versions a window lists, and how far back the count goes.
LISTED_MAX, COUNTED_MAX = 100, 5000
#: How many files are named in a sentence, and in the list of versions.
NAMED_MAX = 5
#: How much of a change is shown: files, lines of one file, signs of one line.
FILES_MAX, LINES_MAX, LINE_CHARS = 30, 200, 300
#: How many files of an earlier version are listed, and how much of one is read.
LOOK_MAX, TEXT_BYTES, PICTURE_BYTES = 500, 200_000, 5_000_000
#: A new file larger than this is not kept in a version: every one of them would be kept whole.
KEEP_BYTES = 20_000_000

#: Never kept: keys, a program's data, and what programs leave behind.
_KEY = re.compile(
    r"^\.env($|\.(?!example$|sample$|template$))|\.(pem|key|pfx|p12|jks|keystore|kdbx|ppk)$"
    r"|^id_(rsa|dsa|ecdsa|ed25519)$|^\.(netrc|pypirc|git-credentials|htpasswd)$"
    r"|^(credentials|secrets?)(\.\w+)?$",
    re.I,
)
_LEFT_BEHIND = re.compile(r"\.(db|sqlite3?|mdb)(-wal|-shm|-journal)?$|\.log$|^(\.DS_Store|Thumbs\.db)$", re.I)
_FOLDERS = frozenset({"node_modules", "__pycache__", ".venv"})
_PAGE = re.compile(r"\.html?$", re.I)
_PICTURE = re.compile(r"\.(png|jpe?g|gif|webp|avif|ico|svg)$", re.I)
_NO_TEXT = re.compile(
    r"\.(zip|gz|7z|tar|exe|dll|so|dylib|bin|pdf|docx?|xlsx?|pptx?|mp[34]|wav|ogg|webm|mov|avi|woff2?|ttf|otf"
    r"|pyc|wasm|db|sqlite3?)$",
    re.I,
)


def holds_key(path: str) -> bool:
    return any(_KEY.search(part) for part in path.split("/"))


def never_kept(path: str) -> bool:
    parts = path.split("/")
    return holds_key(path) or not _FOLDERS.isdisjoint(parts) or bool(_LEFT_BEHIND.search(parts[-1]))


def shown(path: str) -> str:
    """A name as the person reads it: nothing in it can break the line or reorder it."""
    return "".join(c if c.isprintable() else "?" for c in path)


def named(paths: list[str]) -> list[str]:
    """The first few of `paths`, for a sentence; `…` stands for the rest."""
    return [*(shown(p) for p in paths[:NAMED_MAX]), *(["…"] if len(paths) > NAMED_MAX else [])]


def in_words(paths: list[str]) -> PhraseValue:
    """`named`, as a sentence's value."""
    return cast("PhraseValue", named(paths))


def message(subject: str, **mark: Any) -> str:
    """A commit's words, with what the version is in a line of its own that git keeps apart."""
    return f"{subject}\n\n{KEY}: {json.dumps(mark, ensure_ascii=True)}"


# --- the list --------------------------------------------------------------------------------------------


def _mark(entry: Entry) -> dict[str, Any]:
    try:
        found = json.loads(entry.mark) if entry.mark else None
    except ValueError:
        found = None
    if isinstance(found, dict) and found.get("kind") in ("first", "piece", "kept", "back"):
        return found
    if entry.subject == FIRST:
        return {"kind": "first"}
    piece = _PIECE.match(entry.subject)  # one from before she marked them
    return {"kind": "piece", "title": piece[1]} if piece else {"kind": "other", "title": entry.subject}


def story(git: Git, top: Path, ref: str = "HEAD") -> list[Entry]:
    return git.story(top, ref, KEY, COUNTED_MAX)


def count(found: list[Entry]) -> int | None:
    """The number of the newest version; None in a folder that had a history of its own before."""
    if len(found) >= COUNTED_MAX or not found or _mark(found[-1])["kind"] != "first":
        return None
    return len(found)


def _utc(at: str) -> str:
    return clock.iso(datetime.fromisoformat(at))


def _wire(found: list[Entry]) -> list[Version]:
    total = count(found)
    where = {entry.sha: i for i, entry in enumerate(found)}
    out: list[Version] = []
    for i, entry in enumerate(found[:LISTED_MAX]):
        mark = _mark(entry)
        kind = mark["kind"]
        by = {"first": "athena", "piece": "athena", "other": "other"}.get(kind, "you")
        one: dict[str, Any] = {"id": entry.sha, "at": _utc(entry.at), "kind": kind, "by": by}
        if total is not None:
            one["n"] = total - i
        if isinstance(title := mark.get("title"), str) and title:
            one["title"] = shown(title)
        if isinstance(files := mark.get("files"), list):
            one["files"] = [shown(str(f)) for f in files[:NAMED_MAX]]
            if more := int(mark.get("n", len(files))) - len(one["files"]):
                one["more_files"] = more
        if (to := where.get(str(mark.get("to")))) is not None:
            one["back_to_at"] = _utc(found[to].at)
            if total is not None:
                one["back_to"] = total - to
        out.append(cast("Version", one))
    return out


def _own(git: Git, top: Path) -> tuple[list[str], list[str]]:
    """What the person changed since the newest version, and what is there and never kept in one. A file
    git tracks is in the versions already, whatever its name."""
    tracked, new = git.own_changes(top)
    left = [path for path in new if never_kept(path) or too_large(top / path)]
    gone = set(left)
    return [*tracked, *(path for path in new if path not in gone)], left


def too_large(at: Path) -> bool:
    try:
        return at.stat().st_size > KEEP_BYTES
    except OSError:
        return False


def main_of(daemon: Daemon, space_id: str, git: Git, top: Path, branch: str | None) -> str | None:
    """The branch the project stands on, when the folder shows another state: the one a piece waits to go
    into, or, with no branch checked out, the one the last run started from, else the newest."""
    runs = [r for r in RunTable(daemon.store).of_space(space_id) if r.place.get("repo") == str(top)]
    waits = [r.place["base_branch"] for r in runs if r.status == "review"]
    if branch is not None:
        return None if not waits or branch in waits else waits[0]
    there = git.branches(top)
    return next(
        (name for name in [*waits, *(r.place["base_branch"] for r in runs)] if name in there), None
    ) or (next((name for name in there if not name.startswith("athena/")), None))


def _left_out(daemon: Daemon, space_id: str) -> list[LeftOut]:
    """The pieces the person left out and whose work is still there, the newest of each goal."""
    runs = RunTable(daemon.store).of_space(space_id)
    keeping = set(work_kept(runs).values())
    return [
        {"run": run.id, "title": run.body["title"], "at": run.body.get("ended", run.started)}
        for run in runs
        if run.id in keeping and run.body.get("reason_code", {}).get("code") == "runs.declined"
    ]


def view(daemon: Daemon, space_id: str) -> Versions:
    git, top = daemon.runs.folder(space_id)
    try:
        return _view(daemon, space_id, git, top)
    except GitError as e:
        raise _stuck() from e


def _view(daemon: Daemon, space_id: str, git: Git, top: Path) -> Versions:
    found = story(git, top)
    out: Versions = {"versions": _wire(found), "left_out": _left_out(daemon, space_id)}
    if len(found) > LISTED_MAX:
        out["more"] = True
    own, left = _own(git, top)
    if own:
        out["own"] = {"files": [shown(p) for p in own[:NAMED_MAX]], "n": len(own)}
    if left:
        out["never_kept"] = named(left)
    if git.unclean(top) == "busy":
        out["apart"] = "busy"
    elif main_of(daemon, space_id, git, top, git.head(top)[1]) is not None:
        out["apart"] = "state"
    return out


# --- keeping and going back ------------------------------------------------------------------------------


def _bad(code: str) -> ApiError:
    return ApiError("bad_request", said(code))


def _stuck() -> ApiError:
    return _bad("openwork.versions.stuck")


def keep(git: Git, top: Path, only: list[str] | None = None) -> bool:
    """Keeps what the person changed by hand as a version of its own; False when there was nothing."""
    paths = _own(git, top)[0] if only is None else only
    if not paths:
        return False
    names = ", ".join(named(paths))
    mark = {"kind": "kept", "files": paths[:NAMED_MAX], "n": len(paths)}
    return git.keep(top, paths, message(f"Changed by hand: {names}", **mark))


def act(daemon: Daemon, space_id: str, body: dict[str, Any]) -> Versions:
    """POST /spaces/{id}/versions. Nothing starts, and no piece goes in, meanwhile."""
    what, to = body.get("act"), body.get("to")
    if what not in ("keep", "back", "show"):
        raise ApiError("bad_request", "act is keep, back or show")
    if what == "back" and not isinstance(to, str):
        raise ApiError("bad_request", "to is a version's id")
    daemon.spaces.ensure_open(space_id, "nothing starts in it")
    try:
        with daemon.runs.at_folder(space_id) as (git, top):
            if git.unclean(top) == "busy":
                raise _bad("runs.merge_busy")
            branch = git.head(top)[1]
            apart = main_of(daemon, space_id, git, top, branch)
            if what == "show":
                told = _show(git, top, branch, apart)
            elif branch is None or (what == "back" and apart is not None):
                raise _bad("runs.merge_branch")
            elif what == "keep":
                told = _keep(git, top)
            else:
                told = _back(git, top, str(to))
            out = _view(daemon, space_id, git, top)
    except GitError as e:
        raise _stuck() from e
    out["told"] = cast("Told", {"said": told.text, "said_code": told.code})
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    return out


def _keep(git: Git, top: Path) -> Said:
    if not keep(git, top):
        return said("openwork.versions.nothing")
    return kept_words(count(story(git, top)))


def kept_words(n: int | None) -> Said:
    return said("openwork.versions.kept") if n is None else said("openwork.versions.kept_as", version=n)


def _show(git: Git, top: Path, branch: str | None, wanted: str | None) -> Said:
    """The folder shows the project's main state again. What the person changed in the other one comes along
    where it fits; else it is kept there, on a branch of its own, so it is not lost."""
    if wanted is None:
        return said("openwork.versions.shown")
    aside = ""
    try:
        git.show(top, wanted)
    except GitError:
        if not _own(git, top)[0]:
            raise
        aside = f"athena/{clock.mint('kept_').replace('_', '-')}"
        git.branch_here(top, aside)
        keep(git, top)
        git.show(top, wanted)
    if not aside:
        return said("openwork.versions.shown")
    return _together([said("openwork.versions.shown"), said("openwork.versions.aside", name=aside)])


def _together(parts: list[Said]) -> Said:
    return parts[0] if len(parts) == 1 else said("common.sentences", sentences=[p.code for p in parts])


def _back(git: Git, top: Path, to: str) -> Said:
    """A new version with the files of `to`. What the person changed since the newest one is kept first."""
    found = story(git, top)
    at = next((i for i, entry in enumerate(found) if entry.sha == to), None)
    if at is None:
        raise ApiError("unknown_ref", said("openwork.versions.gone"))
    parts: list[Said] = []
    if keep(git, top):
        found = story(git, top)
        at = next(i for i, entry in enumerate(found) if entry.sha == to)
        parts.append(kept_words(count(found)))
    here, there = found[0].sha, git.held(top, to)
    now = git.held(top, here)
    differ = git.paths(top, here, to)
    files: dict[str, tuple[str, str] | None] = {
        path: now[path][:2] if path in now else None for path in differ if never_kept(path)
    }
    # a file on disk that no version holds now, though that one did: it is the person's, and stays
    way = git.in_the_way(top, [path for path in differ if path in there and path not in files])
    files.update(
        dict.fromkeys(p for p in differ if p in there and any(p == w or p.startswith(w + "/") for w in way))
    )
    tree = git.tree_with(top, to, files)
    if tree == git.tree(top, here):
        return _together([*parts, said("openwork.versions.same")])
    total, old = count(found), found[at]
    words = message(f"Back to {old.sha[:7]}: {old.subject}", kind="back", to=to)
    git.forward(top, git.commit_of(top, tree, [here], words))
    parts.append(
        said("openwork.versions.back_day", day=_utc(old.at)[:10])
        if total is None
        else said("openwork.versions.back", to=total - at, version=total + 1)
    )
    if files:
        parts.append(said("openwork.versions.untouched", files=in_words(list(files))))
    return _together(parts)


# --- what changed, and how it was ------------------------------------------------------------------------


def _between(git: Git, top: Path, run: Run | None, version: str) -> tuple[str, str | None]:
    """The two states `version` stands between: before it, and it (None: what is on disk)."""
    if run is not None:
        return run.place["base"], run.place["head"]
    found = story(git, top)
    if version == "own":
        return found[0].sha, None
    at = next((i for i, entry in enumerate(found) if entry.sha == version), None)
    if at is None:
        raise ApiError("unknown_ref", said("openwork.versions.gone"))
    return found[at + 1].sha if at + 1 < len(found) else git.nothing(top), version


def _run(daemon: Daemon, space_id: str, version: str) -> Run | None:
    if not version.startswith("agrun_"):
        return None
    run = RunTable(daemon.store).get(version)
    if run is None or run.space_id != space_id or not run.place.get("head"):
        raise ApiError("unknown_ref", said("openwork.versions.gone"))
    return run


def _new(top: Path, path: str) -> Lines:
    """A file of the person's that no version holds yet, as one place."""
    try:
        with (top / path).open("rb") as f:
            data = f.read(TEXT_BYTES + 1)
    except OSError:
        return Lines(path, "A", None, None)
    if b"\0" in data or len(data) > TEXT_BYTES:
        return Lines(path, "A", None if b"\0" in data else LINES_MAX + 1, 0)
    lines = tuple(data.decode("utf-8", "replace").splitlines())
    return Lines(path, "A", len(lines), 0, ((1, (), lines),) if lines else ())


def differing(git: Git, top: Path, old: str, new: str | None, only: list[str] | None = None) -> list[Lines]:
    """The files that differ, with the places in the first of them that are short enough to be read."""
    found = git.differing(top, old, new, only)
    if new is None:
        there = {one.path for one in found}
        found += [_new(top, p) for p in _own(git, top)[0] if p not in there and (only is None or p in only)]
    return [
        one
        if n >= FILES_MAX or one.parts or one.added is None or one.removed is None or holds_key(one.path)
        or one.added + one.removed > LINES_MAX
        else git.places(top, old, new, one)
        for n, one in enumerate(found)
    ]  # fmt: skip


def _change(one: Lines) -> FileChange:
    how: dict[str, Literal["new", "gone", "changed"]] = {"A": "new", "D": "gone"}
    out: FileChange = {"path": shown(one.path), "how": how.get(one.how, "changed"), "parts": []}
    if holds_key(one.path):
        out["unshown"] = "key"
    elif one.added is None or one.removed is None:
        out["unshown"] = "no_text"
    elif one.added + one.removed > LINES_MAX:
        out["unshown"] = "more"
    else:
        out["parts"] = [_lines(at, was, now) for at, was, now in one.parts]
    return out


def _lines(at: int, was: tuple[str, ...], now: tuple[str, ...]) -> ChangedLines:
    return {"at": at, "was": [_line(x) for x in was], "now": [_line(x) for x in now]}


def _line(text: str) -> str:
    return text if len(text) <= LINE_CHARS else text[:LINE_CHARS] + "…"


def changes(daemon: Daemon, space_id: str, version: str) -> VersionChanges:
    run = _run(daemon, space_id, version)
    git, top = daemon.runs.folder(space_id)
    try:
        old, new = _between(git, top, run, version)
        found = differing(git, top, old, new)
    except GitError as e:
        raise _stuck() from e
    out: VersionChanges = {"files": [_change(one) for one in found[:FILES_MAX]]}
    if len(found) > FILES_MAX:
        out["more"] = len(found) - FILES_MAX
    return out


def _kind(path: str) -> Literal["page", "text", "picture", "other"]:
    if holds_key(path) or _NO_TEXT.search(path):
        return "other"
    return "page" if _PAGE.search(path) else "picture" if _PICTURE.search(path) else "text"


def look(daemon: Daemon, space_id: str, version: str) -> VersionLook:
    """The files of a version, a page of the top folder first."""
    git, top = daemon.runs.folder(space_id)
    try:
        at = _between(git, top, _run(daemon, space_id, version), version)[1]
        held = git.held(top, at or "HEAD")
    except GitError as e:
        raise _stuck() from e
    files: list[VersionFile] = [
        {"path": path, "kind": _kind(path), "size": size} for path, (_, _, size) in held.items() if size >= 0
    ]
    files.sort(key=lambda f: (f["kind"] != "page", f["path"].count("/"), f["path"] != "index.html"))
    out: VersionLook = {"files": files[:LOOK_MAX]}
    if len(files) > LOOK_MAX:
        out["more"] = len(files) - LOOK_MAX
    return out


def file(daemon: Daemon, space_id: str, version: str, path: str) -> VersionFileText:
    """One file as it was then. A key is named and not shown."""
    git, top = daemon.runs.folder(space_id)
    try:
        at = _between(git, top, _run(daemon, space_id, version), version)[1]
        entry = git.held(top, at or "HEAD").get(path)
        if entry is None or entry[2] < 0:
            raise ApiError("unknown_ref", said("openwork.versions.gone"))
        kind = _kind(path)
        if kind == "other" or (kind == "picture" and entry[2] > PICTURE_BYTES):
            return {"path": path}
        data = git.blob(top, entry[1])
    except GitError as e:
        raise _stuck() from e
    if kind == "picture":
        what = mimetypes.guess_type(path)[0] or "image/png"
        return {"path": path, "data": f"data:{what};base64,{base64.b64encode(data).decode('ascii')}"}
    if b"\0" in data[:TEXT_BYTES]:
        return {"path": path}
    out: VersionFileText = {"path": path, "text": data[:TEXT_BYTES].decode("utf-8", "replace")}
    if len(data) > TEXT_BYTES:
        out["cut"] = True
    return out


# --- the person's own changes, for whoever builds on them ------------------------------------------------


def theirs(git: Git, top: Path, since: str, tip: str, paths: list[str]) -> list[Lines]:
    """What changed in `paths` between the commit a piece started from and the branch as it is."""
    return [replace(one, path=shown(one.path)) for one in differing(git, top, since, tip, paths)]
