"""Which tests a change can reach, from what each of them really used at the last run that is recorded.

`scripts/gates.mjs` loads this as a pytest plugin (`-p reach`) and asks it before and after:

    python scripts/reach.py select                the tests to run now, and why, as JSON; notes the code as it stands
    python scripts/reach.py note                  before a full run: only the note
    python scripts/reach.py keep <part.json>... [--onto <record>] --failed <test file, test or gate>...
                                                  after it: joins the shards' records into runs/gates/reach.json

Following imports does not work here: every test that asks for a client imports the whole daemon, so an average
change would pick 95% of the test seconds. So the run itself is read: each function of `src/athena` a test
started (`sys.monitoring`), and each file of the repository a test file opened, listed or gave to a program.

A change is what differs from the record, not from git: a function by its own syntax tree, so comments and
layout are no change. A test file is picked when it ran a changed function; when it ran one that names a changed
constant, type or import; when a file it read changed; when it or a helper of it changed; or when it failed the
last time. What cannot be traced (a module's bare statements, the shared `conftest`, the lock file) picks all.

Of a file that takes long (HEAVY_S) only the tests that are reached are picked, where the reason says which:
each of its tests is recorded on its own. What a fixture for more than one test ran, and what ran while the file
was read, counts for all of them.

A full run also leaves its record where every worktree of the repository finds it (`shared`), so that a new
worktree does not start from nothing; the record that differs least from the files as they are is the one used.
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
from typing import Any, NamedTuple

import pytest

ROOT = Path(__file__).resolve().parents[1]
KEPT = ROOT / "runs" / "gates" / "reach.json"
NOTED = KEPT.with_name("standing.json")
TIMES = KEPT.with_name("times.json")
SRC = "src/athena/"
SELF = "scripts/reach.py"
#: A change in one of these can reach any test.
ALL = ("tests/conftest.py", "tests/hermetic.py", "tests/quick.py", "pyproject.toml", "uv.lock")
#: A test file that took this many seconds is recorded test by test.
HEAVY_S = 5.0
#: The gates of the desktop, by their names in scripts/gates.mjs.
DESKTOP = {"typecheck", "lint", "vitest"}
#: The shape of a stored record: another one is as good as none.
FORM = 2
#: What a test that goes through all of a module calls, so that it need not name what changed there.
LOOKS = {"vars", "dir", "getattr", "getmembers", "get_type_hints", "__annotations__", "__dict__"}
TOOL = 3  # a number of sys.monitoring no debugger, profiler or coverage tool has taken


# ---- what a test file uses, while it runs -------------------------------------------------------------


class Watch:
    """The functions and files used since `turn_to` named the test file at work, and its test ("" for what
    all of its tests share)."""

    def __init__(self) -> None:
        self.now = self.test = ""
        self.ran: dict[str, dict[str, set[str]]] = {}
        self.read: dict[str, set[str]] = {}
        self.blind: set[str] = set()  # test files that started a Python of their own, which is not seen
        self.at_import: set[str] = set()
        self.cached: set[str] = set()  # functions that answer from what an earlier call kept
        self._names: dict[str, str | None] = {}

    def turn_to(self, path: Path, test: str = "") -> None:
        name = self.inside(str(path)) or ""
        if (name, test) != (self.now, self.test):
            self.now, self.test = name, test
            if name:  # one that uses no function of ours is still recorded
                self.ran.setdefault(name, {}).setdefault(test, set())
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
        self.ran.setdefault(self.now, {}).setdefault(self.test, set()).add(function)
        frame: Any = sys._getframe(1)
        while frame:
            of = frame.f_code
            if self.kept(of) or of.co_name == "<module>" and SRC in of.co_filename.replace("\\", "/"):
                # made once in a process, as a module is read or by a cached function, whichever test came first
                self.at_import.add(function)
                return None
            frame = frame.f_back
        return sys.monitoring.DISABLE

    def kept(self, code: Any) -> bool:
        return (
            code.co_name in self.cached and f"{self.inside(code.co_filename)}::{code.co_name}" in self.cached
        )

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
            if (
                flag == "-m"
                and word.startswith("athena")
                or flag == "-c"
                and re.search(r"(import|from) athena", line)
            ):
                return True
            if word.endswith(".py") and os.path.isfile(word):
                return bool(
                    re.search(r"^\s*(from|import) athena", Path(word).read_text(encoding="utf-8"), re.M)
                )
        return False

    def uses(self, file: Any, folder: bool = False) -> None:
        name = self.inside(file) if isinstance(file, str) else None
        if (
            name
            and not name.endswith((".pyc", ".log"))
            and not name.startswith((".git/", ".venv/", "runs/", "node_modules/"))
        ):
            self.read.setdefault(self.now, set()).add(f"{name}/" if folder else name)


WATCH = Watch()
#: `@cache`, `@functools.lru_cache(...)`, `@cached_property`, and the function they stand over.
CACHES = re.compile(
    r"^\s*@(?:functools\.)?(?:lru_cache|cache|cached_property)\b.*\n(?:\s*@.*\n)*\s*def (\w+)", re.M
)


def cached_functions() -> set[str]:
    """Each by its name, and by its file and name."""
    found = set()
    for path in (ROOT / SRC).rglob("*.py"):
        for name in CACHES.findall(path.read_text(encoding="utf-8")):
            found |= {name, f"{path.relative_to(ROOT).as_posix()}::{name}"}
    return found


def pytest_configure(config: Any) -> None:
    if not os.environ.get("ATHENA_REACH"):
        return
    WATCH.cached = cached_functions()
    events = sys.monitoring.events
    sys.monitoring.use_tool_id(TOOL, "athena-reach")
    sys.monitoring.register_callback(TOOL, events.PY_START, WATCH.started)
    sys.monitoring.set_events(TOOL, events.PY_START)
    sys.addaudithook(WATCH.audit)


def pytest_collectstart(collector: Any) -> None:
    if (
        os.environ.get("ATHENA_REACH")
        and getattr(collector, "path", None) is not None
        and collector.path.is_file()
    ):
        WATCH.turn_to(collector.path)


def pytest_runtest_logstart(nodeid: str) -> None:
    if os.environ.get("ATHENA_REACH"):
        file, _, test = nodeid.partition("::")
        WATCH.turn_to(ROOT / file, test)


@pytest.hookimpl(wrapper=True)
def pytest_fixture_setup(fixturedef: Any) -> Iterator[None]:
    """What a fixture for more than the test at work runs is every test's."""
    if not os.environ.get("ATHENA_REACH") or fixturedef.scope == "function":
        return (yield)
    file, test = ROOT / WATCH.now, WATCH.test
    WATCH.turn_to(file)
    try:
        return (yield)
    finally:
        WATCH.turn_to(file, test)


@pytest.hookimpl(tryfirst=True)
def pytest_runtest_teardown(item: Any, nextitem: Any) -> None:
    if os.environ.get("ATHENA_REACH") and (nextitem is None or nextitem.path != item.path):
        WATCH.turn_to(item.path)  # such a fixture ends here


def pytest_sessionfinish() -> None:
    if out := os.environ.get("ATHENA_REACH"):
        sys.monitoring.set_events(TOOL, 0)
        names = sorted({f for tests in WATCH.ran.values() for ran in tests.values() for f in ran})
        at = {name: i for i, name in enumerate(names)}
        ran = {t: {n: [at[f] for f in used] for n, used in tests.items()} for t, tests in WATCH.ran.items()}
        shown = {
            "names": names,
            "ran": ran,
            "read": WATCH.read,
            "blind": WATCH.blind,
            "at_import": WATCH.at_import,
        }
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
    if (
        isinstance(body, list)
        and body
        and isinstance(body[0], ast.Expr)
        and isinstance(body[0].value, ast.Constant)
    ):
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
                    add(
                        f"{file}:{'' if file.endswith('__init__.py') else '<import>'}{a.asname or a.name}",
                        one,
                        set(),
                    )
            elif isinstance(s, ast.AnnAssign) and s.value is None and owner:
                add(f"{file}:{owner}", s, _words(s.annotation))  # a field of a type: the type's own
            elif isinstance(s, ast.Assign | ast.AnnAssign | ast.AugAssign | ast.TypeAlias):
                targets = (
                    s.targets
                    if isinstance(s, ast.Assign)
                    else [s.name if isinstance(s, ast.TypeAlias) else s.target]
                )
                for name in sorted(
                    {n.id for t in targets for n in ast.walk(t) if isinstance(n, ast.Name)}
                ) or ["!"]:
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


def contents() -> dict[str, str]:
    """A hash of every file of the repository as it is now."""
    return {f: _hash((ROOT / f).read_bytes().replace(b"\r\n", b"\n")) for f in _files()}


def standing(files: dict[str, str] | None = None, known: dict[str, Any] | None = None) -> dict[str, Any]:
    """The code, the parts of the test files and the files as they are now. What did not change since the
    record `known` is taken from there, not taken apart again, unless this script itself has changed."""
    files = files or contents()
    same: set[str] = set()
    parts: dict[str, dict[str, Any]] = {}
    tests: dict[str, dict[str, str]] = {}
    if known and known["files"].get(SELF) == files.get(SELF):
        same = {f for f, h in files.items() if known["files"].get(f) == h}
        parts = {k: p for k, p in known["parts"].items() if re.split("[:!]", k)[0] in same}
        tests = {f: p for f, p in known["tests"].items() if f in same}
    for f in files.keys() - same:
        if f.startswith(SRC) and f.endswith(".py"):
            parts.update(anatomy(f, (ROOT / f).read_text(encoding="utf-8")))
        elif _is_test(f):
            tests[f] = {k: p["hash"] for k, p in anatomy(f, (ROOT / f).read_text(encoding="utf-8")).items()}
    return {"parts": parts, "tests": tests, "files": files}


def _is_test(file: str) -> bool:
    return file.startswith("tests/test_") and file.endswith(".py")


# ---- what a change reaches ----------------------------------------------------------------------------


def _name(key: str) -> str:
    return key.rpartition("::")[2].rpartition(".")[2] if "::" in key else key.rpartition(":")[2]


class Reached(NamedTuple):
    tests: dict[str, str]  # each test file picked, with why
    all: str = ""  # why all are, when they are
    only: dict[str, list[str]] = {}  # noqa: RUF012  # of a file recorded test by test, the ones picked


def reached(was: dict[str, Any], now: dict[str, Any]) -> Reached:
    """What a change can reach."""
    tests = sorted(filter(_is_test, now["files"]))
    changed = {f for f in now["files"] | was["files"] if now["files"].get(f) != was["files"].get(f)}
    old, new = was["parts"], now["parts"]
    parts = {k for k in old if k not in new or new[k]["hash"] != old[k]["hash"]}
    parts |= {k for k in new if k not in old and k.endswith("!")}
    if every := sorted(changed & set(ALL)):
        return Reached(dict.fromkeys(tests, every[0]), every[0])
    if bare := sorted(k for k in parts if k.endswith("!")):
        return Reached(dict.fromkeys(tests, bare[0][:-1]), f"a bare statement of {bare[0][:-1]}")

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
    only: dict[str, list[str]] = {}
    # what the tests say in their code is read only when something changed that could be said there
    spoken = bool(parts - functions)
    helpers = (
        _helpers(now["files"]) if spoken or any(f.startswith(("tests/", "scripts/")) for f in changed) else {}
    )
    for t in tests:
        ran, read = was["ran"].get(t), set(was["read"].get(t, ()))
        each: dict[str, list[str]] | None = was["each"].get(t)
        failed: list[str] | None = was["failed"].get(t)
        seen = _mentions([t, *helpers.get(t, ())]) if spoken or names else set()
        if ran is None:
            picked[t] = "never recorded"
        elif t in changed and each is None:
            picked[t] = "it changed"
        elif failed is not None and (each is None or "" in failed):
            picked[t] = "it failed the last time"
        elif hit := helpers.get(t, set()) & changed:
            picked[t] = min(hit)
        elif hit := set(ran) & why.keys():  # by each test, or by what all of them share
            picked[t] = why[min(hit)]
        elif names and (hit := names & (seen if each is None else _mentions(helpers.get(t, ())))):
            picked[t] = min(hit)
        elif seen & LOOKS and (hit := {_module(k) for k in parts - functions - imports} & seen):
            picked[t] = f"it looks through {min(hit)}"
        elif t in was["blind"] and any(f.startswith(SRC) for f in changed):
            picked[t] = "it starts a Python of its own"
        elif hit := {f for f in changed if _read(f, read, was["files"], now["files"])}:
            picked[t] = min(hit)
        elif each is not None:
            own = _own(t, was["tests"].get(t, {}), now["tests"].get(t, {}), names)
            if own is None:
                picked[t] = "it changed for all of its tests"
                continue
            here = {_top(k) for k in now["tests"].get(t, {})}
            some = {n: "it failed the last time" for n in failed or ()}
            some |= {n: why[min(hit)] for n, used in each.items() if (hit := set(used) & why.keys())}
            some |= {n: "it changed" for n in each if _function(n) in own}
            some = {n: said for n, said in some.items() if _function(n) in here}  # not one that is gone
            new = {n for n in own & here if n.lower().startswith("test")} - {_function(n) for n in each}
            if some or new:  # a new test is in no record, and runs whenever its file does
                picked[t] = min(some.values(), default="it changed")
                only[t] = sorted(some)
    return Reached(picked, "", only)


def _function(test: str) -> str:
    """The function or class of the file that a test's name begins with."""
    return re.split(r"::|\[", test)[0]


def _top(key: str) -> str:
    """The same of a part's key: what stands at the top of the file and holds it."""
    return key.rpartition("::")[2].partition(".")[0] if "::" in key else _name(key).removeprefix("<import>")


def _own(file: str, was: dict[str, str], now: dict[str, str], names: set[str]) -> set[str] | None:
    """The functions and classes of one test file that changed or use what did, there or in `names` of ours;
    None when that is all of them: a bare statement, a mark of the module, a fixture no test asks for."""
    different = {k for k in was.keys() | now.keys() if was.get(k) != now.get(k)}
    if any(k.endswith("!") for k in different):
        return None
    if not different and not names:
        return set()

    words: dict[str, set[str]] = {}
    every = {"pytestmark"}
    for node in ast.parse((ROOT / file).read_text(encoding="utf-8")).body:
        used = _words(node) | {a.arg for a in ast.walk(node) if isinstance(a, ast.arg)}
        used |= {c.value for c in ast.walk(node) if isinstance(c, ast.Constant) and isinstance(c.value, str)}
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
            words[node.name] = words.get(node.name, set()) | used
            if any("autouse" in ast.unparse(d) for d in node.decorator_list):
                every.add(node.name)
        elif isinstance(node, ast.Assign | ast.AnnAssign):
            for target in node.targets if isinstance(node, ast.Assign) else [node.target]:
                for n in ast.walk(target):
                    if isinstance(n, ast.Name):
                        words[n.id] = words.get(n.id, set()) | used
    hit = {_top(k) for k in different}
    todo = hit | names
    while todo:
        more = {name for name, used in words.items() if name not in hit and used & todo}
        hit |= more
        todo = more
    return None if hit & every else hit


def _module(key: str) -> str:
    """The module a part is in, by its dotted name; a part of `contracts/` is given out by the package."""
    path = Path(key.partition(":")[0].removeprefix("src/")).with_suffix("")
    return ".".join(
        path.parent.parts if path.name == "__init__" or path.parent.name == "contracts" else path.parts
    )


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
    return (file not in was or file not in now) and any(
        r == f"{folder}/" or folder.startswith(r) for r in read if r.endswith("/")
    )


def _helpers(files: Iterable[str]) -> dict[str, set[str]]:
    """The other files of tests/ and scripts/ each test file imports, those they import included."""
    own = {Path(f).stem: f for f in files if f.endswith(".py") and f.startswith(("tests/", "scripts/"))}

    def named(file: str) -> Iterator[str]:
        for n in ast.walk(ast.parse((ROOT / file).read_text(encoding="utf-8"))):
            names = (
                [a.name for a in n.names]
                if isinstance(n, ast.Import)
                else [n.module or ""]
                if isinstance(n, ast.ImportFrom)
                else []
            )
            yield from (
                own[top] for name in names if (top := name.split(".")[-1]) in own and own[top] != file
            )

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


def keep(shards: list[str], failed: list[str], onto: dict[str, Any] | None = None) -> dict[str, Any]:
    """The shards' records as one, over the code as it was noted. With `onto`, a record this run started from,
    a test that did not run now keeps what it says of it; else the run was a full one, and nothing is kept."""
    noted = json.loads(NOTED.read_text(encoding="utf-8"))
    base: dict[str, Any] = onto or {"ran": {}, "each": {}, "read": {}, "blind": [], "at_import": []}
    ran: dict[str, dict[str, set[str]]] = {}
    read: dict[str, set[str]] = {}
    blind, at_import = set(), set(base["at_import"])
    for shard in shards:
        part = json.loads(Path(shard).read_text(encoding="utf-8"))
        for t, tests in part["ran"].items():
            for name, used in tests.items():
                ran.setdefault(t, {}).setdefault(name, set()).update(part["names"][i] for i in used)
        for t, files in part["read"].items():  # a heavy file's tests are dealt over several shards
            read.setdefault(t, set()).update(files)
        blind |= set(part["blind"])
        at_import |= set(part["at_import"])
    seconds = json.loads(TIMES.read_text(encoding="utf-8")) if TIMES.is_file() else {}
    whole: dict[str, Any] = {**noted, "ran": {}, "each": {}, "read": {}, "failed": {}, "gates": []}
    for t in filter(_is_test, sorted(ran.keys() | (base["ran"].keys() & noted["files"].keys()))):
        tests, before = ran.get(t, {}), base["each"].get(t, {})
        shared = tests.pop("", set())
        if before or t not in ran:  # part of it ran, or none
            shared |= set(base["ran"].get(t, ()))
            tests = {**{n: set(used) for n, used in before.items()}, **tests}
            read.setdefault(t, set()).update(base["read"].get(t, ()))
            blind |= {t} & set(base["blind"])
        if (before or sum(seconds.get(t, {}).values()) >= HEAVY_S) and len(tests) > 1:
            shared |= set.intersection(*tests.values())
            whole["each"][t] = {n: sorted(used - shared) for n, used in tests.items()}
        else:
            shared = shared.union(*tests.values())
        whole["ran"][t], whole["read"][t] = sorted(shared), sorted(read.get(t, ()))
    for one in failed:
        file, _, test = one.partition("::")
        if _is_test(file):
            whole["failed"].setdefault(file, []).append(test)
        else:
            whole["gates"].append(file)
    # The desktop's files still count as changed, so the same is run again. Where none of them did, one of its
    # tests failed over a file of ours it reads: then the gate itself stays on the record.
    side = [f for f in (differing(onto, noted["files"]) if onto else []) if f.startswith("apps/desktop/")]
    if onto and side and DESKTOP & set(whole["gates"]):
        whole["files"] = {f: h for f, h in noted["files"].items() if not f.startswith("apps/desktop/")}
        whole["files"] |= {f: h for f, h in onto["files"].items() if f.startswith("apps/desktop/")}
        whole["gates"] = [g for g in whole["gates"] if g not in DESKTOP or g in onto["gates"]]
    whole.update(blind=sorted(blind), at_import=sorted(at_import))
    return whole


def packed(record: dict[str, Any]) -> str:
    """A record as it is stored, by number: a function's name stands once, not once for each test that ran it."""
    each = record["each"]
    names = sorted(
        {f for ran in [*record["ran"].values(), *(u for e in each.values() for u in e.values())] for f in ran}
    )
    at = {name: i for i, name in enumerate(names)}
    ran = {t: [at[f] for f in used] for t, used in record["ran"].items()}
    each = {t: {n: [at[f] for f in used] for n, used in tests.items()} for t, tests in each.items()}
    return json.dumps({**record, "form": FORM, "names": names, "ran": ran, "each": each})


def unpacked(path: Path) -> dict[str, Any] | None:
    try:
        was: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if was.get("form") != FORM:  # of an older or a newer version of this script
        return None
    names = was["names"]
    was["ran"] = {t: [names[i] for i in ran] for t, ran in was["ran"].items()}
    was["each"] = {
        t: {n: [names[i] for i in u] for n, u in tests.items()} for t, tests in was["each"].items()
    }
    return was


def shared() -> Path:
    """The folder every worktree of this repository reads the last full run from: in git's own, never committed."""
    done = subprocess.run(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    return Path(done.stdout.strip()) / "athena-gates" if done.returncode == 0 else KEPT.parent


def replace(path: Path, text: str) -> None:
    """Whole or not at all: another worktree may read it now."""
    path.parent.mkdir(parents=True, exist_ok=True)
    beside = path.with_name(f"{path.name}.{os.getpid()}")
    beside.write_text(text, encoding="utf-8")
    beside.replace(path)


def differing(was: dict[str, Any], files: dict[str, str]) -> list[str]:
    return sorted(f for f in files | was["files"] if files.get(f) != was["files"].get(f))


def nearest(files: dict[str, str]) -> tuple[Path, dict[str, Any]] | None:
    """The record that differs least from the files as they are: this worktree's own, or the shared one."""
    found = [(p, was) for p in (KEPT, shared() / KEPT.name) if (was := unpacked(p)) is not None]
    return min(found, key=lambda one: len(differing(one[1], files)), default=None)


def select() -> dict[str, Any]:
    files = contents()
    found = nearest(files)
    now = standing(files, found[1] if found else None)
    KEPT.parent.mkdir(parents=True, exist_ok=True)
    NOTED.write_text(json.dumps(now), encoding="utf-8")
    if found is None:
        return {"tests": None, "all": "no full run is recorded yet", "changed": [], "gates": []}
    path, was = found
    got = reached(was, now)
    only = {t: {"take": take, "known": sorted(was["each"][t])} for t, take in got.only.items()}
    said = {
        "tests": got.tests,
        "all": got.all,
        "only": only,
        "changed": differing(was, files),
        "gates": was["gates"],
    }
    return {**said, "onto": str(path)}


def main(argv: list[str]) -> int:
    if argv == ["note"]:
        KEPT.parent.mkdir(parents=True, exist_ok=True)
        NOTED.write_text(json.dumps(standing()), encoding="utf-8")
    elif argv == ["select"]:
        print(json.dumps(select()))
    elif argv[:1] == ["keep"] and "--failed" in argv:
        given, failed = argv[1 : argv.index("--failed")], argv[argv.index("--failed") + 1 :]
        if "--onto" in given:
            at = given.index("--onto")
            onto = unpacked(Path(given[at + 1]))
            if (
                onto is None
            ):  # it was replaced by one this script cannot read: the next run starts from it anew
                return 0
            replace(KEPT, packed(keep(given[:at], failed, onto)))
        else:
            text = packed(keep(given, failed))
            for path in (KEPT, shared() / KEPT.name):
                replace(path, text)
            if TIMES.is_file():
                replace(shared() / TIMES.name, TIMES.read_text(encoding="utf-8"))
    else:
        print(__doc__, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
