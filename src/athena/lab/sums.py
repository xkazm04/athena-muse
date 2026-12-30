"""The figures of a design and what is worked out from them (ADR 0203). Pure.

A point the person told holds figures, each under a key: a number with its unit, a day, or neither while
nobody knows it. A point with a sum holds a rule over such figures and never its result: that is worked out
here whenever it is read, so it is never older than what it rests on. `p_lease.rent * 12 + p_fit.price` is a
rule; `p_x` alone is what the sum of that point comes to. A day less a day is a number of days, and a day and
a number is a day. Nothing but `+ - * /`, brackets, numbers and names is read: no rule is ever run as code.

A part nobody knows is left out where it is added, and said (`missing`): the rest is then at least that much.
Where it is multiplied or divided the whole product is unknown.

In a point's text and in her reply `{p_x}` stands for what a sum comes to and `{p_x.rent}` for a figure,
written as the person writes numbers (`grouping`). In a reply also `{p_x.over}`, `{p_x.short}` and
`{p_x.left}`: how far it is above the most it may come to, below the least, and how much is left on the right
side. The word she chose has to be the true one (`untrue`).

What she says is not on the map yet when she says it, so in a reply `{= 2350 * 12 - p_bank.loan}` is a rule
worked out on the spot, over numbers and what the map has."""

from __future__ import annotations

import ast
import re
from collections.abc import Callable, Collection, Iterable
from datetime import date, timedelta
from fractions import Fraction
from typing import Any

from athena.contracts import LabWorked

Design = dict[str, Any]
Value = Fraction | date

RULE_MAX = 300
#: A point named in a rule or in braces, and the figure of it that is meant.
_REF = re.compile(r"\b(p_[a-z0-9_]+)(?:\.([a-z][a-z0-9_]*))?")
_BRACED = re.compile(r"\{\s*(p_[a-z0-9_]+)(?:\.([a-z][a-z0-9_]*))?\s*\}")
_RULED = re.compile(r"\{=\s*([^{}]*?)\s*\}")
KEY = re.compile(r"[a-z][a-z0-9_]{0,29}")
_NUMBER = re.compile(r"\d+(?:[.,\u00a0\u202f ]\d+)*")
_GROUPED = {
    sep: re.compile(rf"(?<![\d.,])\d{{1,3}}(?:[{sep}]\d{{3}})+(?![\d.,]*\d)") for sep in (",", ".", " ")
}
_MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
]
#: How a sum stands to its limit.
STANDS = ("over", "short", "left")


class Unread(ValueError):
    """Why a rule cannot be read, in words the model can mend it by."""


# --- a rule ----------------------------------------------------------------------------------------------


def _tree(rule: str) -> ast.expr:
    if len(rule) > RULE_MAX:
        raise Unread(f"the rule has {len(rule)} characters, at most {RULE_MAX}")
    try:
        tree = ast.parse(rule.strip(), mode="eval").body
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        raise Unread("the rule is not a sum of figures, numbers, + - * / and brackets") from None
    for node in ast.walk(tree):
        ok = isinstance(node, ast.BinOp | ast.UnaryOp | ast.operator | ast.unaryop | ast.expr_context)
        if isinstance(node, ast.BinOp):
            ok = isinstance(node.op, ast.Add | ast.Sub | ast.Mult | ast.Div)
        elif isinstance(node, ast.UnaryOp):
            ok = isinstance(node.op, ast.USub | ast.UAdd)
        elif isinstance(node, ast.Constant):
            ok = type(node.value) in (int, float)
        elif isinstance(node, ast.Name):
            ok = node.id.startswith("p_")
        elif isinstance(node, ast.Attribute):
            ok = isinstance(node.value, ast.Name)
        if not ok:
            raise Unread(
                "a rule holds only figures like p_x.rent, sums like p_x, numbers, + - * / and brackets"
            )
    return tree


def check(rule: str) -> None:
    """Refuses a rule that cannot be read. Whether what it names is there is the design's to say."""
    _tree(rule)


def refs(text: str) -> list[tuple[str, str]]:
    """The points a rule names, each with the figure that is meant; empty for its sum."""
    return [(m[1], m[2] or "") for m in _REF.finditer(text)]


def braced(text: str) -> list[tuple[str, str]]:
    """The same of what stands in braces in a text."""
    return [(m[1], m[2] or "") for m in _BRACED.finditer(text)]


def ruled(text: str) -> list[str]:
    """The rules a reply holds to be worked out where they stand."""
    return [m[1] for m in _RULED.finditer(text)]


def renamed(text: str, to: Callable[[str], str]) -> str:
    """A rule, or a text with braces, with each point under the id `to` gives for it."""
    if _BRACED.search(text):
        return _BRACED.sub(lambda m: "{" + to(m[1]) + (f".{m[2]}" if m[2] else "") + "}", text)
    return text


def renamed_rule(rule: str, to: Callable[[str], str]) -> str:
    return _REF.sub(lambda m: to(m[1]) + (f".{m[2]}" if m[2] else ""), rule)


# --- worked out ------------------------------------------------------------------------------------------


class _Out:
    """One reading of a design's sums; each is worked out once."""

    def __init__(self, design: Design) -> None:
        self.points = {k: p for k, p in design["points"].items() if p.get("state") != "out"}
        self.done: dict[str, tuple[Value | None, list[str]]] = {}
        self.under: list[str] = []  # the sums being worked out: one that needs itself is not known

    def figure(self, point: str, key: str, missing: list[str]) -> Value | None:
        row = self.points.get(point)
        found = next((f for f in (row or {}).get("figures", []) if f["key"] == key), None)
        if found is not None and "n" in found:
            return Fraction(str(found["n"]))
        if found is not None and "day" in found:
            return date.fromisoformat(found["day"])
        missing.append(f"{row['name']}: {key.replace('_', ' ')}" if row else f"{point} is gone")
        return None

    def sum(self, point: str, missing: list[str]) -> Value | None:
        row = self.points.get(point)
        if row is None or "sum" not in row or point in self.under:
            missing.append(row["name"] if row else f"{point} is gone")
            return None
        if point not in self.done:
            mine: list[str] = []
            self.under.append(point)
            value = self.of(_tree(row["sum"]["rule"]), mine)
            self.under.pop()
            self.done[point] = (value, list(dict.fromkeys(mine)))
        value, gone = self.done[point]
        missing += gone
        return value

    def of(self, node: ast.expr, missing: list[str]) -> Value | None:
        if isinstance(node, ast.Constant):
            return Fraction(str(node.value))
        if isinstance(node, ast.Name):
            return self.sum(node.id, missing)
        if isinstance(node, ast.Attribute):
            assert isinstance(node.value, ast.Name)
            return self.figure(node.value.id, node.attr, missing)
        if isinstance(node, ast.UnaryOp):
            v = self.of(node.operand, missing)
            return -v if isinstance(v, Fraction) and isinstance(node.op, ast.USub) else v
        assert isinstance(node, ast.BinOp)
        a, b = self.of(node.left, missing), self.of(node.right, missing)
        if isinstance(node.op, ast.Add | ast.Sub):
            sign = -1 if isinstance(node.op, ast.Sub) else 1
            if a is None or b is None:
                only = a if b is None else b
                return -only if a is None and sign < 0 and isinstance(only, Fraction) else only
            return _added(a, b, sign, missing)
        if not isinstance(a, Fraction) or not isinstance(b, Fraction):
            if a is not None and b is not None:
                missing.append("a day cannot be multiplied")
            return None
        if isinstance(node.op, ast.Mult):
            return a * b
        if b == 0:
            missing.append("it would be divided by nothing")
            return None
        return a / b


def _added(a: Value, b: Value, sign: int, missing: list[str]) -> Value | None:
    if isinstance(a, Fraction) and isinstance(b, Fraction):
        return a + sign * b
    if isinstance(a, date) and isinstance(b, date) and sign < 0:
        return Fraction((a - b).days)
    try:
        if isinstance(a, date) and isinstance(b, Fraction):
            return a + timedelta(days=sign * round(b))
        if isinstance(b, date) and isinstance(a, Fraction) and sign > 0:
            return b + timedelta(days=round(a))
    except OverflowError:
        pass
    missing.append("a day and that do not add up")
    return None


def worked(design: Design) -> dict[str, LabWorked]:
    """What every sum of the design comes to now, by its point."""
    out, found = _Out(design), dict[str, LabWorked]()
    for key, row in out.points.items():
        if "sum" not in row:
            continue
        missing: list[str] = []
        value = out.sum(key, missing)
        one: LabWorked = {}
        if isinstance(value, Fraction):
            one["n"] = _float(value)
        elif value is not None:
            one["day"] = value.isoformat()
        for how in ("most", "least"):
            if how not in row["sum"] or value is None:
                continue
            limit = out.of(_tree(str(row["sum"][how])), missing)
            if limit is None or isinstance(limit, date) != isinstance(value, date):
                continue
            more = value - limit  # type: ignore[operator]
            by = Fraction(more.days) if isinstance(more, timedelta) else more
            one["gap"], one["breaks"] = _float(abs(by)), by > 0 if how == "most" else by < 0
        if missing:
            one["missing"] = list(dict.fromkeys(missing))
        found[key] = one
    return found


def _reckoned(rule: str, design: Design) -> tuple[Value | None, list[str]]:
    """What a rule comes to by itself, and why it is not known or cannot be read."""
    missing: list[str] = []
    try:
        value = _Out(design).of(_tree(rule), missing)
    except Unread as e:
        return None, [str(e)]
    return value, missing


def _float(v: Fraction) -> float:
    return int(v) if v.denominator == 1 else float(v)


# --- written ---------------------------------------------------------------------------------------------


def grouping(texts: Iterable[str]) -> str:
    """What stands between the thousands where numbers are written here: a comma, a point or a space."""
    said = " ".join(texts).replace("\u00a0", " ").replace("\u202f", " ")
    counts = {sep: len(found.findall(said)) for sep, found in _GROUPED.items()}
    return max(counts, key=lambda s: counts[s])  # the comma, when nothing says otherwise


def number(n: float, sep: str = ",") -> str:
    """A number as a person reads it: whole from a hundred on, else to two places; to one from ten on when
    it has more, since nobody planned to the hundredth of a week."""
    near = round(n) if abs(n) >= 100 else round(n, 2)
    if 10 <= abs(n) < 100 and abs(near - n) > 1e-9:
        near = round(n, 1)
    whole, _, part = f"{near:,}".partition(".")
    part = part.rstrip("0")
    return whole.replace(",", sep) + (("." if sep == "," else ",") + part if part else "")


def day(iso: str, sep: str = ",") -> str:
    d = date.fromisoformat(iso)
    return f"{d.day} {_MONTHS[d.month - 1]} {d.year}" if sep == "," else f"{d.day}. {d.month}. {d.year}"


def _said(design: Design, now: dict[str, LabWorked], point: str, key: str, sep: str) -> str | None:
    row: dict[str, Any] = design["points"].get(point) or {}
    if _stands(row, key):
        gap = now.get(point, {}).get("gap")
        return None if gap is None else number(gap, sep)
    found: Any = now.get(point, {})
    if key:
        found = next((f for f in row.get("figures", []) if f["key"] == key), {})
    if "n" in found:
        return number(found["n"], sep)
    return day(found["day"], sep) if "day" in found else None


def filled(text: str, design: Design, now: dict[str, LabWorked], sep: str) -> str:
    """The text with a number for each brace; three dots for one that nobody knows."""

    def on_the_spot(m: re.Match[str]) -> str:
        value, _ = _reckoned(m[1], design)
        if value is None:
            return "..."
        return day(value.isoformat(), sep) if isinstance(value, date) else number(_float(value), sep)

    text = _RULED.sub(on_the_spot, text)
    return _BRACED.sub(lambda m: _said(design, now, m[1], m[2] or "", sep) or "...", text)


def _stands(row: dict[str, Any], key: str) -> bool:
    """Whether `key` is how the point's sum stands to its limit, and no figure of that name."""
    return key in STANDS and all(f["key"] != key for f in row.get("figures", []))


def speaks_of_limit(text: str, design: Design) -> bool:
    return any(_stands(design["points"].get(p) or {}, k) for p, k in braced(text))


def untrue(text: str, design: Design, now: dict[str, LabWorked]) -> list[str]:
    """Why the braces of a text cannot be said as they are, in words she can mend them by."""
    out: list[str] = []
    for rule in ruled(text):
        value, why = _reckoned(rule, design)
        if value is None or why:
            out.append(f"{{={rule}}} cannot be worked out: {'; '.join(why) or 'nothing is known of it'}")
        elif isinstance(value, Fraction) and value < 0:
            out.append(f"{{={rule}}} comes to {number(_float(value))}: say it the other way round")
    for point, key in braced(text):
        row, brace = design["points"].get(point) or {}, f"{{{point}{'.' + key if key else ''}}}"
        limit = _stands(row, key)
        there = "sum" in row if limit or not key else any(f["key"] == key for f in row.get("figures", []))
        if row.get("state") in (None, "out") or not there:
            out.append(f"nothing stands for {brace}")
        elif limit:
            is_, true = now[point], None
            if "gap" in is_:
                true = ("over" if "most" in row["sum"] else "short") if is_.get("breaks") else "left"
            if key != true:
                stands = f"it is {{{point}.{true}}}" if true else "it has no limit, or that is not known yet"
                comes = _said(design, now, point, "", ",")
                out.append(f"{brace} is not so: the sum comes to {comes}, {stands}")
    return out


def style(design: Design, sentence: str = "") -> str:
    return grouping([sentence, *(p["text"] for p in design["points"].values())])


# --- what was told and stands nowhere --------------------------------------------------------------------


def _bare(number_: str) -> str:
    """A number as it is told apart, however its thousands are written."""
    return re.sub(r"[.,\u00a0\u202f ](?=\d{3}(?!\d))", "", number_).replace(",", ".")


def numbers(text: str) -> set[str]:
    """The numbers a text holds, each as it is told apart."""
    out = set[str]()
    for m in _NUMBER.finditer(text):
        whole = _bare(m[0])
        out |= {whole} if re.fullmatch(r"\d+(\.\d+)?", whole) else {_bare(x) for x in m[0].split()}
    return out


_SENTENCES = re.compile(r"(?<=[.!?])\s+|\n+")


def nowhere(said: str, design: Design, known: Collection[str] = (), *, large: bool = False) -> list[str]:
    """The sentences of what the person said with a number that stands nowhere in the design, nor among
    `known`. `large`: only those from a hundred on that are no year; small ones count and number things."""
    there = set(known)
    for p in design["points"].values():
        if p.get("state") == "out":
            continue
        there |= numbers(f"{p['name']} {p['text']}")
        for f in p.get("figures", []):
            there |= {_bare(number(f["n"], ""))} if "n" in f else set()
            if "day" in f:
                there |= {str(int(x)) for x in f["day"].split("-")}

    def counts(number_: str) -> bool:
        if not large:
            return True
        n = float(number_) if re.fullmatch(r"\d+(\.\d+)?", number_) else 0  # else a day in figures
        return n >= 100 and not 1900 <= n <= 2100

    return [s for s in _SENTENCES.split(said) if any(counts(n) for n in numbers(s) - there)]
