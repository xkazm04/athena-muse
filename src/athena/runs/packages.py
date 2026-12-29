"""Whether a project's setup only installs the packages it names, and whether a change touches their names.

A setup is run again on every commit an agent made, since it may build something out of the sources. Where it
only installs, the second time gives the same as the first unless a manifest changed, and for a project with
many packages it is most of the wait. Anything this does not know is taken to depend on the sources."""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Sequence
from pathlib import Path, PurePosixPath

_FLAGS = r"(?:\s+--?[A-Za-z][\w-]*(?:=[\w./:-]+)?)*"
#: Each whole command. The folder it works in, when it names one, is the group `at`.
_INSTALLS = (
    re.compile(rf"npm(?:\s+--prefix[ =](?P<at>[\w./-]+))?\s+(?:ci|install){_FLAGS}"),
    re.compile(rf"pnpm(?:\s+(?:-C|--dir)[ =](?P<at>[\w./-]+))?\s+(?:install|i){_FLAGS}"),
    re.compile(rf"yarn(?:\s+--cwd[ =](?P<at>[\w./-]+))?(?:\s+install)?{_FLAGS}"),
    re.compile(rf"uv(?:\s+--(?:directory|project)[ =](?P<at>[\w./-]+))?\s+sync{_FLAGS}"),
)
_MOVE = (_INSTALLS[0], _INSTALLS[2])
#: Scripts of a project's own that its package manager runs by itself after an install.
_OWN_STEPS = ("preinstall", "install", "postinstall", "prepublish", "preprepare", "prepare", "postprepare")
_NAMES = frozenset(
    {
        ".npmrc",
        ".pnpmfile.cjs",
        ".python-version",
        ".yarnrc",
        ".yarnrc.yml",
        "npm-shrinkwrap.json",
        "package-lock.json",
        "package.json",
        "pnpm-lock.yaml",
        "pnpm-workspace.yaml",
        "pyproject.toml",
        "setup.cfg",
        "setup.py",
        "uv.lock",
        "uv.toml",
        "yarn.lock",
    }
)


def named_in(paths: Iterable[str]) -> bool:
    """Whether one of `paths` can change which packages are installed, or how."""
    for path in paths:
        at = PurePosixPath(path.casefold())
        if at.name in _NAMES or at.name.startswith("requirements") or "patches" in at.parts[:-1]:
            return True
    return False


def only_installs(setup: Sequence[str], root: Path) -> bool:
    """Whether each command of `setup`, run in `root`, installs packages and does nothing with the sources."""
    for command in setup:
        found = next((m for one in _INSTALLS if (m := one.fullmatch(command.strip()))), None)
        if found is None or _builds(root / (found["at"] or "."), python=command.lstrip().startswith("uv")):
            return False
    return True


def can_move(setup: Sequence[str], root: Path) -> bool:
    """Whether what `setup` installs in `root` works in another folder too: npm's and yarn's does. Others
    write the folder into it, or link to a store that already makes them quick."""
    for command in setup:
        found = next((m for one in _MOVE if (m := one.fullmatch(command.strip()))), None)
        if found is None:
            return False
        try:
            told = (root / (found["at"] or ".") / "package.json").read_text(encoding="utf-8")
        except (OSError, ValueError):
            return False
        if re.search(r"""["'](?:file|link|portal):""", told):  # a link to a folder of the project itself
            return False
    return bool(setup) and only_installs(setup, root)


def _builds(folder: Path, *, python: bool) -> bool:
    """Whether an install in `folder` also runs something of the project's own."""
    try:
        if python:
            told = (folder / "pyproject.toml").read_text(encoding="utf-8")
            return (folder / "setup.py").exists() or bool(
                re.search(r"build[.\-]hooks?|ext-modules|maturin", told)
            )
        if (folder / "pnpm-workspace.yaml").exists():  # each package of it may have steps of its own
            return True
        named = json.loads((folder / "package.json").read_text(encoding="utf-8"))
        return bool(named.get("workspaces")) or any(step in named.get("scripts", {}) for step in _OWN_STEPS)
    except (OSError, ValueError, AttributeError, TypeError):
        return True
