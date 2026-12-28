"""How long all figures of a large project take, in the daemon and in the page's own file under node.

    uv run python scripts/own_speed.py [runs]

There is no real project of that size, so one is put together out of kept ones of invented people
(`tests/pages/cases`): their kinds, rules and lists side by side until there are 40 figures, and their
records copied, each copy linked within itself, until there are 5,000. Prints the median and the quickest of
the runs (21 when none are named); say beside a number how busy the computer was."""

from __future__ import annotations

import json
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from shutil import which
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from athena.own import rules  # noqa: E402

FIGURES, RECORDS = 40, 5_000
TOGETHER = (
    ("tenants.s5", "bikes.s5", "gym.s5", "exam.s5", "knee.s5"),
    ("table.s4", "flat.s5", "birds.s5", "nurse.s4", "letter.s4"),
    ("gym.t1", "mum.w1", "exam.t1", "campaign.s4", "japanese.s4"),
)
PAGE = """
import { readFileSync } from "node:fs";
await import(process.argv[1]);
const { figures } = globalThis.athenaRules, runs = Number(process.argv[3]);
for (const c of JSON.parse(readFileSync(process.argv[2], "utf8"))) {
  const took = [];
  for (let n = 0; n < runs; n++) {
    const began = performance.now();
    figures(c.stand, c.records, c.today);
    took.push(performance.now() - began);
  }
  took.sort((a, b) => a - b);
  console.log(took[runs >> 1].toFixed(1), took[0].toFixed(1));
}
"""


def _apart(p: str, own: dict[str, Any]) -> dict[str, Any]:
    """The set with `p` before every key of its own, so that two can stand side by side."""
    kinds = {k["key"]: {f["key"] for f in k["fields"]} for k in own["kinds"] if "key" in k}

    def path(kind: Any, x: Any) -> Any:
        head, dot, rest = str(x).partition(".")
        return p + head + dot + rest if dot and head == kind and head not in kinds.get(kind, ()) else x

    def rule(x: Any, kind: Any = None) -> Any:
        if isinstance(x, list):
            return [rule(y, kind) for y in x]
        if isinstance(x, str):
            return p + x
        if not isinstance(x, dict):
            return x
        of, out = x.get("count") or x.get("sum") or x.get("from") or kind, {}
        for k, v in x.items():
            if k in ("count", "sum", "from", "value", "told", "list", "first", "figure"):
                out[k] = p + v if isinstance(v, str) else v
            elif k in ("own", "falls"):
                out[k] = p + v
            elif k in ("field", "each", "take") or (k == "on" and "field" not in x):
                out[k] = path(of, v)
            elif k == "of":
                out[k] = [path(of, y) for y in v] if isinstance(v, list) else path(of, v)
            elif k == "on":
                out[k] = p + v
            elif k in ("where", "any"):
                out[k] = [rule(y, of) for y in v]
            elif k in (*rules.OPS, "since", "days_to", "later", "by", "before", "after", "falls_on"):
                day = k in ("before", "after", "falls_on") and isinstance(v, str)
                out[k] = v if day or isinstance(v, int | float) else rule(v)
            else:
                out[k] = v
        return out

    def listed(x: dict[str, Any]) -> dict[str, Any]:
        out = {**x, "key": p + x["key"]}
        if x.get("days"):
            out["unless"] = [
                {**u, "on": p + u["on"], "where": rule(u.get("where") or [], u["on"].split(".")[0])}
                for u in x["unless"]
            ]
            return out
        ways = x.get("order") or []
        ways = [{"by": o} if isinstance(o, str) else o for o in (ways if isinstance(ways, list) else [ways])]
        order = [{**o, "by": path(x["kind"], o["by"])} for o in ways]
        return {**out, "kind": p + x["kind"], "where": rule(x.get("where") or [], x["kind"]), "order": order}

    return {
        "kinds": [
            {
                **k,
                "key": p + k["key"],
                "fields": [{**f, **({"kind": p + f["kind"]} if f.get("kind") else {})} for f in k["fields"]],
            }
            for k in own["kinds"]
            if "key" in k
        ],
        "values": [{**v, "key": p + v["key"]} for v in own.get("values") or []],
        "figures": [{**f, "key": p + f["key"], "rule": rule(f["rule"])} for f in own.get("figures") or []],
        "lists": [listed(x) for x in own.get("lists") or []],
    }


def large(names: tuple[str, ...]) -> dict[str, Any]:
    own: dict[str, list[Any]] = {"kinds": [], "values": [], "figures": [], "lists": []}
    values: list[Any] = []
    several: list[tuple[str, list[Any], dict[str, Any]]] = []
    for n, name in enumerate(names):
        case = json.loads((ROOT / f"tests/pages/cases/{name}.json").read_text(encoding="utf-8"))
        p, today = f"p{n}_", case["today"]
        part = _apart(p, case["stand"])
        for k in own:
            own[k] += part[k]
        links = {
            k["key"]: {f["key"] for f in k["fields"] if f["type"] in ("link", "links")} for k in part["kinds"]
        }
        values += [{**r, "key": p + r["key"]} for r in case["records"] if r["kind"] == "value"]
        several.append((p, [r for r in case["records"] if r["kind"] != "value"], links))
    own["figures"] = own["figures"][:FIGURES]
    records, copy = values, 0
    while len(records) < RECORDS:
        for p, rows, links in several:
            for r in rows:
                kind = p + r["kind"]
                one = {**r, "kind": kind, "key": f"{r['key']}~{copy}"}
                for f in links.get(kind, ()):
                    if one.get(f):
                        v = one[f]
                        one[f] = [f"{x}~{copy}" for x in v] if isinstance(v, list) else f"{v}~{copy}"
                records.append(one)
        copy += 1
    return {"stand": own, "records": records[:RECORDS], "today": today}


def main() -> None:
    runs = int(sys.argv[1]) if len(sys.argv) > 1 else 21
    cases = [large(names) for names in TOGETHER]
    for n, c in enumerate(cases):
        took = []
        for _ in range(runs):
            began = time.perf_counter()
            made = rules.figures(c["stand"], c["records"], c["today"])
            took.append((time.perf_counter() - began) * 1000)
        assert not [f for f in made.values() if "error" in f], "a rule was not carried over"
        sizes = f"{len(c['stand']['figures'])} figures, {len(made)} numbers, {len(c['records'])} records"
        print(f"daemon {n + 1} ({sizes}): median {statistics.median(took):.1f} ms, quickest {min(took):.1f}")
    node = which("node")
    if node is None:
        return
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "cases.json"
        file.write_text(json.dumps(cases), encoding="utf-8")
        page = (ROOT / "src/athena/pages/frame/rules.js").as_uri()
        args = [node, "--input-type=module", "-e", PAGE, page, str(file), str(runs)]
        out = subprocess.run(args, capture_output=True, text=True, check=True).stdout.splitlines()
    for n, line in enumerate(out):
        middle, quickest = line.split()
        print(f"page {n + 1}: median {middle} ms, quickest {quickest}")


if __name__ == "__main__":
    main()
