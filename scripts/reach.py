"""Which test files a change can reach, from what each of them really used at the last full run.

`scripts/gates.mjs` loads this as a pytest plugin in every full run (`-p reach`) and asks it afterwards:

    python scripts/reach.py note                  before a full run: the code and the files as they stand
    python scripts/reach.py keep <part.json>... --failed <test file or gate>...
                                                  after it: joins the shards' records into runs/gates/reach.json
    python scripts/reach.py select                the test files to run now, and why, as JSON

Following imports does not work here: every test that asks for a client imports the whole daemon, so an average
change would pick 95% of the test seconds. So the run itself is read: each function of `src/athena` a test file
started (`sys.monitoring`), and each file of the repository it opened, listed or gave to a program.

A change is what differs from the record, not from git: a function by its own syntax tree, so comments and
layout are no change. A test file is picked when it ran a changed function; when it ran one that names a changed
constant, type or import; when a file it read changed; when it or a helper of it changed; or when it failed the
last time. What cannot be traced (a module's bare statements, the shared `conftest`, the lock file) picks all.
"""

from __future__ import annotations

import ast
import hashlib
import json
import os
import re
import subprocess
import sys
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
KEPT = ROOT / "runs" / "gates" / "reach.json"
NOTED = KEPT.with_name("standing.json")
SRC = "src/athena/"
#: A change in one of these can reach any test.
ALL = ("tests/conftest.py", "tests/hermetic.py", "pyproject.toml", "uv.lock")
#: What a test that goes through all of a module calls, so that it need not name what changed there.
LOOKS = {"vars", "dir", "getattr", "getmembers", "get_type_hints", "__annotations__", "__dict__"}
TOOL = 3  # a number of sys.monitoring no debugger, profiler or coverage tool has taken


# ---- what a test file uses, while it runs -------------------------------------------------------------


class Watch:
    """The functions and files used since `turn_to` named the test file at work."""

    def __init__(self) -> None:
        self.now = ""
        self.ran: dict[str, set[str]] = {}
        self.read: dict[str, set[str]] = {}
        self.blind: set[str] = set()  # test files that started a Python of their own, which is not seen
        self.at_import: set[str] = set()
        self._names: dict[str, str | None] = {}

    def turn_to(self, path: Path) -> None:
        name = self.inside(str(path)) or ""
        if name != self.now:
            self.now = name
            if name:
                self.ran.setdefault(name, set())  # one that uses no function of ours is still recorded
            sys.monitoring.restart_events()

    def inside(self, file: str) -> str | None:
        """`file` as a path from the repository's root, or None outside it."""
        if file not in self._names:
            try:
                self._names[file] = Path(os.path.abspath(file)).relative_to(ROOT).as_posix()
            except (ValueError, OSError):
                self._names[file] = None
        return self._names[file]

    def started(self, code: Any, _offset: int) -> Any:
        name = self.inside(code.co_filename)
        if name is None or not name.startswith(SRC) or code.co_name == "<module>":
            return sys.monitoring.DISABLE
        function = f"{name}::{code.co_qualname}"
        self.ran.setdefault(self.now, set()).add(function)
        frame = sys._getframe(1)
        while frame := frame.f_back:  # type: ignore[assignment]
            if frame.f_code.co_name == "<module>" and SRC in frame.f_code.co_filename.replace("\\", "/"):
                # a module makes something as it is read, once in a process whichever test came first
                self.at_import.add(function)
                return None
        return sys.monitoring.DISABLE

    def audit(self, event: str, args: tuple[Any, ...]) -> None:
        if event in ("open", "os.listdir", "os.scandir"):
            if args and isinstance(args[0], str | os.PathLike):
                self.uses(os.fspath(args[0]), folder=event != "open")
        elif event == "subprocess.Popen":
            # Windows is given one line, in which a word with a space in it stands in quotes
            line = args[1] if isinstance(args[1], str) else subprocess.list2cmdline(map(str, args[1]))
            words = [str(args[0]), *(word.strip('"') for word in line.split())]
            if self._ours(words, line):
                self.blind.add(self.now)
            for word in words:
                if len(word) < 400 and word.endswith((".mjs", ".js", ".cjs", ".py")):
                    self.uses(word if os.path.isabs(word) else str(ROOT / word))

    def _ours(self, words: list[str], line: str) -> bool:
        """Whether a started program is a Python that reads our code, which this one cannot see into."""
        if not any("python" in Path(w).name.lower() for w in words[:2]):
            return False
        for flag, word in zip(words, words[1:], strict=False):
            if flag == "-m" and word.startswith("athena") or flag == "-c" and re.search(r"(import|from) athena", line):
                return True
            if word.endswith(".py") and os.path.isfile(word):
                return bool(re.search(r"^\s*(from|import) athena", Path(word).read_text(encoding="utf-8"), re.M))
        return False

    def uses(self, file: Any, folder: bool = False) -> None:
        name = self.inside(file) if isinstance(file, str) else None
        if name and not name.endswith((".pyc", ".log")) and not name.startswith((".git/", ".venv/", "runs/", "node_modules/")):
            self.read.setdefault(self.now, set()).add(f"{name}/" if folder else name)


WATCH = Watch()


def pytest_configure(config: Any) -> None:
    if not os.environ.get("ATHENA_REACH"):
        return
    events = sys.monitoring.events
    sys.monitoring.use_tool_id(TOOL, "athena-reach")
    sys.monitoring.register_callback(TOOL, events.PY_START, WATCH.started)
    sys.monitoring.set_events(TOOL, events.PY_START)
    sys.addaudithook(WATCH.audit)


def pytest_collectstart(collector: Any) -> None:
    if os.environ.get("ATHENA_REACH") and getattr(collector, "path", None) is not None and collector.path.is_file():
        WATCH.turn_to(collector.path)


def pytest_runtest_logstart(location: tuple[str, int | None, str]) -> None:
    if os.environ.get("ATHENA_REACH"):
        WATCH.turn_to(ROOT / location[0])


def pytest_sessionfinish() -> None:
    if out := os.environ.get("ATHENA_REACH"):
        sys.monitoring.set_events(TOOL, 0)
        shown = {"ran": WATCH.ran, "read": WATCH.read, "blind": WATCH.blind, "at_import": WATCH.at_import}
        Path(out).write_text(json.dumps(shown, default=sorted), encoding="utf-8")


# ---- what the code is made of -------------------------------------------------------------------------


def _hash(text: str | bytes) -> str:
    return hashlib.sha1(text.encode() if isinstance(text, str) else text).hexdigest()[:12]


def _words(node: ast.AST) -> set[str]:
    """Every name `node` mentions where it runs. A function's annotations never do (`from __future__ import
    annotations`); a class keeps its own, which is what a type is made of."""
    found = set()
    todo = [node]
    while todo:
        n = todo.pop()
        if isinstance(n, ast.Name):
            found.add(n.id)
        elif isinstance(n, ast.Attribute):
            found.add(n.attr)
        for field, value in ast.iter_fields(n):
            if field in ("annotation", "returns"):
                continue
            todo.extend(v for v in (value if isinstance(value, list) else [value]) if isinstance(v, ast.AST))
    return found


def _bare(node: ast.AST) -> str:
    """The syntax tree without the bodies of the functions inside it, which stand for themselves, or a docstring."""

    class Strip(ast.NodeTransformer):
        def _function(self, n: Any) -> Any:
            if n is node:
                return self.generic_visit(n)
            return ast.Constant(f"def {n.name}")

        visit_FunctionDef = visit_AsyncFunctionDef = _function

    copy = Strip().visit(node)
    body = getattr(copy, "body", None)
    if isinstance(body, list) and body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant):
        copy.body = body[1:]
    return ast.dump(copy)


def anatomy(file: str, text: str) -> dict[str, dict[str, Any]]:
    """The parts of one module by id: `f::Class.method` for a function, `f:NAME` for what a statement binds, `f!`
    for statements that bind nothing. Each has its `hash` and the `words` it mentions."""
    parts: dict[str, dict[str, Any]] = {}

    def add(key: str, node: ast.AST, words: set[str]) -> None:
        old = parts.get(key)
        digest = _bare(node)
        parts[key] = {
            "hash": _hash((old["hash"] if old else "") + digest),
            "words": sorted(words | set(old["words"] if old else ())),
        }

    def functions(node: ast.AST, path: str) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef):
                functions(child, f"{path}{child.name}.<locals>.")
                add(f"{file}::{path}{child.name}", child, _words(child))
            elif isinstance(child, ast.ClassDef):
                functions(child, f"{path}{child.name}.")
            else:
                functions(child, path)

    def binds(body: Iterable[ast.stmt], owner: str) -> None:
        for s in body:
            if isinstance(s, ast.FunctionDef | ast.AsyncFunctionDef):
                continue
            if isinstance(s, ast.ClassDef):
                binds(s.body, s.name)
                heads = ast.ClassDef(s.name, s.bases, s.keywords, [], s.decorator_list, [])
                add(f"{file}:{s.name}", heads, _words(heads))
            elif isinstance(s, ast.Import | ast.ImportFrom):
                for a in s.names:
                    one = ast.Constant(f"{getattr(s, 'module', '')}.{a.name}")
                    # known in its own file only, unless it is a package that gives it out
                    add(f"{file}:{'' if file.endswith('__init__.py') else '<import>'}{a.asname or a.name}", one, set())
            elif isinstance(s, ast.AnnAssign) and s.value is None and owner:
                add(f"{file}:{owner}", s, _words(s.annotation))  # a field of a type: the type's own
            elif isinstance(s, ast.Assign | ast.AnnAssign | ast.AugAssign | ast.TypeAlias):
                targets = s.targets if isinstance(s, ast.Assign) else [s.name if isinstance(s, ast.TypeAlias) else s.target]
                for name in sorted({n.id for t in targets for n in ast.walk(t) if isinstance(n, ast.Name)}) or ["!"]:
                    add(f"{file}:{name}", s, _words(s) | ({owner} if owner else set()))
            elif isinstance(s, ast.If) and "TYPE_CHECKING" in ast.unparse(s.test):
                continue
            elif not (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant)):
                add(f"{file}!", s, _words(s))

    tree = ast.parse(text)
    binds(tree.body, "")
    functions(tree, "")
    return parts


def _files() -> list[str]:
    done = subprocess.run(
        ["git", "ls-files", "-z", "-co", "--exclude-standard"], cwd=ROOT, capture_output=True, check=True
    )
    return sorted({f for f in done.stdout.decode("utf-8").split("\0") if f and (ROOT / f).is_file()})


def standing() -> dict[str, Any]:
    """The code and the files as they are now."""
    parts: dict[str, dict[str, Any]] = {}
    files: dict[str, str] = {}
    for f in _files():
        raw = (ROOT / f).read_bytes()
        if f.startswith(SRC) and f.endswith(".py"):
            parts.update(anatomy(f, raw.decode("utf-8")))
        files[f] = _hash(raw.replace(b"\r\n", b"\n"))
    return {"parts": parts, "files": files}


# ---- what a change reaches ----------------------------------------------------------------------------


def _name(key: str) -> str:
    return key.rpartition("::")[2].rpartition(".")[2] if "::" in key else key.rpartition(":")[2]


def reached(was: dict[str, Any], now: dict[str, Any]) -> tuple[dict[str, str], str]:
    """The test files a change can reach, each with why, and why all are when they are (else "")."""
    tests = sorted(f for f in now["files"] if f.startswith("tests/test_") and f.endswith(".py"))
    changed = {f for f in now["files"] | was["files"] if now["files"].get(f) != was["files"].get(f)}
    old, new = was["parts"], now["parts"]
    parts = {k for k in old if k not in new or new[k]["hash"] != old[k]["hash"]}
    parts |= {k for k in new if k not in old and k.endswith("!")}
    if every := sorted(changed & set(ALL)):
        return dict.fromkeys(tests, every[0]), every[0]
    if bare := sorted(k for k in parts if k.endswith("!")):
        return dict.fromkeys(tests, bare[0][:-1]), f"a bare statement of {bare[0][:-1]}"

    # a changed name reaches whatever names it: a function answers for itself, a constant passes it on
    functions = {k for k in parts if "::" in k}
    at_import = set(was["at_import"])
    imports = {k for k in parts if ":<import>" in k}
    names = {_name(k) for k in parts - functions - imports} | {_name(k) for k in functions & at_import}
    why = {k: k for k in functions}
    # a method added to a class may stand before one of the same name that was called until now
    for k in new.keys() - old.keys():
        if "::" in k and "." in k.rpartition("::")[2]:
            why.update({o: k for o in old if "::" in o and _name(o) == _name(k)})
            if _name(k).startswith("__"):
                names.add(k.rpartition("::")[2].split(".")[0])
    for k in imports:
        file, _, name = k.partition(":<import>")
        for key, part in new.items():
            if key.partition(":")[0] == file and name in part["words"] and key not in why:
                why[key] = k.replace("<import>", "")
                if "::" not in key or key in at_import:
                    names.add(_name(key))
    todo = set(names)
    while todo:
        more: set[str] = set()
        for key, part in new.items():
            if key in why or not (hit := todo & set(part["words"])):
                continue
            why[key] = min(hit)
            if "::" not in key or key in at_import:
                more.add(_name(key))
        todo = more - names
        names |= more

    picked: dict[str, str] = {}
    helpers = _helpers(now["files"])
    for t in tests:
        ran, read = was["ran"].get(t), set(was["read"].get(t, ()))
        if ran is None:
            picked[t] = "never recorded"
        elif t in changed:
            picked[t] = "it changed"
        elif t in was["failed"]:
            picked[t] = "it failed the last time"
        elif hit := helpers.get(t, set()) & changed:
            picked[t] = min(hit)
        elif hit := set(ran) & why.keys():
            picked[t] = why[min(hit)]
        elif hit := names & (seen := _mentions([t, *helpers.get(t, ())])):
            picked[t] = min(hit)
        elif seen & LOOKS and (hit := {_module(k) for k in parts - functions - imports} & seen):
            picked[t] = f"it looks through {min(hit)}"
        elif t in was["blind"] and any(f.startswith(SRC) for f in changed):
            picked[t] = "it starts a Python of its own"
        elif hit := {f for f in changed if _read(f, read, was["files"], now["files"])}:
            picked[t] = min(hit)
    return picked, ""


def _module(key: str) -> str:
    """The module a part is in, by its dotted name; a part of `contracts/` is given out by the package."""
    path = Path(key.partition(":")[0].removeprefix("src/")).with_suffix("")
    return ".".join(path.parent.parts if path.name == "__init__" or path.parent.name == "contracts" else path.parts)


def _mentions(files: Iterable[str]) -> set[str]:
    """What some files of the tests name in their code, and the modules they import whole, by dotted name."""
    found = set()
    for file in files:
        tree = ast.parse((ROOT / file).read_text(encoding="utf-8"))
        found |= _words(tree)
        for n in ast.walk(tree):
            if isinstance(n, ast.ImportFrom) and n.module:
                found |= {f"{n.module}.{a.name}" for a in n.names}
            elif isinstance(n, ast.Import):
                found |= {a.name for a in n.names}
    return found


def _read(file: str, read: set[str], was: dict[str, str], now: dict[str, str]) -> bool:
    """Whether a test that opened or listed what `read` holds can see the change of `file`. For our own code that
    is a test which reads it as text; what it runs of it is known by function."""
    if file in read:
        return True
    if file.endswith((".mjs", ".cjs")) and any(r.endswith((".mjs", ".cjs")) for r in read):
        return True  # a script it starts may import this one
    folder = file.rpartition("/")[0]
    return (file not in was or file not in now) and any(r == f"{folder}/" or folder.startswith(r) for r in read if r.endswith("/"))


def _helpers(files: Iterable[str]) -> dict[str, set[str]]:
    """The other files of tests/ and scripts/ each test file imports, those they import included."""
    own = {Path(f).stem: f for f in files if f.endswith(".py") and f.startswith(("tests/", "scripts/"))}

    def named(file: str) -> Iterator[str]:
        for n in ast.walk(ast.parse((ROOT / file).read_text(encoding="utf-8"))):
            names = [a.name for a in n.names] if isinstance(n, ast.Import) else [n.module or ""] if isinstance(n, ast.ImportFrom) else []
            yield from (own[top] for name in names if (top := name.split(".")[-1]) in own and own[top] != file)

    direct = {f: set(named(f)) for f in own.values()}
    out: dict[str, set[str]] = {}
    for f in direct:
        seen: set[str] = set()
        todo = [f]
        while todo:
            fresh = direct[todo.pop()] - seen
            seen |= fresh
            todo.extend(fresh)
        out[f] = seen
    return out


# ---- the commands -------------------------------------------------------------------------------------


def keep(shards: list[str], failed: list[str]) -> None:
    whole: dict[str, Any] = {**json.loads(NOTED.read_text(encoding="utf-8")), "ran": {}, "read": {}, "failed": failed}
    blind: set[str] = set()
    at_import: set[str] = set()
    for shard in shards:
        part = json.loads(Path(shard).read_text(encoding="utf-8"))
        for kind in ("ran", "read"):
            whole[kind].update({t: used for t, used in part[kind].items() if t})
        blind |= set(part["blind"])
        at_import |= set(part["at_import"])
    # stored by number: a function's name stands once, not once for each test file that ran it
    names = sorted({f for ran in whole["ran"].values() for f in ran})
    at = {name: i for i, name in enumerate(names)}
    whole["ran"] = {t: [at[f] for f in ran] for t, ran in whole["ran"].items()}
    whole.update(names=names, blind=sorted(blind), at_import=sorted(at_import))
    KEPT.write_text(json.dumps(whole), encoding="utf-8")


def recorded() -> dict[str, Any] | None:
    if not KEPT.is_file():
        return None
    was: dict[str, Any] = json.loads(KEPT.read_text(encoding="utf-8"))
    was["ran"] = {t: [was["names"][i] for i in ran] for t, ran in was["ran"].items()}
    return was


def main(argv: list[str]) -> int:
    if argv == ["note"]:
        NOTED.write_text(json.dumps(standing()), encoding="utf-8")
        return 0
    if argv[:1] == ["keep"]:
        at = argv.index("--failed") if "--failed" in argv else len(argv)
        keep(argv[1:at], argv[at + 1 :])
        return 0
    if argv != ["select"]:
        print(__doc__, file=sys.stderr)
        return 2
    was, now = recorded(), standing()
    if was is None:
        print(json.dumps({"tests": None, "all": "no full run is recorded yet", "changed": [], "failed": []}))
        return 0
    tests, every = reached(was, now)
    changed = sorted(f for f in now["files"] | was["files"] if now["files"].get(f) != was["files"].get(f))
    print(json.dumps({"tests": tests, "all": every, "changed": changed, "failed": was["failed"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
