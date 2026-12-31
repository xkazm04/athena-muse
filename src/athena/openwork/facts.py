"""What the files of a folder say, derived by rule: what it is for, the features it names, the commands
that check it and what its own documents list as open. No model is called here; a model's reading
(buildup/adopt.py) starts from the same files, and the commands, the checks and the setup alike, are only
ever the ones found here, never a model's."""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
import tomllib
from itertools import islice
from pathlib import Path
from typing import TypedDict

from athena.openwork.reader import Doc, Repo, text_of

#: How many of each are offered; the person adds their own beyond them.
PURPOSES_MAX = 3
FEATURES_MAX = 8
COMMANDS_MAX = 6
OPEN_MAX = 6
NAME_CHARS = 64  # an option's label (OPTION_LABEL_MAX)
OPEN_CHARS = 110  # an open item's name, which becomes a goal's title
PURPOSE_CHARS = 240


class Sourced(TypedDict):
    text: str
    source: str  # the file it came from


class Command(TypedDict):
    command: str
    source: str


class Facts(TypedDict):
    name: str
    purposes: list[Sourced]
    features: list[Sourced]
    commands: list[Command]
    setup: list[Command]
    open: list[Sourced]
    commits: int
    read: list[str]
    skipped: list[str]
    agents: list[str]  # the coding agents installed here, preferred first
    instructions: list[str]  # the files that instruct agents


_FENCE = re.compile(r"^[ \t]*(```|~~~)[^\n]*\n(.*?)^[ \t]*\1", re.S | re.M)
_HEADING = re.compile(r"^(#{1,6})[ \t]+(.+?)[ \t#]*$", re.M)
_ITEM = re.compile(r"^(?:[-*+]|\d+[.)])[ \t]+(.+)$")
_BOLD_LEAD = re.compile(r"^\*\*(.+?)\*\*")
_LINK_LEAD = re.compile(r"^\[([^\]]+)\]\([^)]*\)")
_FEATURE_HEADING = re.compile(
    r"^(key |main |core )?features\b|^what (it|she|he|they|we) (does|do)\b|^capabilities\b|^highlights\b"
    r"|^what you get\b",
    re.I,
)
_OPEN_HEADING = re.compile(
    r"^(open( items| work| questions)?|roadmap|to ?do|next( steps)?|known (issues|limits)|not yet( done)?"
    r"|backlog)$"
    # a planning document's own words for what is still to do
    r"|^open (decisions|questions|items|work|for)\b|^not (tried|built|in this round)\b",
    re.I,
)
#: A line that is all bold: a planning document's heading in all but name ("**Open for the owner**").
_BOLD_LINE = re.compile(r"^\*\*([^*\n]+?)\*\*:?[ \t]*$", re.M)
_ABOUT_HEADING = re.compile(r"^(what this is|overview|about|the project|project)\b", re.I)


def plain(markdown: str) -> str:
    """Markdown as plain words: images and HTML dropped, links and emphasis flattened, one line."""
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)|<[^>]*>", " ", markdown)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"(\*\*|__)(.+?)\1", r"\2", text)
    text = re.sub(r"(?<![\w*])\*([^*\n]+)\*(?![\w*])", r"\1", text)
    text = text.replace("`", "")
    return " ".join(text.split())


def cut(text: str, n: int) -> str:
    """At most `n` characters, cut between words with an ellipsis."""
    text = " ".join(text.split())
    if len(text) <= n:
        return text
    head = text[: n - 1]
    head = head.rsplit(" ", 1)[0] if " " in head else head
    return head.rstrip(" ,;:.-(") + "…"


def _sentences(text: str, n: int) -> str:
    """Whole sentences of `text` up to `n` characters, else the text cut. A last sentence that only
    introduces a list (it ends with a colon) is left out."""
    kept = ""
    for sentence in (s for s in re.split(r"(?<=[.!?])\s+", text) if not s.endswith(":")):
        joined = f"{kept} {sentence}".strip()
        if len(joined) > n:
            break
        kept = joined
    return kept or cut(text, n)


def _sections(text: str) -> list[tuple[int, str, str]]:
    """(level, title, body) for every heading, the body running to the next heading of any level; the
    text before the first heading is (0, "", body). Fenced blocks are not read as headings."""
    bare = _FENCE.sub("", text)
    out: list[tuple[int, str, str]] = []
    last: tuple[int, str, int] = (0, "", 0)
    for m in _HEADING.finditer(bare):
        out.append((last[0], last[1], bare[last[2] : m.start()]))
        last = (len(m.group(1)), plain(m.group(2)), m.end())
    out.append((last[0], last[1], bare[last[2] :]))
    return out


def _paragraph(body: str) -> str:
    """The first paragraph of prose in `body`: no list, table, quote, badge or image."""
    for block in re.split(r"\n\s*\n", body):
        lines = [line.strip() for line in block.strip().splitlines()]
        if not lines or lines[0].startswith(("|", ">", "-", "* ", "[!", "![", "<", "---", "===")):
            continue
        if re.match(r"^\d+[.)] ", lines[0]):
            continue
        text = plain(" ".join(lines))
        if len(text) >= 20:
            return text
    return ""


def _items(body: str) -> list[str]:
    """The top-level list items of `body`, each with the lines that carry it on."""
    out: list[str] = []
    open_item = False
    for line in body.splitlines():
        m = _ITEM.match(line)
        if m:
            out.append(m.group(1).strip())
            open_item = True
        elif open_item and line.startswith((" ", "\t")) and line.strip():
            if not _ITEM.match(line.strip()):
                out[-1] += " " + line.strip()
        else:
            open_item = False
    return out


def _lead(item: str) -> str:
    """What a list item is called: its bold lead, else its link's words, else its words to the first
    stop, colon or dash."""
    m = _BOLD_LEAD.match(item) or _LINK_LEAD.match(item)
    name = m.group(1) if m else re.split(r"(?<=\w)[.:](?=\s|$)| [-\u2013\u2014] ", item, maxsplit=1)[0]
    return plain(name).rstrip(" .:")


# --- what it is for ----------------------------------------------------------------------------------


def _description(doc: Doc) -> str:
    name = doc.path.rsplit("/", 1)[-1].lower()
    try:
        if name == "package.json" or name == "composer.json":
            return str(json.loads(doc.text).get("description") or "")
        if name == "pyproject.toml":
            return str(tomllib.loads(doc.text).get("project", {}).get("description") or "")
        if name == "cargo.toml":
            return str(tomllib.loads(doc.text).get("package", {}).get("description") or "")
    except (ValueError, AttributeError):
        return ""
    return ""


def purposes(repo: Repo) -> list[Sourced]:
    found: list[Sourced] = []

    def add(text: str, source: str) -> None:
        text = _sentences(plain(text), PURPOSE_CHARS)
        if len(text) >= 20 and all(text.casefold() != p["text"].casefold() for p in found):
            found.append({"text": text, "source": source})

    for doc in repo.of("readme")[:1]:
        sections = _sections(doc.text)
        for level, _title, body in sections[:3]:
            if level <= 1 and (para := _paragraph(body)):
                add(para, doc.path)
                break
        else:
            add(next((p for _, _, b in sections if (p := _paragraph(b))), ""), doc.path)
    for doc in repo.of("agents"):
        for _level, title, body in _sections(doc.text):
            if _ABOUT_HEADING.match(title) and (para := _paragraph(body)):
                add(para, doc.path)
                break
    for doc in repo.of("manifest"):
        add(_description(doc), doc.path)
    return found[:PURPOSES_MAX]


# --- the features it names ---------------------------------------------------------------------------


def _key(name: str) -> str:
    """Two names are one feature when their first two words are (a plural "s" aside)."""
    words = re.findall(r"[^\W_]+", name.casefold())[:2]
    return " ".join(w.rstrip("s") or w for w in words)


def features(repo: Repo) -> list[Sourced]:
    found: list[Sourced] = []
    seen: set[str] = set()

    def add(name: str, source: str) -> None:
        name = cut(name, NAME_CHARS)
        key = _key(name)
        if len(name) >= 3 and key and key not in seen:
            seen.add(key)
            found.append({"text": name, "source": source})

    for doc in repo.of("readme")[:1]:
        sections = _sections(doc.text)
        # the bold-led points a README opens with, before its second-level headings
        for level, _title, body in sections:
            if level >= 2:
                break
            for item in _items(body):
                if m := _BOLD_LEAD.match(item):
                    add(plain(m.group(1)).rstrip(" .:"), doc.path)
        opened = len(found) >= 3  # those points are its features; a section below says them again
        for i, (level, title, body) in enumerate(sections):
            if opened or not level or not _FEATURE_HEADING.match(title):
                continue
            under: list[tuple[int, str, str]] = []
            for section in sections[i + 1 :]:
                if section[0] <= level:
                    break
                under.append(section)
            if under:
                for _lvl, name, _body in under:
                    add(name, doc.path)
            else:
                for item in _items(body):
                    add(_lead(item), doc.path)
    for doc in repo.of("docs"):
        if "features/" not in doc.path.lower():
            continue
        for _level, title, body in _sections(doc.text):
            if _OPEN_HEADING.match(title):
                continue
            for item in _items(body):
                if m := _LINK_LEAD.match(item):
                    add(plain(m.group(1)), doc.path)
    return found[:FEATURES_MAX]


def open_items(repo: Repo, most: int = OPEN_MAX) -> list[Sourced]:
    """What the folder's own documents list as open: its docs, its README and the planning documents they
    point at (a backlog, roadmap or to-do is open as a whole)."""
    found: list[Sourced] = []
    for doc in [*repo.of("plan"), *repo.of("docs"), *repo.of("readme")]:
        stem = doc.path.rsplit("/", 1)[-1].lower().rsplit(".", 1)[0]
        whole = stem in ("roadmap", "todo", "to-do", "backlog", "next")
        text = _BOLD_LINE.sub(lambda m: f"#### {m.group(1)}", doc.text) if doc.kind == "plan" else doc.text
        under = 0  # the level of the open heading we are under, 0 for none
        for level, title, body in _sections(text):
            if under and level <= under:
                under = 0
            if _OPEN_HEADING.match(title):
                under = level or 1
            if not under and not whole:
                continue
            for item in _items(body):
                if re.match(r"^\[[xX]\]", item):  # a ticked box is done
                    continue
                name = cut(_lead(re.sub(r"^\[ \]\s*", "", item)), OPEN_CHARS)
                if len(name) >= 3 and all(name.casefold() != f["text"].casefold() for f in found):
                    found.append({"text": name, "source": doc.path})
    return found[:most]


# --- the commands that check it ----------------------------------------------------------------------

_CHECKS = re.compile(
    r"(?<![\w-])(test|tests|pytest|unittest|vitest|jest|lint|eslint|ruff|mypy|tsc|typecheck|type-check|clippy|check)"
    r"(?![\w-])|check\.\w+\b|-check\b",
    re.I,
)
_NOT_A_CHECK = re.compile(r"\b(install|sync|add|upgrade|publish|deploy|push|run dev|serve)\b|[<>|$`]", re.I)


#: What goes on until somebody ends it: as a check it would hold a run until its time is over.
_ENDLESS = re.compile(r"\bwatch\b(?!=false)|--ui\b", re.I)


def _is_check(command: str) -> bool:
    return bool(_CHECKS.search(command)) and not _NOT_A_CHECK.search(command) and len(command) <= 500


def _from_ai_manifest(doc: Doc) -> list[str]:
    """`capabilities:` of an ai-manifest: the `command:` of each entry that checks (not one that builds,
    installs or deploys)."""
    out: list[str] = []
    inside, entry = False, ""
    for line in doc.text.splitlines():
        if re.match(r"^\S", line):
            inside = line.rstrip() == "capabilities:"
        elif inside and (name := re.match(r"^\s{1,4}([\w-]+):\s*$", line)):
            entry = name.group(1)
        elif inside and (m := re.match(r"^\s+command:\s*(.+?)\s*$", line)):
            command = m.group(1).strip("\"'")
            if (_CHECKS.search(entry) or _CHECKS.search(command)) and not _NOT_A_CHECK.search(command):
                out.append(command)
    return out


def _from_blocks(doc: Doc) -> list[str]:
    """The check lines of a document's shell blocks, comments dropped."""
    out: list[str] = []
    for m in re.finditer(
        r"^```(?:bash|sh|shell|console|powershell)?[ \t]*\n(.*?)^```", doc.text, re.S | re.M
    ):
        for line in m.group(1).splitlines():
            line = re.sub(r"\s+#.*$", "", line.strip().removeprefix("$ ")).strip()
            if line and not line.startswith("#") and _is_check(line):
                out.append(line)
    return out


def _from_manifests(repo: Repo) -> list[Command]:
    out: list[Command] = []
    root = repo.root
    for doc in repo.of("manifest"):
        folder, _, name = doc.path.rpartition("/")
        low = name.lower()
        commands: list[str] = []
        if low == "package.json":
            try:
                scripts = json.loads(doc.text).get("scripts") or {}
            except (ValueError, AttributeError):
                scripts = {}
            runner = (
                "pnpm"
                if (root / "pnpm-lock.yaml").exists()
                else "yarn"
                if (root / "yarn.lock").exists()
                else "npm"
            )
            where = {"pnpm": f" -C {folder}", "yarn": f" --cwd {folder}", "npm": f" --prefix {folder}"}[
                runner
            ]
            for script in ("typecheck", "lint", "test", "check"):
                if script in scripts and "no test specified" not in str(scripts[script]):
                    commands.append(f"{runner}{where if folder else ''} run {script}")
        elif low == "pyproject.toml":
            try:
                tool = tomllib.loads(doc.text).get("tool", {})
            except ValueError:
                tool = {}
            run = "uv run " if (root / "uv.lock").exists() else ""
            if "ruff" in tool:
                commands.append(f"{run}ruff check")
            if "mypy" in tool:
                commands.append(f"{run}mypy")
            if "pytest" in tool or (root / "tests").is_dir():
                commands.append(f"{run}pytest -q")
        elif low == "cargo.toml":
            commands.append("cargo test" + (f" --manifest-path {doc.path}" if folder else ""))
        elif low == "go.mod":
            commands.append("go test ./...")
        elif low == "makefile":
            commands += [f"make {t}" for t in ("lint", "test") if re.search(rf"^{t}:", doc.text, re.M)]
        out += [{"command": c, "source": doc.path} for c in commands]
    return out


def reads_as_run(command: str) -> bool:
    """Whether a command shows on a screen as it runs: a character that hides, or turns what follows it
    round, would have the person sign something else."""
    return all(c.isprintable() or c == "\t" for c in command)


def commands(repo: Repo) -> list[Command]:
    """The check commands, from the first place that declares any: the folder's ai-manifest, then the
    shell blocks of its agent instructions and README, then its manifests."""
    declared: list[Command] = []
    if manifest := repo.doc(".ai/manifest.yaml"):
        declared = [{"command": c, "source": manifest.path} for c in _from_ai_manifest(manifest)]
    for doc in [*repo.of("agents"), *repo.of("readme")]:
        if declared:
            break
        declared = [{"command": c, "source": doc.path} for c in _from_blocks(doc)]
    out: list[Command] = []
    for c in declared or _from_manifests(repo):
        if (
            len(c["command"]) <= 500
            and not _ENDLESS.search(c["command"])
            and reads_as_run(c["command"])
            and all(c["command"] != o["command"] for o in out)
        ):
            out.append(c)
    return out[:COMMANDS_MAX]


_PYTHON = "python" if sys.platform == "win32" else "python3"
#: What starts a project's own tests (ADR 0105): what an agent may run by itself while the person has agreed
#: to them and to no command by name. Fixed, and short: each says how far one yes travels.
TEST_COMMANDS = (
    "npm test",
    "npm run test",
    "node --test",
    f"{_PYTHON} -m pytest",
    f"{_PYTHON} -m unittest",
    "cargo test",
    "go test",
    "make test",
)


def runs_tests(command: str) -> bool:
    """Whether a command is one of the fixed few that run a project's own tests."""
    return any(command == one or command.startswith(f"{one} ") for one in TEST_COMMANDS)


#: The files `node --test` finds by itself (in a folder named test it runs every script), and those Python's
#: own runner does.
_NODE_TEST = re.compile(r"(test|test-.+|.+[._-]test)\.[cm]?js", re.I)
_PYTHON_TEST = re.compile(r"test.*\.py", re.I)
_NAMES_MAX = 400  # files looked at in one folder


def _names(folder: Path) -> list[str]:
    """The files in a folder; none of one that is not there or is a link to somewhere else."""
    try:
        if os.path.normcase(folder.resolve(strict=True)) != os.path.normcase(folder):
            return []
        with os.scandir(folder) as found:
            return [e.name for e in islice(found, _NAMES_MAX) if e.is_file()]
    except OSError:
        return []


def own_tests(root: Path) -> list[str]:
    """The commands that run a folder's tests, by rule from the files at its top. Each starts as one of a
    fixed few does (TEST_COMMANDS): never a line a document says nor a name of the folder's own, since
    nobody reads it before it runs."""
    root = root.resolve()

    def text(name: str) -> str:
        return text_of(root, name) or ""

    out: list[str] = []
    try:
        script = (json.loads(text("package.json") or "{}").get("scripts") or {}).get("test")
    except (ValueError, AttributeError):
        script = None
    if script and "no test specified" not in str(script):
        out.append("npm test")
    elif any(_NODE_TEST.fullmatch(name) for at in ("", "tests") for name in _names(root / at)) or any(
        name.lower().endswith((".js", ".mjs", ".cjs")) for name in _names(root / "test")
    ):
        out.append("node --test")
    holding = [at for at in ("", "tests", "test") if any(map(_PYTHON_TEST.fullmatch, _names(root / at)))]
    if holding and any("pytest" in text(name) for name in ("pyproject.toml", "requirements.txt")):
        out.append(f"{_PYTHON} -m pytest -q")
    else:
        out += [f"{_PYTHON} -m unittest" + (f" discover -s {at}" if at else "") for at in holding]
    if text("Cargo.toml"):
        out.append("cargo test")
    if text("go.mod"):
        out.append("go test ./...")
    if re.search(r"^test:", text("Makefile"), re.M):
        out.append("make test")
    return out


#: A file or folder of tests in any language, by its name: `test_app`, `app.spec`, `__tests__`, `AppTest`.
_ANY_TEST = re.compile(r"(?i:(?:^|[._-])(?:tests?|specs?)(?:[._-]|$))|[a-z0-9](?:Tests?|Spec)$")
_CODE = re.compile(r"\.(?:[cm]?[jt]sx?|py|rs|go|rb|java|kt|cs|php|swift|c|cc|cpp|dart|exs?)$", re.I)


def is_test(path: str) -> bool:
    """Whether a file of a repository holds tests, by its name or by that of a folder it is in."""
    *folders, name = path.split("/")
    code = _CODE.search(name)
    return code is not None and any(_ANY_TEST.search(part) for part in (*folders, name[: code.start()]))


#: A lockfile's folder is offered only when its name can go into a command as it is written.
_PLAIN_FOLDER = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")
#: A lockfile in one of these is some fixture's or example's, not the project's.
_NOT_OURS = ("test", "tests", "fixtures", "example", "examples", "vendor", "third_party", "docs")
#: The install that takes a lockfile as it is: at the folder's top, and in a folder of it.
_INSTALLS = {
    "pnpm-lock.yaml": ("pnpm install --frozen-lockfile", "pnpm -C {at} install --frozen-lockfile"),
    "package-lock.json": ("npm ci", "npm ci --prefix {at}"),
    "uv.lock": ("uv sync", "uv sync --directory {at}"),
}


def setup(repo: Repo) -> list[Command]:
    """What a fresh copy needs before anything in it works, by rule from the lockfiles git tracks: at the
    top, one folder down, or under apps/ or packages/. Never a model's words."""
    found: dict[tuple[str, str], Command] = {}  # by folder and ecosystem; pnpm sorts after npm, and wins
    for path in sorted(repo.locks, key=lambda p: (p.count("/"), p.rpartition("/")[0], p.rpartition("/")[2])):
        folder, _, name = path.rpartition("/")
        steps = folder.split("/") if folder else []
        if not all(_PLAIN_FOLDER.fullmatch(x) and x.lower() not in _NOT_OURS for x in steps):
            continue
        if len(steps) > 2 or (len(steps) == 2 and steps[0] not in ("apps", "packages")):
            continue
        top, below = _INSTALLS[name]
        command = below.format(at=folder) if folder else top
        found[folder, "python" if name == "uv.lock" else "node"] = {"command": command, "source": path}
    return list(found.values())[:COMMANDS_MAX]


def installed_agents() -> list[str]:
    """The coding agents installed on this computer, in the order they are preferred."""
    return [agent for agent, exe in (("claude_code", "claude"), ("codex", "codex")) if shutil.which(exe)]


def derive(repo: Repo) -> Facts:
    return {
        "name": repo.name,
        "purposes": purposes(repo),
        "features": features(repo),
        "commands": commands(repo),
        "setup": setup(repo),
        "open": open_items(repo),
        "commits": len(repo.commits),
        "read": [d.path for d in repo.docs],
        "skipped": list(repo.skipped),
        "agents": installed_agents(),
        "instructions": [d.path for d in repo.of("agents")],
    }
