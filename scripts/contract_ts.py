"""Writes the desktop's side of the wire contract from the daemon's (ADR 0100).

    uv run python scripts/contract_ts.py            writes apps/desktop/src/lib/contract.ts
    uv run python scripts/contract_ts.py --check    changes nothing; exit 1 when the committed file is not
                                                    what the Python side says

It reads the source of `src/athena/contracts/` and never runs it, so it needs no dependency and the
comments come along: a docstring, a `#:` comment and a comment at the end of a line become `/** */`, a
plain `#` comment stays a `//` one. What the desktop reads differently from what a Python annotation
alone can say is in the tables below and nowhere else.
"""

from __future__ import annotations

import ast
import io
import json
import re
import sys
import tokenize
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src/athena/contracts"
PACKAGE = "athena.contracts"
TARGET = ROOT / "apps/desktop/src/lib/contract.ts"
COMMAND = "uv run python scripts/contract_ts.py"
WIDTH = 110

# --- where TypeScript says more, or other, than the Python annotation -------------------------------------
# An entry that matches nothing in the contract fails the run, so the tables cannot go stale.

#: A whole type, in TypeScript's words.
TYPES = {
    "CoverageValue": '0 | 0.5 | 1 | "skipped"',
    # one key per member of the literal; an alias, so it also passes as a plain string record
    "Coverage": "Record<Slot, CoverageValue>",
    "PlaceCoverage": "Record<Place, CoverageValue>",
}
#: One field's type, or a constant's declared one.
FIELDS = {
    "Draft.views": "Partial<Record<StageView, number>>",  # only the views that counted
    "CHARACTER_PRESETS": "Readonly<Record<CharacterPreset, CharacterPresetDef>>",
    "VARIANTS": "Readonly<Partial<Record<BlockKind, readonly PartVariant[]>>>",
}
#: Fields the daemon always sends and the desktop reads as optional: a recorded stream may lack them.
OPTIONAL = {"TurnStamp.turn_id", "TurnStamp.seq", "BlocksEvent.region", "BlocksEvent.region_rev"}
#: Keys of a stream's line that its class cannot declare or leaves to its base.
ADDED = {
    "StartEvent": {"turn_id": "string"},
    "DoneEvent": {"turn_id": "string"},
    "ToolEvent": {"class": "ActionClass"},  # a Python keyword; tool_event() writes it
}
#: The daemon's own defaults, which no window reads.
DAEMON_ONLY = {"MEMORY_LIMIT_DEFAULT", "MEMORY_LIMIT_MAX", "LEDGER_LIMIT_DEFAULT", "TOOL_ROUNDS_MAX"}
#: The class whose fields stand on every line of a turn's stream.
STAMP = "TurnStamp"

PRIMITIVES = {"str": "string", "int": "number", "float": "number", "bool": "boolean"}
PRIMITIVES |= {"Any": "unknown", "object": "unknown"}


class Refused(Exception):
    """The Python side holds something this script does not know how to say in TypeScript."""


@dataclass
class Module:
    """One Python file: its tree, and its comments by line."""

    path: Path
    lines: list[str] = field(init=False)
    tree: ast.Module = field(init=False)
    comments: dict[int, str] = field(init=False)
    #: Comment lines not written out yet; what is left at the end would be lost.
    left: set[int] = field(init=False)
    renamed: dict[str, str] = field(default_factory=dict)

    def __post_init__(self) -> None:
        source = self.path.read_text(encoding="utf-8")
        self.lines = source.splitlines()
        self.tree = ast.parse(source)
        tokens = tokenize.generate_tokens(io.StringIO(source).readline)
        self.comments = {t.start[0]: t.string for t in tokens if t.type == tokenize.COMMENT}
        self.left = set(self.comments)

    def alone(self, line: int) -> bool:
        return self.lines[line - 1].lstrip().startswith("#")

    def take(self, line: int) -> str:
        self.left.discard(line)
        return re.sub(r"^#:? ?", "", self.comments[line]).rstrip()

    def within(self, first: int, last: int) -> list[str]:
        """Every comment on these lines not written yet, as text."""
        return [self.take(n) for n in range(first, last + 1) if n in self.left]

    def blocks(self, first: int, last: int) -> list[list[int]]:
        """The comments alone on their lines between two statements, as runs of one kind."""
        runs: list[list[int]] = []
        for n in range(first, last + 1):
            if n not in self.comments or not self.alone(n):
                continue
            same = runs and runs[-1][-1] == n - 1 and self.is_doc(runs[-1][-1]) == self.is_doc(n)
            if same:
                runs[-1].append(n)
            else:
                runs.append([n])
        return runs

    def is_doc(self, line: int) -> bool:
        return self.comments[line].startswith("#:")


def doc(text: list[str], pad: str = "") -> list[str]:
    text = [t.replace("*/", "*\\/") for t in text]
    if not text:
        return []
    if len(text) == 1:
        return [f"{pad}/** {text[0]} */"]
    return [f"{pad}/**", *(f"{pad} * {t}".rstrip() for t in text), f"{pad} */"]


def plain(text: list[str], pad: str = "") -> list[str]:
    return [f"{pad}// {t}".rstrip() for t in text]


def docstring(node: ast.ClassDef | ast.Module) -> list[str]:
    return (ast.get_docstring(node) or "").splitlines()


def value(node: ast.expr) -> str:
    """A constant's value, as TypeScript writes it."""
    match node:
        case ast.Constant(value=bool(b)):
            return "true" if b else "false"
        case ast.Constant(value=str(s)):
            return json.dumps(s, ensure_ascii=False)
        case ast.Constant(value=int() | float()):
            return ast.unparse(node).removesuffix(".0")
        case ast.Tuple(elts=elts) | ast.List(elts=elts):
            return f"[{', '.join(value(e) for e in elts)}]"
        case ast.Dict():
            return f"{{ {', '.join(f'{key(k)}: {value(v)}' for k, v in entries(node))} }}"
    raise Refused(f"line {node.lineno}: no TypeScript value for `{ast.unparse(node)}`")


def entries(node: ast.Dict) -> Iterator[tuple[ast.Constant, ast.expr]]:
    for k, v in zip(node.keys, node.values, strict=True):
        if not isinstance(k, ast.Constant) or not isinstance(k.value, str):
            raise Refused(f"line {node.lineno}: a key that is not a plain string")
        yield k, v


def key(node: ast.Constant) -> str:
    name = str(node.value)
    return name if re.fullmatch(r"[A-Za-z_]\w*", name) else json.dumps(name)


@dataclass
class Field:
    name: str
    type: str
    optional: bool
    doc: list[str]
    #: Plain comments standing before it.
    above: list[str]

    def ts(self) -> str:
        return f"{self.name}{'?' if self.optional else ''}: {self.type}"


@dataclass
class Shape:
    name: str
    bases: list[str]
    fields: list[Field]
    doc: list[str]
    #: Plain comments after the last field.
    below: list[str]

    @property
    def line(self) -> bool:
        """One kind of line of a stream: `type` is one word. A window reads the union, never this alone."""
        return any(f.name == "type" and re.fullmatch(r'"\w+"', f.type) for f in self.fields)


class Writer:
    def __init__(self, source: Path) -> None:
        self.top = Module(source)
        self.files: dict[Path, Module] = {}
        self.out: list[str] = []
        self.shapes: dict[str, Shape] = {}
        self.declared: set[str] = set()
        self.exported: set[str] = set()
        self.named: dict[str, int] = {}
        self.streamed: set[str] = set()
        self.used: set[str] = set()

    # --- types ------------------------------------------------------------------------------------------

    def type(self, node: ast.expr, m: Module) -> str:
        match node:
            case ast.Name(id=name):
                if name in PRIMITIVES:
                    return PRIMITIVES[name]
                name = m.renamed.get(name, name)
                self.named.setdefault(name, node.lineno)
                return name
            case ast.Constant(value=None):
                return "null"
            case ast.BinOp(left=left, op=ast.BitOr(), right=right):
                return " | ".join(dict.fromkeys([*self.union(left, m), *self.union(right, m)]))
            case ast.Subscript(value=ast.Name(id=kind), slice=inner):
                parts = inner.elts if isinstance(inner, ast.Tuple) else [inner]
                match kind:
                    case "Literal":
                        return " | ".join(value(p) for p in parts)
                    case "list":
                        return self.array(inner, m)
                    case "dict":
                        return f"Record<{self.type(parts[0], m)}, {self.type(parts[1], m)}>"
                    case "tuple" if isinstance(parts[-1], ast.Constant) and parts[-1].value is ...:
                        return self.array(parts[0], m)
                    case "tuple":
                        return f"[{', '.join(self.type(p, m) for p in parts)}]"
        raise Refused(f"{m.path.name}:{node.lineno}: no TypeScript type for `{ast.unparse(node)}`")

    def union(self, node: ast.expr, m: Module) -> list[str]:
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
            return [*self.union(node.left, m), *self.union(node.right, m)]
        return [self.type(node, m)]

    def array(self, node: ast.expr, m: Module) -> str:
        inner = self.type(node, m)
        return f"({inner})[]" if " | " in inner else f"{inner}[]"

    # --- shapes -----------------------------------------------------------------------------------------

    def field(self, owner: str, name: str, node: ast.expr, m: Module, since: int, last: int) -> Field:
        optional = isinstance(node, ast.Subscript) and ast.unparse(node.value) == "NotRequired"
        if optional and isinstance(node, ast.Subscript):
            node = node.slice
        place = f"{owner}.{name}"
        said, above = self.lead(m, since, node.lineno - 1)
        said += m.within(node.lineno, last)
        if place in OPTIONAL:
            self.used.add(place)
            optional = True
        ts = self.type(node, m)
        if place in FIELDS:
            self.used.add(place)
            ts = FIELDS[place]
        return Field(name, ts, optional, said, above)

    def lead(self, m: Module, first: int, last: int) -> tuple[list[str], list[str]]:
        """The comments before something: what documents it, and what only stands there."""
        said: list[str] = []
        above: list[str] = []
        for run in m.blocks(first, last):
            (said if m.is_doc(run[0]) else above).extend(m.take(n) for n in run)
        return said, above

    def shape(self, name: str, node: ast.ClassDef | ast.Call, m: Module) -> Shape:
        fields: list[Field] = []
        if isinstance(node, ast.ClassDef):
            if node.keywords or node.decorator_list:
                raise Refused(f"{m.path.name}:{node.lineno}: {name} takes a keyword or a decorator")
            bases = [ast.unparse(b) for b in node.bases if ast.unparse(b) != "TypedDict"]
            said = [*docstring(node), *m.within(node.lineno, node.lineno)]
            fields_of = [s for s in node.body if isinstance(s, ast.AnnAssign)]
            rest = [s for s in node.body if not isinstance(s, ast.AnnAssign)]
            if any(not (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant)) for s in rest):
                raise Refused(f"{m.path.name}:{node.lineno}: {name} holds more than fields")
            since = node.lineno + 1
            spans = [(ast.unparse(s.target), s.annotation, s.end_lineno or s.lineno) for s in fields_of]
        else:
            bases, said = [], []
            table = node.args[1]
            if not isinstance(table, ast.Dict) or node.keywords:
                raise Refused(f"{m.path.name}:{node.lineno}: {name} is not a plain TypedDict")
            since = node.lineno
            spans = [(str(k.value), v, v.end_lineno or v.lineno) for k, v in entries(table)]
        for fname, annotation, last in spans:
            fields.append(self.field(name, fname, annotation, m, since, last))
            since = last + 1
        end = self.end(node, m)
        for k, t in ADDED.get(name, {}).items():
            self.used.add(name)
            fields.append(Field(k, t, False, [], []))
        return Shape(name, bases, fields, said, m.within(since, end))

    def end(self, node: ast.stmt | ast.expr, m: Module) -> int:
        """The last line of a statement, and of the comments still indented under a class."""
        last = node.end_lineno or node.lineno
        while isinstance(node, ast.ClassDef) and last < len(m.lines) and re.match(r"\s+#", m.lines[last]):
            last += 1
        return last

    def interface(self, s: Shape) -> list[str]:
        if not s.fields:
            raise Refused(f"{s.name} has no field")
        extends = f" extends {', '.join(s.bases)}" if s.bases else ""
        out = [f"export interface {s.name}{extends} {{"]
        for f in s.fields:
            out += [*plain(f.above, "  "), *doc(f.doc, "  "), f"  {f.ts()};"]
        return [*out, *plain(s.below, "  "), "}"]

    def inline(self, s: Shape, pad: str) -> list[str]:
        """One line of a stream, as a member of its union; what its fields say goes above it."""
        said = [f"`{f.name}`: {' '.join([*f.above, *f.doc])}" for f in s.fields if f.above or f.doc]
        fields = "; ".join(f.ts() for f in s.fields)
        return [*doc([*s.doc, *said, *s.below], pad), f"{pad}| {{ {fields} }}"]

    # --- statements -------------------------------------------------------------------------------------

    def alias(self, name: str, node: ast.expr, m: Module) -> list[str]:
        if name in TYPES:
            self.used.add(name)
            return [f"export type {name} = {TYPES[name]};"]
        if isinstance(node, ast.BinOp):
            return self.alternatives(name, node, m)
        one = f"export type {name} = {self.type(node, m)};"
        assert isinstance(node, ast.Subscript)
        members = node.slice.elts if isinstance(node.slice, ast.Tuple) else [node.slice]
        inside = any(n in m.left for n in range(node.lineno, node.end_lineno or node.lineno))
        if len(one) <= WIDTH and not inside:
            return [one]
        out = [f"export type {name} ="]
        since = node.lineno
        for e in members:
            said, above = self.lead(m, since, e.lineno - 1)
            if e.lineno != node.end_lineno and sum(o.lineno == e.lineno for o in members) == 1:
                said += m.within(e.lineno, e.lineno)
            out += [*plain(above, "  "), *doc(said, "  "), f"  | {value(e)}"]
            since = e.lineno + 1
        out[-1] += ";"
        return out

    def alternatives(self, name: str, node: ast.BinOp, m: Module) -> list[str]:
        members = self.union(node, m)
        lines = [self.shapes[n] for n in members if n in self.shapes and self.shapes[n].line]
        if not lines:
            return [f"export type {name} = {' | '.join(dict.fromkeys(members))};"]
        # A stream is a turn's when every line of it is stamped; the job streams send the same error bare.
        stamped = len(lines) == len(members) and all(s.bases == [STAMP] for s in lines)
        pad = "    " if stamped else "  "
        out = [f"export type {name} = {STAMP} &", "  ("] if stamped else [f"export type {name} ="]
        for n in members:
            if n not in self.shapes or not self.shapes[n].line:
                out.append(f"{pad}| {n}")
                continue
            self.named.pop(n, None)
            self.streamed.add(n)
            out += self.inline(self.shapes[n], pad)
        if stamped:
            return [*out, "  );"]
        out[-1] += ";"
        return out

    def constant(self, name: str, node: ast.expr, annotation: ast.expr | None, m: Module) -> list[str]:
        if not isinstance(node, ast.Dict):
            source = m.lines[node.lineno - 1][node.col_offset : node.end_col_offset]
            number = isinstance(node, ast.Constant) and type(node.value) in (int, float)
            return [f"export const {name} = {source.removesuffix('.0') if number else value(node)};"]
        kind = self.type(annotation, m) if annotation else ""
        if name in FIELDS:
            self.used.add(name)
            kind = FIELDS[name]
        out = [f"export const {name}{f': {kind}' if kind else ''} = {{"]
        since = node.lineno
        for k, v in entries(node):
            said, above = self.lead(m, since, k.lineno - 1)
            last = v.end_lineno or v.lineno
            said += m.within(k.lineno, last)
            out += [*plain(above, "  "), *doc(said, "  "), f"  {key(k)}: {value(v)},"]
            since = last + 1
        return [*out, "};" if kind else "} as const;"]

    def statement(self, node: ast.stmt, m: Module) -> tuple[str, list[str], list[str]]:
        """What a statement declares: its name, its documentation and its TypeScript, empty when it is
        nothing the desktop reads by that name."""
        last = node.end_lineno or node.lineno
        annotation: ast.expr | None = None
        match node:
            case ast.ClassDef(name=own):
                name = m.renamed.get(own, own)
                shape = self.shapes[name] = self.shape(name, node, m)
                if name in TYPES:
                    self.used.add(name)
                    return name, shape.doc, [f"export type {name} = {TYPES[name]};"]
                return name, shape.doc, [] if shape.line else self.interface(shape)
            case ast.Assign(targets=[ast.Name(id=own)], value=v):
                pass
            case ast.AnnAssign(target=ast.Name(id=own), annotation=annotation, value=ast.expr() as v):
                pass
            case ast.FunctionDef(name=name):  # the daemon's own; its comments are too
                m.within(node.lineno, last)
                return name, [], []
            case _:
                raise Refused(f"{m.path.name}:{node.lineno}: no TypeScript for `{ast.unparse(node)[:60]}`")
        name = m.renamed.get(own, own)
        if name in DAEMON_ONLY:
            self.used.add(name)
            return name, m.within(node.lineno, last), []
        if isinstance(v, ast.Call) and ast.unparse(v.func) == "TypedDict":
            shape = self.shapes[name] = self.shape(name, v, m)
            return name, shape.doc, self.interface(shape)
        if annotation is None and isinstance(v, ast.Subscript | ast.BinOp):
            ts = self.alias(name, v, m)
        else:
            ts = self.constant(name, v, annotation, m)
        return name, m.within(node.lineno, last), ts

    def declare(self, node: ast.stmt, m: Module, above: list[str], apart: bool) -> None:
        """Writes one statement under the `#:` comments above it, `apart` from the one before."""
        name, own, ts = self.statement(node, m)
        if name in self.declared:
            raise Refused(f"{m.path.name}:{node.lineno}: {name} is declared twice")
        self.declared.add(name)
        if not ts:
            return
        self.exported.add(name)
        if apart and self.out and self.out[-1]:
            self.out.append("")
        self.out += [*doc([*above, *own]), *ts]

    # --- files ------------------------------------------------------------------------------------------

    def contract(self) -> str:
        self.file(self.top)
        self.finish()
        return "\n".join([*self.header(), *self.out]) + "\n"

    def file(self, m: Module) -> None:
        """One file of the contract, after the files of the contract it imports: a line of a stream has to
        be known before the union that holds it."""
        self.files[m.path] = m
        foreign: list[tuple[ast.ImportFrom, list[str]]] = []
        for node in m.tree.body:
            path = self.part(node) if isinstance(node, ast.ImportFrom) else None
            if path and path not in self.files:
                self.file(Module(path))
        if m is not self.top:
            name = m.path.relative_to(ROOT).as_posix() if m.path.is_relative_to(ROOT) else m.path.name
            self.out += ["", *plain([f"=== {name}", *docstring(m.tree)]), ""]
        since = 1
        for node in m.tree.body:
            first, last = node.lineno, self.end(node, m)
            runs = m.blocks(since, first - 1)
            since = last + 1
            if isinstance(node, ast.Expr):  # the docstring, which is the heading
                continue
            if isinstance(node, ast.ImportFrom):
                if not self.part(node):
                    foreign.append((node, [m.take(n) for run in runs for n in run]))
                continue
            said: list[str] = []
            for run in runs:
                text = [m.take(n) for n in run]
                near = run[-1] == first - 1 or any(run[-1] == r[0] - 1 for r in runs)
                if near and m.is_doc(run[0]):
                    said += text
                    continue
                if self.out and self.out[-1] and not m.lines[run[0] - 2].strip():
                    self.out.append("")
                self.out += plain(text)
                if not near:
                    self.out.append("")
            apart = isinstance(node, ast.ClassDef) or not m.lines[first - 2].strip()
            self.declare(node, m, said, apart and not runs)
        for n in range(since, len(m.lines) + 1):
            if n in m.comments:
                self.out += plain([m.take(n)])
        self.imported(foreign)

    def part(self, node: ast.ImportFrom) -> Path | None:
        """The contract's own file an import names, if it is one."""
        package, _, name = (node.module or "").rpartition(".")
        return self.top.path.parent / f"{name}.py" if package == PACKAGE else None

    def imported(self, imports: list[tuple[ast.ImportFrom, list[str]]]) -> None:
        """The names the contract gives out from another module of the daemon, in that module's order."""
        by_module: dict[str, tuple[dict[str, str], list[str]]] = {}
        for line, text in imports:
            if line.module and line.module.startswith("athena."):
                names, heading = by_module.setdefault(line.module, ({}, []))
                names.update({a.name: a.asname or a.name for a in line.names})
                heading += text
        for path, (names, heading) in by_module.items():
            m = Module(ROOT / "src" / f"{path.replace('.', '/')}.py", renamed=names)
            self.out += ["", *plain(heading), ""]
            since = 1
            for node in m.tree.body:
                runs = m.blocks(since, node.lineno - 1)
                since = self.end(node, m) + 1
                match node:
                    case ast.ClassDef(name=name) | ast.Assign(targets=[ast.Name(id=name)]):
                        if name not in names:
                            continue
                    case _:
                        continue
                near = [r for r in runs if r[-1] == node.lineno - 1 and m.is_doc(r[0])]
                said = [m.take(n) for r in near for n in r]
                self.declare(node, m, said, isinstance(node, ast.ClassDef))
            missing = {*names.values()} - self.exported
            if missing:
                raise Refused(f"{path} does not declare {', '.join(sorted(missing))}")

    def finish(self) -> None:
        stale = {*TYPES, *FIELDS, *OPTIONAL, *ADDED, *DAEMON_ONLY} - self.used
        if stale:
            raise Refused(f"the tables name what the contract does not hold: {', '.join(sorted(stale))}")
        unknown = {n: line for n, line in self.named.items() if n not in self.exported}
        if unknown:
            raise Refused(f"named but never given to the desktop: {unknown}")
        loose = {s.name for s in self.shapes.values() if s.line} - self.streamed
        if loose:
            raise Refused(f"a stream's line that no union names: {', '.join(sorted(loose))}")
        for m in self.files.values():
            if m.left:
                raise Refused(f"{m.path.name}: a comment this script would drop, line {sorted(m.left)}")

    def header(self) -> list[str]:
        source = SOURCE.relative_to(ROOT).as_posix()
        made = [f"GENERATED from {source} by `{COMMAND}`.", "Do not edit: change the Python side and run it."]
        return [*plain(made), "//", *plain(docstring(self.top.tree)), ""]


def build() -> str:
    return Writer(SOURCE / "__init__.py").contract()


def main(argv: list[str]) -> int:
    if set(argv) - {"--check"}:
        print(f"usage: {COMMAND} [--check]", file=sys.stderr)
        return 2
    made = build().encode()
    target = TARGET.relative_to(ROOT).as_posix()
    if TARGET.exists() and TARGET.read_bytes() == made:
        print(f"{target} is what the Python side says")
        return 0
    if argv:
        print(f"{target} is not what the Python side says; run: {COMMAND}", file=sys.stderr)
        return 1
    TARGET.write_bytes(made)
    print(f"{target} written")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Refused as why:
        print(f"contract_ts: {why}", file=sys.stderr)
        sys.exit(1)
