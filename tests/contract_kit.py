"""The wire contract read from both of its ends, and the prototype's golden plans."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import typing
from functools import cache
from pathlib import Path
from typing import Any

import pytest

from athena import contracts
from athena.contracts import BuildUpPlan, Condition, PlanPart, Question, QuestionOption

ROOT = Path(__file__).resolve().parents[1]


TS = (ROOT / "apps/desktop/src/lib/contract.ts").read_text(encoding="utf-8")


def _bare(text: str) -> str:
    """TypeScript without its comments: a comment may hold a word and a colon, or a quoted value."""
    return re.sub(r"^\s*//.*$", "", re.sub(r"/\*.*?\*/", "", text, flags=re.S), flags=re.M)


def _ts_union(name: str) -> set[str]:
    m = re.search(rf"^export type {name} =(.*?);$", _bare(TS), re.M | re.S)
    assert m, name
    return set(re.findall(r"\"(\w+)\"", m.group(1)))


def _ts_interface_keys(name: str) -> dict[str, bool]:
    """An interface's keys, its parent's included, each mapped to whether it is optional."""
    m = re.search(rf"export interface {name}(?: extends (\w+))? \{{(.*?)\n\}}", TS, re.S)
    assert m, name
    keys = _ts_interface_keys(m.group(1)) if m.group(1) else {}
    keys.update({k: bool(q) for k, q in re.findall(r"^\s+(\w+)(\??):", m.group(2), re.M)})
    return keys


def _py_keys(name: str) -> dict[str, bool]:
    hints = typing.get_type_hints(getattr(contracts, name), include_extras=True)
    return {k: typing.get_origin(v) is typing.NotRequired for k, v in hints.items()}


def _ts_union_in_order(name: str) -> list[str]:
    m = re.search(rf"export type {name} =([^;]+);", TS)
    assert m, name
    return re.findall(r"\"(\w+)\"", m.group(1))


GOLDEN = Path(__file__).resolve().parents[1] / "docs/concepts/next-gen-ui/golden"


# Loads engine.js and paths.js in a sandbox as golden/check.cjs does, and prints what the test reads:
# the paths, the engine's vocabulary and glyph names, each path's budget terms, and each path's
# blueprint for its suggested answers and for every single other answer.
_DUMP = r"""
const fs = require("fs"), path = require("path"), vm = require("vm");
const dir = process.argv[1];
const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
for (const f of ["engine.js", "paths.js"]) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), ctx);
const E = ctx.W.goldenEngine, G = ctx.W.golden;
const ids = bp => [...bp.sources, ...bp.tiles, ...bp.outputs].map(x => x.id);
const cases = p => {
  const rec = E.recs(p), out = [{ answers: rec, parts: ids(E.evaluate(p, rec)) }];
  for (const q of p.questions) for (const o of q.options) {
    if (o.locked || o.required) continue;
    const r = rec[q.id];
    const one = q.kind !== "multi" ? o.v : r.includes(o.v) ? r.filter(v => v !== o.v) : [...r, o.v];
    const a = { ...rec, [q.id]: one };
    out.push({ answers: a, parts: ids(E.evaluate(p, a)) });
  }
  return out;
};
process.stdout.write(JSON.stringify({
  paths: G.paths,
  vocab: E.vocab,
  glyphs: Object.keys(E.glyphs),
  terms: G.paths.map(p => E.terms(p.profile)),
  cases: G.paths.map(cases),
}));
"""


@cache
def golden() -> dict[str, Any]:
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not installed; the repo's gates need it (scripts/check.mjs)")
    run = [node, "-e", _DUMP, str(GOLDEN)]
    out = subprocess.run(run, capture_output=True, text=True, encoding="utf-8", check=True, timeout=60)
    data: dict[str, Any] = json.loads(out.stdout)
    return data


_ROLES = (("source", "sources"), ("tile", "tiles"), ("output", "outputs"))


_OPS = ("is", "has", "not")


_TERM = {"parties, up to 2": "parties"}


def _conditions(when: Any) -> list[Condition]:
    out: list[Condition] = []
    for c in when if isinstance(when, list) else [when]:
        (op,) = [k for k in _OPS if k in c]
        assert set(c) == {"q", op}, c
        out.append({"question": c["q"], "op": op, "value": c[op]})
    return out


def _option(o: dict[str, Any]) -> QuestionOption:
    option: QuestionOption = {"value": o["v"], "label": o["label"]}
    for key in ("adds", "drops", "required", "locked"):
        if key in o:
            option[key] = o[key]
    return option


def _question(q: dict[str, Any]) -> Question:
    question: Question = {
        "id": q["id"],
        "module": q["module"],
        "kind": q["kind"],
        "ask": q["q"],
        "why": q["why"],
        "suggest": q["rec"] if q["kind"] == "multi" else [q["rec"]],
        "because": q["because"],
        "options": [_option(o) for o in q["options"]],
    }
    for key in ("statement", "ends"):
        if key in q:
            question[key] = q[key]
    return question


def to_plan(p: dict[str, Any], terms: list[list[Any]]) -> BuildUpPlan:
    parts: list[PlanPart] = []
    for role, key in _ROLES:
        for it in p["blueprint"][key]:
            part: PlanPart = {"id": it["id"], "role": role, "label": it["label"]}
            for field in ("kind", "glyph", "gate"):
                if field in it:
                    part[field] = it[field]
            if "when" in it:
                part["when"] = _conditions(it["when"])
            parts.append(part)
    profile = dict(p["profile"], recurrence=p["profile"]["recurrence"].replace("-", "_"))
    named = [{"term": _TERM.get(name, name), "value": value} for name, value in terms]
    raw = sum(t["value"] for t in named)
    ceiling = max(contracts.BUDGET_MIN, min(contracts.BUDGET_MAX, raw))
    return {
        "title": p["title"],
        "request": p["request"],
        "domain": p["domain"],
        "profile": profile,
        "budget": {"ceiling": ceiling, "raw": raw, "terms": named},
        "intake": p["intake"],
        "archetype": p["archetype"],
        "questions": [_question(q) for q in p["questions"]],
        "parts": parts,
        "gates": p["gates"],
        "locks": p["locks"],
        "develop": p["develop"],
        "done": p["done"],
        "example": {"n": p["n"], "id": p["id"], "persona": p["persona"], "basis": p["basis"]},
    }


def plans() -> list[BuildUpPlan]:
    g = golden()
    return [to_plan(p, t) for p, t in zip(g["paths"], g["terms"], strict=True)]
