"""What Athena reads of a folder she is pointed at (LIFECYCLE.md, 6), and nothing else.

Only files on a short list are opened (the README, agent instructions, manifests, the docs index and a
roadmap), and the planning documents they link (a plan, roadmap, to-do, backlog or lifecycle, by the
file's name or the link's words, and those such a document links in turn), each resolved and required to
stay inside the folder, so a link cannot lead her elsewhere (of its lockfiles only the names are asked of
git). A
file or folder whose name says it holds secrets is never opened, whatever links to it. What is read is
cut to the person's limits (`adopt_file_kb`, `adopt_read_kb`, `adopt_commits`), and anything in it
that looks like a key or a password is held back before it is kept or sent to a model. Nothing is
written inside the folder: git is only asked for its log, with its optional locks off.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

FileKind = Literal["readme", "agents", "manifest", "docs", "plan"]

#: Read in this order, so the total limit cuts the least telling files first. Names are matched without
#: case; a `*` stands for one folder.
ALLOWED: tuple[tuple[FileKind, str], ...] = (
    ("readme", "README.md"),
    ("readme", "README"),
    ("readme", "README.rst"),
    ("readme", "README.txt"),
    ("agents", "AGENTS.md"),
    ("agents", "CLAUDE.md"),
    ("agents", "GEMINI.md"),
    ("agents", ".github/copilot-instructions.md"),
    ("agents", "CONTRIBUTING.md"),
    ("manifest", ".ai/manifest.yaml"),
    ("manifest", "package.json"),
    ("manifest", "pyproject.toml"),
    ("manifest", "Cargo.toml"),
    ("manifest", "go.mod"),
    ("manifest", "Makefile"),
    ("manifest", "composer.json"),
    ("manifest", "apps/*/package.json"),
    ("manifest", "packages/*/package.json"),
    ("docs", "docs/features/README.md"),
    ("docs", "docs/README.md"),
    ("docs", "docs/index.md"),
    ("docs", "docs/roadmap.md"),
    ("docs", "ROADMAP.md"),
    ("docs", "TODO.md"),
)
#: A link to a planning document: its file is named so ("ROADMAP.md", "todo.txt"), or its words end by
#: naming one ("Port plan", "the backlog"); "Plans and budgets" or an ADR about plans is none. Only text
#: files are followed.
_PLANNING_WORD = r"(plan|planning|road ?map|to-?do|backlog|lifecycle)"
_PLANNING_NAME = re.compile(rf"^{_PLANNING_WORD}$", re.I)
_PLANNING_WORDS = re.compile(rf"\b{_PLANNING_WORD}\W*$", re.I)
_LINK = re.compile(r"\[([^\]\n]*)\]\(<?([^)\s>#?]+)(?:[#?][^)\s>]*)?>?(?:\s+\"[^\"]*\")?\)")
_TEXT_FILE = re.compile(r"\.(md|markdown|txt|rst)$", re.I)
#: The lockfiles setup is proposed from (facts.setup), pnpm's before npm's.
LOCKFILES = ("pnpm-lock.yaml", "package-lock.json", "uv.lock")
#: Folders one `*` of a pattern looks into, at most.
FOLDERS_MAX = 12
GIT_TIMEOUT_S = 20
#: Windows marks so a file that lies in a cloud folder and not on the disk (OFFLINE, RECALL_ON_OPEN,
#: RECALL_ON_DATA_ACCESS).
_FETCHED_WHEN_READ = 0x1000 | 0x40000 | 0x400000

#: A name that says it holds secrets: never opened, by itself or as the target of a link.
_SECRET_NAME = re.compile(
    r"^\.env($|\.)|\.env$|\.(pem|key|pfx|p12|jks|keystore|kdbx|ppk|asc|gpg)$|^id_(rsa|dsa|ecdsa|ed25519)"
    r"|^\.(netrc|npmrc|pypirc|git-credentials|htpasswd)$|credential|secret|password"
    r"|^(\.git|\.ssh|\.aws|\.gnupg|\.kube|\.azure)$",
    re.I,
)

HELD_BACK = "[held back]"
#: What looks like a key or a password inside a file she may read.
_SECRETS = (
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S),
    re.compile(
        r"\b(?:sk|pk|rk)-[\w-]{8,}|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{8,}|\bgithub_pat_\w{8,}"
        r"|\bxox[abprs]-[\w-]{8,}|\bAKIA[0-9A-Z]{12,}|\bAIza[\w-]{20,}"
        r"|\beyJ[\w-]{10,}\.[\w-]+(?:\.[\w-]*)?"
        r"|\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}|\bwhsec_[A-Za-z0-9]{8,}"
    ),
)
#: What follows "Bearer" or an Authorization header's scheme. A bare "Bearer" counts only before a value
#: with a digit in it, so that prose about bearer tokens stays.
_HEADER = re.compile(
    r"(\b(?i:authorization)[\"']?\s*[:=]\s*[\"']?(?i:bearer|basic|token|apikey)\s+(?![$<{])"
    r"|\b[Bb]earer\s+(?=[\w.~+/=-]*\d))[\w.~+/=-]{8,}"
)
#: A name that says it holds a secret, up to where its value starts; a value that is plainly a
#: placeholder is none.
_NAMED = (
    r"(?i)\b([\w.-]*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|authorization"
    r"|(?<![a-z])(?:pass|pwd)(?![a-z]))[\w.-]*[\"']?\s*[:=]\s*)"
    r"(?![\"']?(?:\$|<|\{|\[|x{3}|\*{3}|your\b))"
)
_ASSIGNED = re.compile(_NAMED + r"([\"']?)([^\s\"',}{]{6,})\2")
#: A quoted value, spaces and all.
_QUOTED = re.compile(_NAMED + r"([\"'])(?:(?!\2)[^\n]){6,}\2")
_URL_USER = re.compile(r"(\b[a-z][a-z0-9+.-]*://)[^/\s:@]*:[^/\s@]+@", re.I)


def secret_name(name: str) -> bool:
    return _SECRET_NAME.search(name) is not None


def redact(text: str) -> str:
    """`text` with anything that looks like a key or a password held back."""
    for pattern in _SECRETS:
        text = pattern.sub(HELD_BACK, text)
    # the header first: its scheme would else be taken for the value, and the token left standing
    for pattern in (_HEADER, _QUOTED, _ASSIGNED):
        text = pattern.sub(lambda m: f"{m.group(1)}{HELD_BACK}", text)
    return _URL_USER.sub(lambda m: f"{m.group(1)}{HELD_BACK}@", text)


#: Words that have to stand in a text for `redact` to find anything in it: looked for first, in one pass.
_SIGN = re.compile(
    r"private key|(?:sk|pk|rk)[-_]|gh[pousr]_|github_pat_|xox[abprs]-|akia|aiza|eyj|whsec_|bearer"
    r"|authorization|password|passwd|secret|token|api[_-]?key|access[_-]?key|pass|pwd|://",
    re.I,
)
#: A name this long is no name. Trying each place of it as the start of one takes minutes for some tens of
#: thousands of characters, so a run like it is only looked through for the keys that are known by their form.
_RUN = re.compile(r"([\w.-]{120,})")
_PIECE = 4000


class TooSlow(Exception):
    """A text was not looked through for keys in the time there was."""


def redact_long(text: str, go_on: Callable[[], bool] = lambda: True) -> str:
    """`redact` for a text of any length, whoever wrote it: piece by piece, each ending at a line or a word
    where there is one. Raises TooSlow once `go_on` says no."""
    if _SIGN.search(text) is None:
        return text
    for pattern in _SECRETS:
        text = pattern.sub(HELD_BACK, text)
    out: list[str] = []
    at = 0
    while at < len(text):
        if not go_on():
            raise TooSlow
        end = at + _PIECE
        if end < len(text):
            cut = max(text.rfind("\n", at + _PIECE // 2, end), text.rfind(" ", at + _PIECE - 200, end))
            end = cut + 1 if cut > 0 else end
        parts = _RUN.split(text[at:end])
        out += [part if n % 2 or not part else redact(part) for n, part in enumerate(parts)]
        at = end
    return "".join(out)


def home_folder(slash: str = r"[\\/]+") -> re.Pattern[str]:
    """This person's home folder, in a path of any writing, and as a name made of one. `slash`: how the
    folders of a path are kept apart in the text that is looked at."""
    parts = [re.escape(part) for part in Path.home().parts[1:]]
    if not parts:
        return re.compile(r"(?!)")  # somebody at home in the whole computer: nothing of a path is theirs
    ways = [slash + slash.join(parts), *(["-" + "-".join(parts)] if len(parts) > 1 else [])]
    return re.compile(rf"(?:{'|'.join(ways)})(?!\w|\.\w)", re.I)


def without_home(text: str) -> str:
    """`text` with `~` for the person's own folder, its drive with it: where they keep things, and the name
    their computer knows them by, are nobody's business."""
    drive = r"(?:\b[a-z]:|(?<![\w.])/(?:mnt/)?[a-z](?=/)|\b[a-z]-(?=-))?" if sys.platform == "win32" else ""
    return re.sub(drive + home_folder().pattern, "~", text, flags=re.I)


#: An unquoted value of a line of code that could be a key: a name or a call there holds no digit, or a sign
#: no key has.
_MADE = re.compile(r"(?=\D*\d)[\w+/=~-]{8,}")


#: A quoted value in code that says of itself that it is no key, or how a check went (`pass: "passed"`): small
#: letters alone, in words joined by a dash, and at most a short number at the end. Any other digit, capital
#: or sign could be a key.
_NO_KEY = re.compile(
    r"(?:passed|failed|skipped|(?:no|not|fake|made-up|invented|dummy|example|sample|placeholder)"
    r"(?:-[a-z]{1,12}){0,3}(?:-[a-z]{1,12}|-\d{1,4}))"
)


def _could_be(value: str) -> bool:
    return len(value) > 32 or _NO_KEY.fullmatch(value) is None


def holds_secret(text: str, *, code: bool = False) -> bool:
    """Whether `text` holds what `redact` would hold back. `code`: it is a program's, where `token = read(x)`,
    a sentence about passwords and a value that calls itself made up are everyday lines and no key."""
    if any(p.search(text) for p in (*_SECRETS, _HEADER, _URL_USER)):
        return True
    for m in _QUOTED.finditer(text):
        value = m[0][len(m[1]) + 1 : -1]
        if not code or (" " not in value and _could_be(value)):
            return True
    return any(
        not code or (_could_be(m[3]) if m[2] else _MADE.fullmatch(m[3])) for m in _ASSIGNED.finditer(text)
    )


@dataclass(frozen=True)
class Doc:
    path: str  # relative to the folder, with forward slashes
    kind: FileKind
    text: str
    cut: bool = False  # the file was longer than the limit

    @property
    def named(self) -> str:
        """Its path, and how much of it was read where that is not all of it."""
        return (
            f"{self.path} (only its first {round(len(self.text.encode()) / 1024)} KB)"
            if self.cut
            else self.path
        )


@dataclass
class Repo:
    root: Path
    docs: list[Doc] = field(default_factory=list)
    commits: list[str] = field(default_factory=list)
    #: The lockfiles git tracks, so a run's fresh copy has them: their paths only, none is opened.
    locks: list[str] = field(default_factory=list)
    #: Allowed files that were there and not read, with why: `size` (the total was used up).
    skipped: list[str] = field(default_factory=list)

    @property
    def name(self) -> str:
        return self.root.name

    def of(self, kind: FileKind) -> list[Doc]:
        return [d for d in self.docs if d.kind == kind]

    def doc(self, path: str) -> Doc | None:
        return next((d for d in self.docs if d.path.lower() == path.lower()), None)


@dataclass(frozen=True)
class Limits:
    file_bytes: int
    total_bytes: int
    commits: int


def _children(folder: Path, listed: dict[Path, list[Path]]) -> list[Path]:
    """What stands in `folder`, listed once however many patterns ask."""
    if folder not in listed:
        try:
            listed[folder] = sorted(folder.iterdir())
        except OSError:
            listed[folder] = []
    return listed[folder]


def _found(root: Path, pattern: str, listed: dict[Path, list[Path]]) -> list[Path]:
    """The paths a pattern names, as written on disk; a secret-named step ends the search."""
    here = [root]
    for part in pattern.split("/"):
        there: list[Path] = []
        for folder in here:
            inside = _children(folder, listed)
            if part == "*":
                there += [p for p in inside if p.is_dir() and not secret_name(p.name)][:FOLDERS_MAX]
                continue
            child = next((p for p in inside if p.name.lower() == part.lower()), None)
            if child is not None and not secret_name(child.name):
                there.append(child)
        here = there
    return here


def safe_file(root: Path, path: Path) -> Path | None:
    """`path` resolved, when it is a file inside `root` (itself resolved) and no step of where it really
    is holds secrets by name; else None."""
    try:
        real = path.resolve(strict=True)
        inside = real.relative_to(root)
    except (OSError, ValueError):
        return None
    if any(secret_name(part) for part in inside.parts) or not real.is_file():
        return None
    return real


def _read(path: Path, limit: int) -> tuple[str, bool] | None:
    try:
        with path.open("rb") as f:
            raw = f.read(limit + 1)
    except OSError:
        return None
    if b"\x00" in raw:  # not text
        return None
    text = raw[:limit].decode("utf-8-sig", errors="replace")
    return text.replace("\r\n", "\n"), len(raw) > limit


def text_of(root: Path, name: str, limit: int = 256 * 1024) -> str | None:
    """One file at the top of `root` (resolved already), under the same rules as the rest: None when it is
    not there, leads out of the folder, holds secrets by its name, is no text or is longer than `limit`."""
    path = safe_file(root, root / name)
    got = _read(path, limit) if path is not None else None
    return None if got is None or got[1] else got[0]


def git(
    root: Path, *args: str, timeout: float = GIT_TIMEOUT_S, config: dict[str, str] | None = None
) -> str | None:
    """A read-only git command in `root`: its output, or None when git is not there, refuses or takes longer
    than `timeout`. `config` stands over what the folder's own settings say."""
    exe = shutil.which("git")
    if exe is None:
        return None
    # and nothing is fetched for a copy that holds only a part of its history
    env = {**os.environ, "GIT_OPTIONAL_LOCKS": "0", "GIT_TERMINAL_PROMPT": "0"}
    env |= {"GIT_NO_LAZY_FETCH": "1", "GIT_ALLOW_PROTOCOL": "none"}  # the second for a git before 2.45
    if config:
        env["GIT_CONFIG_COUNT"] = str(len(config))
        for i, (key, value) in enumerate(config.items()):
            env |= {f"GIT_CONFIG_KEY_{i}": key, f"GIT_CONFIG_VALUE_{i}": value}
    # the folder's own config must not start a program of its own while it is only being read
    command = [exe, "-C", str(root), "--no-pager", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false"]
    try:
        done = subprocess.run(
            [*command, *args],
            capture_output=True,
            timeout=timeout,
            env=env,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout.decode("utf-8", errors="replace") if done.returncode == 0 else None


def planning_links(root: Path, doc: Doc) -> list[Path]:
    """The planning documents `doc` links, as paths inside `root` (not yet checked as safe): a relative link
    to a text file whose name or link words say plan, roadmap, to-do, backlog or lifecycle."""
    out: list[Path] = []
    here = (root / doc.path).parent
    for words, target in _LINK.findall(doc.text):
        if ":" in target or target.startswith(("/", "\\")) or not _TEXT_FILE.search(target):
            continue  # a web address, a drive, an absolute path, or no document
        stem = target.rsplit("/", 1)[-1].rsplit(".", 1)[0]
        named = any(_PLANNING_NAME.match(part) for part in re.split(r"[-_. ]+", stem))
        if named or _PLANNING_WORDS.search(words):
            out.append(here / target)
    return out


def _elsewhere(path: Path) -> bool:
    """Whether a file's words are not on this computer: opening it would fetch it from a cloud folder."""
    try:
        return bool(getattr(path.stat(), "st_file_attributes", 0) & _FETCHED_WHEN_READ)
    except OSError:
        return True


def documents(root: Path, limits: Limits, *, fetch: bool = True, first: tuple[str, ...] = ()) -> Repo:
    """The folder's telling files and the planning documents they link, within the limits; git is not asked.
    `first`: files read before them, as planning documents. `root` is resolved already.
    `fetch` false leaves what a cloud folder would first have to bring."""
    repo = Repo(root=root)
    listed: dict[Path, list[Path]] = {}
    left = limits.total_bytes
    seen: set[Path] = set()

    def take(path: Path, kind: FileKind) -> None:
        nonlocal left
        real = safe_file(root, path)
        if real is None or real in seen:
            return
        seen.add(real)
        if not fetch and _elsewhere(real):
            return
        rel = real.relative_to(root).as_posix() if kind == "plan" else path.relative_to(root).as_posix()
        if left <= 0:
            repo.skipped.append(rel)
            return
        got = _read(real, min(limits.file_bytes, left))
        if got is None:
            return
        text, cut = got
        left -= len(text.encode("utf-8"))
        repo.docs.append(Doc(path=rel, kind=kind, text=redact(text), cut=cut))

    for pattern in first:
        for path in _found(root, pattern, listed):
            take(path, "plan")
    for kind, pattern in ALLOWED:
        for path in _found(root, pattern, listed):
            take(path, kind)
    # the planning documents the agent instructions and the docs index point at, then the ones those link
    queue = [d for d in repo.docs if d.kind in ("agents", "docs", "plan")]
    while queue:
        doc = queue.pop(0)
        had = len(repo.docs)
        for path in planning_links(root, doc):
            take(path, "plan")
        queue += repo.docs[had:]
    return repo


def read(root: Path, limits: Limits, first: tuple[str, ...] = ()) -> Repo:
    """The folder's documents (`documents`) and its last commits. `root` is resolved already."""
    repo = documents(root, limits, first=first)
    log = git(root, "log", "--no-show-signature", "--no-decorate", "-n", str(limits.commits), "--format=%s")
    repo.commits = [redact(line.strip()) for line in (log or "").splitlines() if line.strip()]
    tracked = git(root, "ls-files", "-z", "--", *(f"*{name}" for name in LOCKFILES))
    repo.locks = [p for p in (tracked or "").split("\0") if p.rpartition("/")[2] in LOCKFILES]
    return repo
