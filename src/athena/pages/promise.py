"""Whether a page's code keeps what it promises, read without running it. What only shows when it runs is
found by the window (`lumen/pages/frame/checks`)."""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence

from athena.contracts import OwnSet, PageFinding, PagePromise, PageRecord

#: Each check, and what she is told when it fails, to mend by.
CHECKS = {
    "code_outside": "The page asks for something from outside, or does what the frame does not let it",
    "code_promise": "The code names what the page did not promise or what is not there",
    "code_answer": "The answer to the page's question is not on it",
    "code_typed": "A name or an amount out of the records is typed into the code",
    "code_counts": "The code adds up itself; every sum is a signed figure",
}
_OUTSIDE = (
    (re.compile(r"\b(?:https?|wss?):(?!//www\.w3\.org/)//[^\s\"'`)<]{1,60}", re.I), "an address"),
    (re.compile(r"<(?:link|iframe|object|embed|base|img|form)\b[^>]{0,60}", re.I), "an element"),
    (re.compile(r"<script\b[^>]*\bsrc\s*=[^>]{0,60}", re.I), "a script"),
    (re.compile(r"@import\b[^;]{0,60}", re.I), "a sheet"),
    (re.compile(r"\burl\(\s*[\"']?(?!#|data:)[^)]{1,60}", re.I), "a picture"),
    (re.compile(r"\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b"), "text made into code"),
    (re.compile(r"\b(?:fetch|eval|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB)\b\s*[(.]"),
     "a way out"),
    (re.compile(r"\bimport\s*\("), "a way out"),
)  # fmt: skip
_CALLS = re.compile(
    r"\bathena\.(figure|shown|list|get|put|keep|remove|passed|stands|next|falls|value|told|set)\(\s*"
    r"([\"'`])([\w-]+)\2"
)
_MARKS = re.compile(r"[\"']?data-(figure|list|record)[\"']?\s*[:=]\s*([\"'`])([\w-]+)(?=[:\"'`])")
_WRITES = re.compile(r"\bathena\.put\(\s*([\"'`])(\w+)\1\s*,[^,{}]{1,80},\s*\{")
_KEY = re.compile(r"\s*(?:([A-Za-z_]\w*)|[\"']([\w-]+)[\"'])\s*(?=[:,}])")
_SUM = re.compile(r"\.reduce\(\s*\([^)]*\)\s*=>[^,;]{0,80}\+[^,;]{0,80}")
_TEXTS = re.compile(r"\"((?:[^\"\\\n]|\\.)*)\"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`")
#: Shorter names and smaller amounts stand in any code by chance.
NAME_MIN = 5
AMOUNT_MIN = 1000
#: So much of one sort she is told.
FOUND_MAX = 5


def _written(code: str, begin: int) -> list[str]:
    """The names of the fields in the object that opens at `begin`, and none from inside a value."""
    out, depth, i = [], 0, begin
    while i < len(code) and i - begin < 2000:
        ch = code[i]
        if ch in "\"'`" and (m := _TEXTS.match(code, i)):
            i = m.end()
            continue
        if ch in "{[(":
            depth += 1
        elif ch in "}])":
            depth -= 1
            if not depth:
                break
        if depth == 1 and ch in "{," and (m := _KEY.match(code, i + 1)):
            out.append(m[1] or m[2])
            i = m.end()
            continue
        i += 1
    return out


def _unpromised(code: str, own: OwnSet, promise: PagePromise) -> Iterable[str]:
    fields = {k["key"]: {f["key"] for f in k["fields"]} for k in own["kinds"]}
    values = {v["key"] for v in own["values"]}
    reads, changes = set(promise["reads"]) | set(promise["changes"]), promise["changes"]
    may = {
        "figure": set(promise["figures"]),
        "shown": set(promise["lists"]),
        "value": values,
        "told": values,
        "set": set(changes.get("value", [])),
        "record": (reads | {"value"}) & (set(fields) | {"value"}),
    }
    may["list"] = may["shown"]
    calls = [(m[1], m[3]) for m in _CALLS.finditer(code)]
    marks = [(m[1], m[3]) for m in _MARKS.finditer(code)]
    for what, name in calls:  # `athena.list` asks for a kind, `data-list` names a signed list
        if name not in (may[what] if what in ("figure", "shown", "value", "told", "set") else may["record"]):
            yield f'athena.{what}("{name}")'
    for what, name in marks:
        if name not in may[what]:
            yield f'data-{what}="{name}"'
    for m in _WRITES.finditer(code):
        kind = m[2]
        for name in _written(code, m.end() - 1):
            if name not in changes.get(kind, []) and (
                "+" not in changes.get(kind, []) or name not in fields.get(kind, set())
            ):
                yield f'the field "{name}" of "{kind}" is written'


def _said(own: OwnSet) -> Iterable[str]:
    """The words of the signed set: what its kinds, fields and choices are called."""
    for kind in own["kinds"]:
        yield from (kind["name"], kind["plural"])
        for field in kind["fields"]:
            yield from (field["label"], *field.get("choices", []))


def _typed(code: str, own: OwnSet, promise: PagePromise, records: Sequence[PageRecord]) -> Iterable[str]:
    titles = {k["key"]: k["title"] for k in own["kinds"]}
    names = {str(r["fields"].get(titles.get(r["kind"], ""), "")).strip() for r in records}
    # what the signed set says itself ("aunt Jana's tin", a choice) the page may say too, but no secret's name
    said = " | ".join(_said(own)).casefold()
    names = {n for n in names if not re.search(rf"(?<!\w){re.escape(n.casefold())}(?!\w)", said)}
    names |= {x["who"] for x in promise.get("kept_from", [])}
    amounts = {
        int(v)
        for r in records
        for v in r["fields"].values()
        if isinstance(v, int | float) and not isinstance(v, bool) and v == int(v) and v >= AMOUNT_MIN
    }
    texts = [next((x for x in m.groups() if x is not None), "") for m in _TEXTS.finditer(code)]
    for name in sorted(names):
        whole = re.compile(rf"(?<!\w){re.escape(name)}(?!\w)")
        if len(name) >= NAME_MIN and any(whole.search(x) for x in texts):
            yield f'"{name}"'
    for amount in sorted(amounts):
        written = re.compile(rf"(?<![\w#.,-])(?:{amount}|{amount:,})(?![\w.,%-])")
        if not 1900 <= amount <= 2100 and any(written.search(x) for x in texts):
            yield str(amount)


def check(
    html: str, own: OwnSet, promise: PagePromise, records: Sequence[PageRecord] = ()
) -> list[PageFinding]:
    """One finding for each thing looked at. `records`: whose names and amounts must not stand in the code."""
    found: dict[str, list[str]] = {name: [] for name in CHECKS}
    found["code_outside"] = [f"{what}: {m[0]}" for rule, what in _OUTSIDE for m in rule.finditer(html)]
    found["code_promise"] = list(_unpromised(html, own, promise))
    answer = promise["answer"]
    if answer and not re.search(rf"[\"'`]{re.escape(answer)}[:\"'`]", html):
        found["code_answer"] = [answer]
    found["code_typed"] = list(_typed(html, own, promise, records))
    found["code_counts"] = [m[0] for m in _SUM.finditer(html)]
    out: list[PageFinding] = []
    for name, said in CHECKS.items():
        lines = list(dict.fromkeys(found[name]))
        if not lines:
            out.append({"check": name, "ok": "yes"})
            continue
        more = f" | and {len(lines) - FOUND_MAX} more" if len(lines) > FOUND_MAX else ""
        out.append({"check": name, "ok": "no", "line": f"{said}: {' | '.join(lines[:FOUND_MAX])}{more}"})
    return out
