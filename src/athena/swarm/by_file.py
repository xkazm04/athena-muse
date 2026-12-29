"""How a project's own check commands run single test files, by rule from the commands the person agreed. A
command that is not one of the few known by name gives none: nothing is guessed, and nothing another computer
says goes in."""

from __future__ import annotations

import json
import re
from pathlib import Path, PurePosixPath

from athena.contracts import Roadmap
from athena.openwork.facts import own_tests
from athena.openwork.reader import text_of

FILES = "{files}"
_PY = frozenset({".py"})
_JS = frozenset({".js", ".cjs", ".mjs", ".ts", ".cts", ".mts", ".jsx", ".tsx"})
#: What a shell would read as more than words: a command that has one is not taken apart.
_SHELL = re.compile(r"[|&;<>()$`\\\"'*?%^!\n]")
#: What may stand before the program that runs the tests.
_BEFORE = (("uv", "run"), ("poetry", "run"), ("npx",), ("pnpm", "exec"), ("yarn",))
_PYTHONS = re.compile(r"python(?:3(?:\.\d+)?)?|py")
_SCRIPTS = (("npm", "test"), ("npm", "run", "test"), ("pnpm", "test"), ("pnpm", "run", "test"))


def _one(words: list[str], root: Path | None) -> tuple[str, frozenset[str]] | None:
    """A command's way to run named files, and the endings of those it can run."""
    before: list[str] = []
    for head in _BEFORE:
        if tuple(words[: len(head)]) == head:
            before, words = words[: len(head)], words[len(head) :]
            break
    if not words:
        return None
    if words[0] == "pytest":
        return " ".join([*before, "pytest", "-q", FILES]), _PY
    if _PYTHONS.fullmatch(words[0]) and words[1:2] == ["-m"] and words[2:3] in (["pytest"], ["unittest"]):
        quiet = ["-q"] if words[2] == "pytest" else []
        return " ".join([*before, *words[:3], *quiet, FILES]), _PY
    if words[:2] == ["node", "--test"]:
        return " ".join([*before, "node", "--test", FILES]), _JS - {".jsx", ".tsx"}
    if words[:2] == ["vitest", "run"] or words[0] == "jest":
        n = 2 if words[0] == "vitest" else 1
        # which files it looks at stands in its set-up, so another one than the folder's is kept
        at = next((i for i in range(n, len(words) - 1) if words[i] == "--config"), None)
        return " ".join([*before, *words[:n], *(words[at : at + 2] if at else []), FILES]), _JS
    if not before and root is not None:
        for script in _SCRIPTS:
            if tuple(words) == script:
                return _script(root, script)
    return None


def _script(root: Path, script: tuple[str, ...]) -> tuple[str, frozenset[str]] | None:
    """`npm test`, when the folder's test script is itself a command known by name."""
    says = _says(root, "test")
    if _SHELL.search(says):
        return None
    found = _one(says.split(), None)
    if found is None:
        return None
    passed_on = ["--"] if script[0] == "npm" else []
    return " ".join([*script, *passed_on, FILES]), found[1]


def _says(root: Path, script: str) -> str:
    try:
        scripts = json.loads(text_of(root, "package.json") or "{}").get("scripts") or {}
        return str(scripts.get(script) or "")
    except (ValueError, AttributeError):
        return ""


def _within(root: Path, words: list[str]) -> list[list[str]]:
    """The commands that a script with a name of its own (`npm run check:parts`) is made of, each as it can be
    run from outside: a package's program through `npx`."""
    if len(words) != 3 or words[:2] != ["npm", "run"] or words[2] == "test":
        return []
    parts = [part.split() for part in _says(root, words[2]).split("&&")]
    return [["npx", *part] if part[0] in ("vitest", "jest") else part for part in parts if part]


def ways(road: Roadmap, folder: Path) -> list[tuple[str, frozenset[str]]]:
    """Each check of the roadmap that can run named test files, as that, with the endings it runs."""
    checks = list(road["checks"])
    if road.get("own_tests"):
        checks += own_tests(folder)
    out: dict[str, frozenset[str]] = {}
    for command in checks:
        parts = [part.split() for part in command.split("&&")]
        parts += [one for part in parts for one in _within(folder, part)]
        if any(not part or part[0] in ("cd", "pushd", "popd") for part in parts):
            continue  # it runs somewhere else than the files are named from
        for part in parts:
            found = None if _SHELL.search(" ".join(part)) else _one(part, folder)
            if found is not None:
                out.setdefault(*found)
    return list(out.items())


def test_with(road: Roadmap, folder: Path, tests: list[str]) -> tuple[str, ...]:
    """How `tests` are run by this project's own checks: the first command that can run every one of them;
    without a file named, every command there is. Empty when there is none."""
    known = ways(road, folder)
    if not tests:
        return tuple(command for command, _ in known)
    endings = {PurePosixPath(path).suffix.lower() for path in tests}
    return next(((command,) for command, runs in known if endings <= runs), ())
