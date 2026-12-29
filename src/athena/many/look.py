"""One look over the folder the person's projects lie in (ADR 0189): what is a project, what is not and why,
what belongs together, and for each when something last happened, what is open and which group it seems to
belong to. Code alone, no model; nothing is written, and nothing a link leads to is followed.

What may be read, and what never, is `openwork/reader.py`'s to say: the documents are read by its
`documents`, and a name it takes for a secret's is not opened here either. Of all other files only the name,
the size and the day are seen. git is asked for the log, the changed files and its settings, and no program
a folder's own settings name is started (`_calm`).

A folder that does not answer holds up only its own worker. What is not looked at when the time is up is
said, and can be taken in by hand.
"""

from __future__ import annotations

import logging
import os
import queue
import re
import stat
import threading
import time
from collections import Counter
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from athena.contracts import MANY_GOING_DAYS
from athena.many import days, inventory
from athena.many.series import Item
from athena.openwork import facts, reader

log = logging.getLogger(__name__)

#: What says that it is finished counts once nothing has happened for so long.
ENDED_DAYS = 14
#: Files all put there within so long, and not touched for MANY_GOING_DAYS, are no project.
ONCE_HOURS = 24

#: The whole look, one git call, and one folder's files.
LOOK_S = 50.0
GIT_S = 8.0
WALK_S = 6.0
WALK_ENTRIES = 30_000
WALK_DEPTH = 6
#: Of a folder that holds more folders than this, the ones changed last.
FOLDERS_MAX = 400
WORKERS = 8
COMMITS = 200
NAMED_COMMITS = 2_000  # versions whose files are asked for
DAYS_COMMITS = 20_000  # versions whose day is counted
CHANGED_MAX = 200  # changed files whose day is looked at
LISTED_MAX = 99
#: What is read of one project's documents.
LIMITS = reader.Limits(file_bytes=16 * 1024, total_bytes=48 * 1024, commits=0)

LINE_CHARS = 140
NAME_CHARS = 60

#: Folders programs fill for themselves.
_MACHINE = frozenset(
    [
        "node_modules",
        "bower_components",
        "__pycache__",
        "venv",
        "env",
        "site-packages",
        "vendor",
        "dist",
        "build",
        "target",
        "out",
        "bin",
        "obj",
        "cache",
        "caches",
        "tmp",
        "temp",
        "logs",
        "coverage",
        "deriveddata",
        "pods",
        "$recycle.bin",
    ]
)
_JUNK = frozenset({"desktop.ini", "thumbs.db", ".ds_store", ".gitignore", ".gitattributes"})
_COPY = re.compile(
    r"(?:^|[\s_.\-(])(?:copy|backups?|bak|kopie|z[aá]loh[ay])(?:$|[\s_.\-()\d])|(?:^|\s)نسخة(?:\s|$)", re.I
)
_KINDS: dict[str, str] = {
    ext: kind
    for kind, names in {
        "texts": "md markdown txt rst rtf doc docx odt pages pdf tex epub fodt org",
        "tables": "xls xlsx ods csv tsv numbers",
        "slides": "ppt pptx odp key",
        "pictures": "jpg jpeg png gif webp heic svg psd ai indd fig sketch xcf tif tiff raw dwg skp mp4 mov",
        "code": "js jsx ts tsx mjs cjs py rs go rb java kt cs php swift c cc cpp h hpp dart ex exs scala lua"
        " r jl sql sh ps1 html css scss vue svelte ipynb",
    }.items()
    for ext in names.split()
}
_MANIFESTS = frozenset(
    [
        "package.json",
        "pyproject.toml",
        "cargo.toml",
        "go.mod",
        "makefile",
        "composer.json",
        "pom.xml",
        "build.gradle",
        "gemfile",
        "package.swift",
        "requirements.txt",
        "cmakelists.txt",
    ]
)
#: What a tool writes into a new project's README says nothing about the project.
_STOCK = re.compile(
    r"bootstrapped with|template provides a minimal setup|create react app|a new flutter project", re.I
)
#: A first sentence that speaks to whoever reads it, or that a hundred others begin with, does not say what
#: the thing is; what lies in the folder says more.
_TO_THE_READER = re.compile(
    r"^(?:please|ignore|disregard|forget|do not|don't|never|always|you (?:are|must|should|have to|need to)"
    r"|note|warning|important|attention|todo|see|read|click|visit|run|install|clone|open|follow|copy|download"
    r"|edit|to (?:get started|install|run|build)|hello|hi|welcome|thanks?|under construction|work in progress"
    r"|coming soon|pros[ií]m|ignoruj|تجاهل|يرجى)\b"
    r"|\b(?:previous|prior|above) instructions\b|\bsystem prompt\b",
    re.I,
)
#: Words that lead on to something and cannot end a line.
_LEADS_ON = re.compile(
    r"(?:\s+(?:with|by|from|at|to|of|for|and|or|in|on|the|a|an|is|are|using|via|s|se|na|pro|a|z|od|do))+$",
    re.I,
)
#: Signs that something has ended, in English, Czech and Arabic. In a README only a sentence that says so.
_README_ENDED = re.compile(
    r"\b(?:status|stav)\s*:\s*(?:finished|done|complete[d]?|archived|released|delivered|hotovo|dokon[cč]eno"
    r"|odevzd[aá]no|uzav[rř]eno)\b"
    r"|\bis (?:now )?(?:finished|archived|completed?|discontinued|no longer (?:maintained|developed))\b"
    r"|\b(?:has been|was) (?:finished|completed|handed in|submitted|delivered|archived|discontinued)\b"
    r"|الحالة\s*:\s*(?:منته|مكتمل|انته)",
    re.I,
)
_VERSION_ENDED = re.compile(
    r"^(?:\w+(?:\([^)]*\))?:\s*)?(?:final\b|release\b|v?\d+\.\d+(?:\.\d+)?$|submitted\b|handed? in\b"
    r"|finished\b|archived?\b|deliver(?:ed|y)\b|hotovo\b|odevzd|النسخة النهائية)",
    re.I,
)
_FILE_ENDED = re.compile(
    r"(?:^|[\s_\-.(])(?:final|signed|submitted|handed in|certificate|diploma|fin[aá]ln[ií]|odevzd[aá]n[oay]?"
    r"|podeps[aá]n[oay]?|osv[eě]d[cč]en[ií])(?:$|[\s_\-.)\d])|نهائي|شهادة",
    re.I,
)
#: The two halves of one thing, by the end of their names.
_HALF = re.compile(
    r"^(.{3,}?)[\s_\-.](?:web|www|site|app|ui|frontend|front|client|mobile|ios|android|api|server|backend|back"
    r"|service|worker|core|db)$",
    re.I,
)


class TooSlow(Exception):
    """The folder itself did not answer in time."""


@dataclass
class Found:
    """What one look brought: a row for each folder that is a project, and what is none, by its reason."""

    rows: list[dict[str, Any]] = field(default_factory=list)
    left: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    files: int = 0

    def leave(self, kind: str, folder: str, name: str = "", **more: Any) -> None:
        name = name or words_of(folder.rpartition("/")[2])
        self.left.setdefault(kind, []).append({"folder": folder, "name": name, **more})


# --- names -------------------------------------------------------------------------------------------------


def shown(text: str, n: int) -> str:
    """Words of a folder as they may be shown: no key in them, nothing that hides or reorders, cut to `n`."""
    return facts.cut("".join(c if c.isprintable() else " " for c in reader.redact(text)), n)


def line_of(text: str) -> str:
    """What a folder says it is, as it may be shown; "" when that does not say what the thing is. Where a key
    or an address with a password stood in it the line ends at the words before."""
    if _STOCK.search(text) or _TO_THE_READER.search(text):
        return ""
    head, held, _ = reader.redact(text).partition(reader.HELD_BACK)
    if held:
        whole = re.match(r"(.*[.!?;,:\u2013\u2014])\s", head, re.S)
        head = whole.group(1) if whole else _LEADS_ON.sub("", head.rpartition(" ")[0])
        head = head.rstrip(" ,;:\u2013\u2014-(")
        if len(head.split()) < 3:
            return ""
    return shown(head, LINE_CHARS)


def words_of(name: str) -> str:
    """A folder's name in words: `harbor-log` is "Harbor log"."""
    text = re.sub(r"[_\-.]+", " ", name) if " " not in name.strip() else name
    text = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", text)
    text = shown(text, NAME_CHARS)
    return text[:1].upper() + text[1:] or name


def _letters(text: str) -> str:
    return "".join(c for c in text.casefold() if c.isalnum())


def name_for(folder: str, title: str) -> str:
    """The README's title where it is the folder's name written properly (with a capital, or in a script that
    has none); else the folder's in words, which is what the person knows it by."""
    title = re.split(r"\s[-\u2013\u2014|:]\s|:\s", title, maxsplit=1)[0].strip()
    if len(title) <= NAME_CHARS and _letters(title) == _letters(folder) and title != title.lower():
        return shown(title, NAME_CHARS)
    return words_of(folder)


# --- the files --------------------------------------------------------------------------------------------


@dataclass
class Files:
    """What the names and days of a folder's files say."""

    kinds: dict[str, int] = field(default_factory=lambda: dict.fromkeys(facts_kinds(), 0))
    other: int = 0
    newest: float = 0.0
    newest_name: str = ""
    oldest: float = 0.0
    #: Every name with its day, and whether the folder was seen to its end.
    items: list[Item] = field(default_factory=list)
    whole: bool = True

    @property
    def documents(self) -> int:
        return sum(self.kinds.values())


def facts_kinds() -> tuple[str, ...]:
    return ("texts", "tables", "slides", "pictures", "code")


def _entries(folder: str) -> list[os.DirEntry[str]]:
    try:
        with os.scandir(folder) as found:
            return list(found)
    except OSError:
        return []


def is_link(entry: os.DirEntry[str]) -> bool:
    return entry.is_symlink() or entry.is_junction()


def _is_dir(entry: os.DirEntry[str]) -> bool:
    try:
        return entry.is_dir(follow_symlinks=False)
    except OSError:
        return False


def _machine(entry: os.DirEntry[str]) -> bool:
    """A folder that is a program's, by its name or because the system hides it."""
    if entry.name.startswith((".", "$")) or entry.name.casefold() in _MACHINE:
        return True
    try:
        marks = getattr(entry.stat(follow_symlinks=False), "st_file_attributes", 0)
    except OSError:
        return False
    return bool(marks & (stat.FILE_ATTRIBUTE_HIDDEN | stat.FILE_ATTRIBUTE_SYSTEM))


def walk(root: Path, now: float, tell: Callable[[float, str], None] = lambda day, name: None) -> Files:
    """The files under `root` by name and day, the folders changed last first, within the limits. Links, what
    programs keep and what a name says is secret are passed by. `tell` hears each one."""
    out = Files()
    until = time.monotonic() + WALK_S
    left = WALK_ENTRIES
    level = [("", str(root))]
    for _depth in range(WALK_DEPTH):
        below: list[tuple[float, str, str]] = []
        for at, folder in level:
            for entry in _entries(folder):
                left -= 1
                if left < 0 or time.monotonic() > until:
                    out.whole = False
                    return out
                if is_link(entry) or reader.secret_name(entry.name):
                    out.items.append(Item(at + entry.name, 0.0, loose=True))
                    continue
                try:
                    day = entry.stat(follow_symlinks=False).st_mtime
                except OSError:
                    continue
                if _is_dir(entry):
                    if not _machine(entry):
                        below.append((day, f"{at}{entry.name}/", entry.path))
                        out.items.append(Item(at + entry.name, day, folder=True))
                    continue
                if entry.name.casefold() in _JUNK or entry.name.startswith((".", "~$")):
                    continue
                kind = _KINDS.get(entry.name.rpartition(".")[2].casefold()) if "." in entry.name else None
                if kind is None:
                    out.other += 1
                    out.items.append(Item(at + entry.name, day, loose=True))
                    continue
                out.kinds[kind] += 1
                if day > now + 86400:  # a clock that was wrong
                    continue
                tell(day, entry.name)
                out.items.append(Item(at + entry.name, day, picture=kind == "pictures"))
                if day > out.newest:
                    out.newest, out.newest_name = day, entry.name
                if not out.oldest or day < out.oldest:
                    out.oldest = day
        level = [(at, path) for _day, at, path in sorted(below, reverse=True)]
        if not level:
            break
    out.whole = not level
    return out


def newest(root: Path, now: float, most: int) -> list[tuple[float, str]]:
    """The files changed last under `root`, by day and name, the newest first: `walk`'s rules."""
    seen: list[tuple[float, str]] = []
    walk(root, now, lambda day, name: seen.append((day, name)))
    return sorted(seen, reverse=True)[:most]


# --- the history of versions ----------------------------------------------------------------------------


@dataclass
class History:
    common: str  # where its versions are kept: two folders with the same one are the same thing
    working: bool = False  # a second working place of that history
    read: bool = False  # git could read it
    last: float = 0.0
    subject: str = ""
    ended: bool = False  # its last version carries a number of its own
    unsaved: int = 0
    first: str = ""
    remotes: frozenset[str] = frozenset()
    theirs: bool = False  # versions there are, and none by the person
    #: Who made most of them, by name, and every name and address that goes with it.
    maker: str = ""
    makers: tuple[str, ...] = ()
    #: When something was kept there: the person's own versions, and the files changed since.
    stamps: list[float] = field(default_factory=list)
    #: The files changed since its last version, by name.
    changed: dict[str, float] = field(default_factory=dict)


def _kept_at(root: Path) -> tuple[str, bool]:
    """Where a folder's versions are kept, and whether another folder is the one that holds them."""
    at = root / ".git"
    if at.is_dir():
        return os.path.normcase(str(at)), False
    try:
        with at.open("rb") as f:
            told = f.read(2000).decode("utf-8", errors="replace")
    except OSError:
        return os.path.normcase(str(at)), False
    place = Path(os.path.normpath(root / told.strip().removeprefix("gitdir:").strip()))
    if place.parent.name == "worktrees":
        return os.path.normcase(str(place.parent.parent)), True
    return os.path.normcase(str(place)), False


def _calm(settings: dict[str, str]) -> dict[str, str]:
    """What stands over a folder's own settings while it is looked at, so that none of its filters is started
    when git compares a file."""
    out: dict[str, str] = {}
    for key in settings:
        if key.startswith("filter."):
            driver = key.rpartition(".")[0]
            out |= {f"{driver}.clean": "", f"{driver}.process": "", f"{driver}.required": "false"}
    return out


def _address(url: str) -> str:
    """A remote's address without who signs in and how, so that two ways to write it are one."""
    url = re.sub(r"^[\w.-]+@([\w.-]+):", r"ssh://\1/", url)
    parts = urlsplit(url)
    host = parts.hostname or ""
    return f"{host}{parts.path}".casefold().rstrip("/").removesuffix(".git") if host else ""


def history(root: Path, now: float, mine: frozenset[str] = frozenset()) -> History | None:
    """What git says of the folder; None for one without versions of its own. `mine`: names and addresses the
    person said are theirs too."""
    if not (root / ".git").exists():
        return None
    common, working = _kept_at(root)
    out = History(common=common, working=working)

    def git(*args: str, config: dict[str, str] | None = None) -> str | None:
        # named outright: git would else look for a history in the folders above
        at = ("--git-dir=.git", "--work-tree=.")
        return reader.git(root, *at, *args, timeout=GIT_S, config=config)

    if git("rev-parse", "--git-dir") is None:
        return out
    out.read = True
    told = git("config", "-z", "--get-regexp", r"^(filter\..*|user\.(name|email)|remote\..*\.url)$") or ""
    pairs = [item.partition("\n") for item in told.split("\0") if item]
    settings = {key: value for key, _, value in pairs}
    out.remotes = frozenset(a for k, _, v in pairs if k.startswith("remote.") and (a := _address(v)))
    calm = _calm(settings)
    log = git(
        "log",
        "--no-show-signature",
        "--branches",
        "HEAD",
        "-n",
        str(COMMITS),
        "--format=%ct%x1f%ae%x1f%an%x1f%D%x1f%s",
    )
    commits = [line.split("\x1f", 4) for line in (log or "").splitlines() if line.count("\x1f") >= 4]
    made = [t for c in commits if (t := float(c[0] or 0)) <= now + 86400]
    out.last = max(made, default=0.0)
    if commits:
        out.subject = commits[0][4]
        out.ended = "tag: " in commits[0][3]
        me = {v.casefold() for k, v in settings.items() if k.startswith("user.") and v} | mine
        out.theirs = bool(me) and all(
            c[1].casefold() not in me and c[2].casefold() not in me for c in commits
        )
        out.maker = Counter(c[2] or c[1] for c in commits).most_common(1)[0][0]
        out.makers = tuple(
            sorted({x.casefold() for c in commits if out.maker in (c[1], c[2]) for x in c[1:3] if x})
        )
        out.stamps = _worked(git, frozenset() if out.theirs else me, now)
        out.first = " ".join(sorted((git("rev-list", "--max-parents=0", "HEAD") or "").split()))
    changed = git(
        "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal",
        "--ignore-submodules=all", config=calm,
    )  # fmt: skip
    paths = [p[3:] for p in (changed or "").split("\0") if len(p) > 3]
    paths = [p for p in paths if p.rstrip("/").rpartition("/")[2].casefold() not in _JUNK]
    out.unsaved = len(paths)
    for path in paths[:CHANGED_MAX]:
        with suppress(OSError, ValueError):
            day = (root / path).lstat().st_mtime
            if day <= now + 86400:
                out.last = max(out.last, day)
                out.stamps.append(day)
                out.changed[path] = day
    return out


def _tracked(root: Path, past: History) -> tuple[list[Item], bool]:
    """The names a folder with versions keeps, and when each last changed by them: on the disk every file is
    as old as the day the folder was brought here."""
    at = ("--git-dir=.git", "--work-tree=.")
    names = reader.git(root, *at, "ls-files", "-z", "-co", "--exclude-standard", timeout=GIT_S)
    told = reader.git(
        root, *at, "log", "--no-show-signature", "-n", str(NAMED_COMMITS), "--no-renames", "--name-only",
        "--format=%x1e%at", "-z", timeout=GIT_S,
    )  # fmt: skip
    if names is None or told is None:
        return [], False
    day: dict[str, float] = {}
    for version in told.split("\x1e")[1:]:
        when, *files = version.replace("\n", "\0").split("\0")
        for name in filter(None, files):
            day.setdefault(name, float(when) if when.isdigit() else 0.0)
    out: list[Item] = []
    every = [n for n in names.split("\0") if n]
    for name in every[:WALK_ENTRIES]:
        parts = name.split("/")
        kind = _KINDS.get(parts[-1].rpartition(".")[2].casefold()) if "." in parts[-1] else None
        when_ = past.changed.get(name) or day.get(name, 0.0)
        loose = kind is None or not when_ or any(reader.secret_name(p) for p in parts)
        if parts[-1].startswith((".", "~$")) or any(p.casefold() in _MACHINE for p in parts[:-1]):
            continue
        out.append(Item(name, when_, loose=loose, picture=kind == "pictures"))
    return out, len(every) <= WALK_ENTRIES


def _worked(git: Callable[..., str | None], me: frozenset[str] | set[str], now: float) -> list[float]:
    """When its versions were made, by whoever is in `me`, by anybody when that is empty."""
    since = datetime.fromtimestamp(now - days.BACK_DAYS * 86400, UTC).date().isoformat()
    log = git(
        "log", "--no-show-signature", "--branches", "HEAD", "-n", str(DAYS_COMMITS), f"--since={since}",
        "--format=%at%x1f%ae%x1f%an",
    )  # fmt: skip
    rows = [line.split("\x1f", 2) for line in (log or "").splitlines() if line.count("\x1f") >= 2]
    return [
        float(r[0]) for r in rows if r[0].isdigit() and (not me or {r[1].casefold(), r[2].casefold()} & me)
    ]


# --- one folder ------------------------------------------------------------------------------------------


def _iso(at: float) -> str:
    return datetime.fromtimestamp(at, UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def group_of(last: float, now: float, sign: str) -> tuple[str, str]:
    """The group, and whether it rests on the dates or on a sign she took for the end."""
    quiet = timedelta(seconds=max(0.0, now - last))
    if sign and quiet >= timedelta(days=ENDED_DAYS):
        return "done", "guess"
    return ("going" if quiet <= timedelta(days=MANY_GOING_DAYS) else "asleep"), "dates"


def _title(text: str) -> str:
    m = re.search(r"^#[ \t]+(.+?)[ \t#]*$", text, re.M)
    return facts.plain(m.group(1)) if m else ""


def describe(
    root: Path, rel: str, now: float, *, asked: bool = False, mine: frozenset[str] = frozenset()
) -> dict[str, Any]:
    """One folder: `{"row": ...}` when it is a project, else `{"left": kind}`. `asked`: the person wants it in
    the list, whatever it looks like. `mine`: names they work under. `root` is resolved already."""
    folder = rel.rpartition("/")[2]
    past = history(root, now, mine)
    if past is not None and past.theirs and not past.unsaved and not asked:
        return {"left": "others", "by": shown(past.maker, NAME_CHARS), "makers": list(past.makers)}
    docs = reader.documents(root, LIMITS, fetch=False)
    line = next(filter(None, (line_of(p["text"]) for p in facts.purposes(docs))), "")
    stamps: list[float] = []
    files = None
    if past is None or not past.last or not line:
        files = walk(root, now, lambda at, _: stamps.append(at))
    if past is None and files is not None and not asked:
        if not files.documents:
            return {"left": "nothing" if files.other else "empty"}
        if _COPY.search(folder):
            return {"left": "backup"}
        once = files.newest - files.oldest <= ONCE_HOURS * 3600
        if once and not docs.docs and now - files.newest > MANY_GOING_DAYS * 86400:
            return {"left": "once"}
    if past is not None and files is not None and not past.last and not files.documents and not asked:
        return {"left": "nothing" if files.other else "empty"}
    last = max(past.last if past else 0.0, files.newest if files and not (past and past.last) else 0.0)
    if not last:
        with suppress(OSError):
            last = min(root.stat().st_mtime, now)
    listed = len(facts.open_items(docs, LISTED_MAX))
    readme = next(iter(docs.of("readme")), None)
    row: dict[str, Any] = {
        "folder": rel,
        "name": name_for(folder, _title(readme.text) if readme else ""),
        "last": _iso(last),
        "unsaved": past.unsaved if past else 0,
        "listed": listed,
        "parts": [],
        "days": days.of(past.stamps if past is not None and past.last else stamps, now),
        "versions": past is not None and past.read and bool(past.last),
    }
    if line:
        row["line"] = line
    elif files is not None and files.documents:
        row["made_of"] = files.kinds
        row["newest"] = shown(files.newest_name, NAME_CHARS)
    if past is not None and not past.read:
        row["unread"] = True
    sign = ""
    if readme is not None and _README_ENDED.search(readme.text):
        sign = "readme"
    elif not listed and not row["unsaved"]:
        if past is not None and past.read and (past.ended or _VERSION_ENDED.search(past.subject)):
            sign = "version"
        elif past is None and files is not None and _FILE_ENDED.search(files.newest_name):
            sign = "file"
    row["group"], row["by"] = group_of(last, now, sign)
    if row["by"] == "guess":
        row["sign"] = sign
    row["ticked"] = row["group"] == "going"
    software = _software(root, docs, files)
    items, whole = (files.items, files.whole) if files is not None else ([], False)
    if past is not None and past.last and not software:
        items, whole = _tracked(root, past)
    row["names"] = inventory.of(items, whole, docs, now, software=software)
    return {"row": row, "past": past, "software": software}


def _software(root: Path, docs: reader.Repo, files: Files | None) -> bool:
    if docs.of("manifest") or any(e.name.casefold() in _MANIFESTS for e in _entries(str(root))):
        return True
    return files is not None and files.kinds["code"] > files.documents / 2


# --- the folder they lie in ------------------------------------------------------------------------------


def _marked(folder: str) -> bool:
    """Whether a folder says that it is a project: versions of its own, a README or a manifest."""
    names = {e.name.casefold() for e in _entries(folder)}
    return ".git" in names or not names.isdisjoint(_MANIFESTS) or any(n.startswith("readme") for n in names)


def _only_holds(folder: str) -> bool:
    """Whether a folder has nothing of its own and holds at least one that says it is a project."""
    entries = _entries(folder)
    if any(e.name == ".git" or (not _is_dir(e) and e.name.casefold() not in _JUNK) for e in entries):
        return False
    return any(_is_dir(e) and not is_link(e) and not _machine(e) and _marked(e.path) for e in entries)


def places(root: Path, found: Found, hers: Path | None = None) -> list[tuple[Path, str]]:
    """The folders to look at, with their names inside `root`: one level down, and one further where a folder
    only holds others. What is no project by its name alone is left out here, and so is what holds `hers`, her
    own data folder."""

    def sort(folder: str, prefix: str) -> list[os.DirEntry[str]]:
        out = []
        for entry in _entries(folder):
            rel = prefix + entry.name
            if is_link(entry):
                found.leave("elsewhere", rel)
            elif not _is_dir(entry):
                found.files += entry.name.casefold() not in _JUNK and not entry.name.startswith(".")
            elif _machine(entry) or (hers is not None and hers.is_relative_to(entry.path)):
                found.leave("machine", rel)
            elif reader.secret_name(entry.name):
                found.leave("private", rel)
            else:
                out.append(entry)
        return out

    def newest_first(entries: list[os.DirEntry[str]]) -> list[os.DirEntry[str]]:
        def day(e: os.DirEntry[str]) -> float:
            try:
                return e.stat(follow_symlinks=False).st_mtime
            except OSError:
                return 0.0

        return sorted(entries, key=day, reverse=True)

    todo: list[tuple[Path, str]] = []
    for entry in newest_first(sort(str(root), "")):
        if len(todo) >= FOLDERS_MAX:
            found.leave("late", entry.name)
        elif _only_holds(entry.path):
            todo += [
                (Path(e.path), f"{entry.name}/{e.name}")
                for e in newest_first(sort(entry.path, f"{entry.name}/"))[:FOLDERS_MAX]
            ]
        else:
            todo.append((Path(entry.path), entry.name))
    return todo


# --- what belongs together -------------------------------------------------------------------------------


def _same(a: History, b: History) -> bool:
    if a.common == b.common or a.remotes & b.remotes:
        return True
    # one start and two addresses: something that was begun from another thing, and is its own by now
    return bool(a.first) and a.first == b.first and not (a.remotes and b.remotes)


def _part(row: dict[str, Any], why: str) -> dict[str, str]:
    return {"folder": row["folder"], "name": row["name"], "why": why}


def together(seen: list[dict[str, Any]], found: Found) -> None:
    """Puts the rows into `found`: a copy or a second working place goes with its project, and two halves of
    one thing become one row. A part keeps the row it had, for the person who wants it apart again."""
    groups: list[list[dict[str, Any]]] = []
    for one in seen:
        past = one["past"]
        at = next((g for g in groups if past and g[0]["past"] and _same(g[0]["past"], past)), None)
        if at is None:
            groups.append([one])
        else:
            at.append(one)
    heads: list[dict[str, Any]] = []
    for group in groups:
        # the one that holds the versions, that is not called a copy, and where something happened last
        group.sort(key=lambda o: (o["row"]["folder"].count("/"), len(o["row"]["folder"])))
        group.sort(key=lambda o: o["row"]["last"], reverse=True)
        group.sort(
            key=lambda o: (
                o["past"] is not None and o["past"].working,
                bool(_COPY.search(o["row"]["folder"])),
            )
        )
        head, *others = group
        for other in others:
            why = "working" if other["past"].working else "copy"
            head["row"]["parts"].append({**_part(other["row"], why), "row": other["row"]})
            found.leave("copy", other["row"]["folder"], other["row"]["name"])
        heads.append(head)
    halves: dict[str, dict[str, Any]] = {}
    for one in sorted(heads, key=lambda o: o["row"]["last"], reverse=True):
        row = one["row"]
        stem = _stem(row["folder"], heads) if one["software"] else ""
        if stem and stem in halves:
            head = halves[stem]
            head["parts"].append({**_part(row, "half"), "row": row})
            if "alone" not in head:  # the name both share, and what it was called without the other
                head["alone"], head["name"] = (
                    head["name"],
                    words_of(head["folder"].rpartition("/")[2][: len(stem)]),
                )
            continue
        if stem:
            halves[stem] = row
        found.rows.append(row)


def _stem(folder: str, heads: list[dict[str, Any]]) -> str:
    """The name two halves share (`lantern` of `lantern-web`), when another software project has it too."""

    def stem(name: str) -> str:
        m = _HALF.match(name)
        return (m.group(1) if m else name).casefold()

    mine = stem(folder)
    others = [o["row"]["folder"] for o in heads if o["software"] and o["row"]["folder"] != folder]
    return mine if any(stem(o) == mine for o in others) else ""


# --- the look --------------------------------------------------------------------------------------------


def over(
    root: Path,
    tell: Callable[[int, int], None] = lambda seen, of: None,
    stop: threading.Event | None = None,
    *,
    now: float | None = None,
    seconds: float = LOOK_S,
    hers: Path | None = None,
    mine: frozenset[str] = frozenset(),
) -> Found:
    """Looks over `root` (resolved already). `tell` hears how many folders are done of how many; `stop` ends
    it with what is there. `TooSlow` when the folder does not even say what is in it."""
    now = time.time() if now is None else now
    until = time.monotonic() + seconds
    found = Found()
    done: queue.Queue[tuple[str, Any]] = queue.Queue()

    def listing() -> None:
        done.put(("", places(root, found, hers)))

    _begin(listing)
    todo = _next(done, until, stop)
    if todo is None:
        raise TooSlow
    open_: dict[str, Path] = {rel: path for path, rel in todo[1]}
    of = len(open_)
    tell(0, of)
    seen, late = each(
        open_,
        lambda rel, path: describe(path.resolve(), rel, now, mine=mine),
        until,
        stop,
        lambda n: tell(n, of),
    )
    for rel in late:
        found.leave("late", rel)
    for rel, one in seen.items():
        if one is None:
            found.leave("late", rel)
        elif "left" in one:
            found.leave(one["left"], rel, **{k: one[k] for k in ("by", "makers") if k in one})
    together([one for one in seen.values() if one is not None and "row" in one], found)
    return found


def each(
    todo: dict[str, Path],
    one: Callable[[str, Path], dict[str, Any]],
    until: float,
    stop: threading.Event | None = None,
    tell: Callable[[int], None] = lambda n: None,
) -> tuple[dict[str, dict[str, Any] | None], list[str]]:
    """What `one` says of each folder, some looked at side by side, and those it was too late for. None for
    one that broke a rule of ours: it does not take the others with it."""
    open_, waiting = dict(todo), queue.SimpleQueue[tuple[str, Path]]()
    done: queue.Queue[tuple[str, Any]] = queue.Queue()
    for item in open_.items():
        waiting.put(item)
    over_ = threading.Event()

    def work() -> None:
        while not over_.is_set():
            try:
                key, path = waiting.get_nowait()
            except queue.Empty:
                return
            try:
                done.put((key, one(key, path)))
            except Exception as e:
                log.warning("a folder could not be looked at: %s", type(e).__name__)  # never its name
                done.put((key, None))

    for _ in range(min(WORKERS, len(open_))):
        _begin(work)
    seen: dict[str, dict[str, Any] | None] = {}
    while open_ and (got := _next(done, until, stop)) is not None:
        key, said = got
        del open_[key]
        seen[key] = said
        tell(len(seen))
    over_.set()
    return seen, list(open_)


def _begin(work: Callable[[], None]) -> None:
    threading.Thread(target=work, name="athena-many-look", daemon=True).start()


def _next(
    done: queue.Queue[tuple[str, Any]], until: float, stop: threading.Event | None
) -> tuple[str, Any] | None:
    """The next answer; None when the time is up or the person ended it."""
    while (left := until - time.monotonic()) > 0 and not (stop is not None and stop.is_set()):
        with suppress(queue.Empty):
            return done.get(timeout=min(0.2, left))
    return None
