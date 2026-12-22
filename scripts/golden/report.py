"""The golden report: every walk's run.json read back into one table (report.md) and one file
(report.json), with what failed and the measures summed. Not reached is `null` and reads "-", never 0.

    python scripts/golden/report.py <folder>
"""

# ruff: noqa: E501 (page scripts, prompts and report lines read better whole)

from __future__ import annotations

import json
import statistics
import sys
from pathlib import Path
from typing import Any

SMALL = "1280x720"


def runs(out: Path) -> list[dict[str, Any]]:
    found = []
    for f in sorted(out.glob("*/run.json")):
        rec = json.loads(f.read_text(encoding="utf-8"))
        rec["folder"] = f.parent.name
        found.append(rec)
    return sorted(found, key=lambda r: r["n"])


def _yes(v: Any) -> str:
    return "-" if v is None else ("yes" if v else "**no**")


def _n(v: Any) -> str:
    return "-" if v is None else str(v)


def screen_faults(rec: dict[str, Any]) -> dict[str, Any]:
    """Small text, cut text and text outside the window, over every screen of the walk; and whether the
    workspace's parts fit the stage at 1280 x 720."""
    small, cut, outside = set(), set(), set()
    for name, s in rec.get("screens", {}).items():
        for x in s.get("small", []):
            small.add(f"{x['at']} {x['px']}px “{x['text']}”")
        for x in s.get("cut", []):
            cut.add(f"{name.split('@')[0]}: {x['at']} {x['how']} “{x['text']}”")
        for x in s.get("outside", []):
            outside.add(f"{name.split('@')[0]}: {x['at']} “{x['text']}”")
    use_small = rec.get("screens", {}).get(f"use@{SMALL}", {})
    return {
        "small": sorted(small),
        "cut": sorted(cut),
        "outside": sorted(outside),
        "fits_1280": None if not use_small else not use_small.get("stage_scrolls"),
        "use_panels_1280": len(use_small.get("panels", [])) if use_small else None,
    }


def failures(rec: dict[str, Any], faults: dict[str, Any]) -> list[str]:
    out = []
    if rec["blocker"]:
        out.append(f"blocked: {rec['blocker']}")
    if rec["intake"]["ok"] is False:
        out.append(f"intake {rec['intake']['got']} (want {rec['intake']['want']})")
    if rec["archetype"]["ok"] is False:
        out.append(f"archetype {rec['archetype']['got']} (want {rec['archetype']['want']})")
    if rec["asked"] is not None and rec["asked"] > rec["budget"]:
        out.append(f"asked {rec['asked']} over a budget of {rec['budget']}")
    if rec["panels"]["ok"] is False:
        out.append(
            f"Use lacks {len(rec['panels']['missing'])} of {len(rec['panels']['want'])} blueprint panels"
        )
    if rec["develop"]["ok"] is False:
        out.append(f"Develop suggests {rec['develop']['suggested']} (want {rec['develop']['want']})")
    if rec["turn"]["ok"] is False:
        out.append("the turn failed")
    if rec["console_errors"]:
        out.append(f"{len(rec['console_errors'])} console errors")
    if rec["beyond_loopback"]:
        out.append(f"{len(rec['beyond_loopback'])} requests beyond loopback")
    if faults["small"]:
        out.append(f"{len(faults['small'])} texts under 12 px")
    if faults["cut"]:
        out.append(f"{len(faults['cut'])} texts cut")
    if faults["outside"]:
        out.append(f"{len(faults['outside'])} texts outside the window")
    if faults["fits_1280"] is False:
        out.append("Use scrolls at 1280 x 720")
    return out


def summary(recs: list[dict[str, Any]]) -> dict[str, Any]:
    walked = [r for r in recs if r["asked"] is not None]
    asked = sum(r["asked"] for r in walked)
    budget = sum(r["budget"] for r in walked)
    sketch = [r["t_first_sketch_s"] for r in recs if r["t_first_sketch_s"] is not None]
    over = [r["t_overview_s"] for r in recs if r["t_overview_s"] is not None]
    ways: dict[str, int] = {}
    for r in walked:
        for k, v in r["ways"].items():
            ways[k] = ways.get(k, 0) + v
    return {
        "paths": len(recs),
        "to_the_end": sum(1 for r in recs if r["end"] == "done" and not r["blocker"]),
        "asked": asked,
        "budget": budget,
        "over_budget": sum(1 for r in walked if r["asked"] > r["budget"]),
        "ways": ways,
        "decide_for_me": sum(r["decide_for_me"] or 0 for r in walked),
        "athena_alone": sum(r["athena_alone"] or 0 for r in walked),
        "changed_before_sign": sum(r["changed_before_sign"] for r in recs),
        "signatures": {k: sum(r["signatures"][k] for r in recs) for k in ("held", "declined", "edited")},
        "first_sketch_s": {"median": round(statistics.median(sketch), 2), "max": max(sketch)}
        if sketch
        else None,
        "overview_s": {"median": round(statistics.median(over), 2), "max": max(over)} if over else None,
        "intake_ok": sum(1 for r in recs if r["intake"]["ok"]),
        "archetype_ok": sum(1 for r in recs if r["archetype"]["ok"]),
        "panels_ok": sum(1 for r in recs if r["panels"]["ok"]),
        "develop_ok": sum(1 for r in recs if r["develop"]["ok"]),
        "console_errors": sum(len(r["console_errors"]) for r in recs),
        "beyond_loopback": sum(len(r["beyond_loopback"]) for r in recs),
    }


def write(out: Path) -> dict[str, Any]:
    recs = runs(out)
    meta_file = out / "meta.json"
    meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.exists() else {}
    rows = []
    for r in recs:
        f = screen_faults(r)
        rows.append({"rec": r, "faults": f, "failures": failures(r, f)})
    total = summary(recs)
    (out / "report.json").write_text(
        json.dumps(
            {
                "meta": meta,
                "summary": total,
                "paths": [{**x["rec"], "faults": x["faults"], "failures": x["failures"]} for x in rows],
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    sim = meta.get("engine", "scripted") == "scripted"
    lines = [
        "# Golden paths walked through the app",
        "",
        f"Run {meta.get('started', '?')} · engine **{meta.get('engine', '?')}**"
        + (" (Simulated: the scripted engine replays each path)" if sim else "")
        + f" · persona **{meta.get('persona', '?')}** · app served by vite {meta.get('serve', '?')}.",
        "",
        "Times are measured by the runner's clock on this computer, from the sentence sent to the first "
        "question beside the first sketch, and to the workspace's overview drawn in Use"
        + (
            ", on the scripted engine with a persona that answers at once and waits only for each answer to land."
            if sim
            else "."
        ),
        "The scripted persona's ways of answering follow a fixed policy (scripts/golden/cases.py `way`): "
        "its Decide for me and changed answers measure that policy, not a person."
        if meta.get("persona", "scripted") == "scripted"
        else "",
        "",
        "## Summary",
        "",
        f"- Walked to the end: {total['to_the_end']} of {total['paths']}.",
        f"- Questions asked: {total['asked']} against a combined budget of {total['budget']}; over budget: {total['over_budget']}.",
        f"- Ways: {', '.join(f'{k} {v}' for k, v in sorted(total['ways'].items()))}; Decide for me (incl. the rest): "
        f"{total['decide_for_me']}; Athena alone past the budget: {total['athena_alone']}.",
        f"- Answers changed before signing: {total['changed_before_sign']}; after the workspace was built: "
        + (
            "not asked of the scripted persona."
            if meta.get("persona", "scripted") == "scripted"
            else "see the table."
        ),
        f"- Signatures held {total['signatures']['held']}, declined {total['signatures']['declined']}, edited {total['signatures']['edited']}.",
        f"- To the first sketch: {total['first_sketch_s']} s; to the workspace's overview: {total['overview_s']} s (measured).",
        f"- Intake as the path's: {total['intake_ok']}; archetype: {total['archetype_ok']}; Use's panels the blueprint's: "
        f"{total['panels_ok']}; Develop's suggestion the path's: {total['develop_ok']} (of {total['paths']}).",
        f"- Console errors: {total['console_errors']}; requests beyond loopback: {total['beyond_loopback']}.",
        "- Did Athena understand what you need? "
        + (
            "Waits for the persona model (a real run)."
            if meta.get("persona", "scripted") == "scripted"
            else "See the table."
        ),
        "",
        "## Paths",
        "",
        "| # | Path | Intake | Arch. | Asked / budget | Decide for me | Changed | Sketch s | Overview s | Panels match | Develop | Fits 1280 | <12 px | Cut | Errors | End |",
        "|" + "---|" * 16,
    ]
    for x in rows:
        r, f = x["rec"], x["faults"]
        changed = f"{r['changed_before_sign']} / {_n(r['changed_after_build'])}"
        panels = r["panels"]
        pm = (
            "-"
            if panels["ok"] is None
            else f"{len(panels['want']) - len(panels['missing'])} of {len(panels['want'])}"
        )
        lines.append(
            f"| {r['n']} | {r['id']} | {_yes(r['intake']['ok'])} | {_yes(r['archetype']['ok'])} | "
            f"{_n(r['asked'])} / {r['budget']} | {_n(r['decide_for_me'])} | {changed} | {_n(r['t_first_sketch_s'])} | "
            f"{_n(r['t_overview_s'])} | {pm} | {_n(r['develop']['suggested'])} {_yes(r['develop']['ok'])} | "
            f"{_yes(f['fits_1280'])} | {len(f['small'])} | {len(f['cut'])} | {len(r['console_errors'])} | "
            f"{'**' + r['end'] + '**' if r['blocker'] else r['end']} |"
        )
    lines += ["", "## What failed", ""]
    any_fail = False
    for x in rows:
        if x["failures"]:
            any_fail = True
            lines.append(f"- **{x['rec']['n']} {x['rec']['id']}**: {'; '.join(x['failures'])}.")
    if not any_fail:
        lines.append("Nothing.")
    lines += ["", "## Screen faults by place", ""]
    tally: dict[str, set[int]] = {}
    for x in rows:
        for kind in ("small", "cut", "outside"):
            for item in x["faults"][kind]:
                key = f"{kind}: " + item.split("“")[0].strip()
                tally.setdefault(key, set()).add(x["rec"]["n"])
    for k, v in sorted(tally.items(), key=lambda kv: (-len(kv[1]), kv[0]))[:60]:
        lines.append(f"- {k} · in {len(v)} paths")
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return total


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        raise SystemExit(2)
    print(json.dumps(write(Path(sys.argv[1])), indent=2))
