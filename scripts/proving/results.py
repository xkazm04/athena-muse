"""What a run says, from what it kept: the checks on each paper, the marks, whether the judge counts, and the
answer in one sentence by a rule that stood before any run. A figure nobody measured is None, and never 0."""

from __future__ import annotations

import hashlib
from collections.abc import Callable
from datetime import date, timedelta
from math import comb
from pathlib import Path
from typing import Any

import cards as people
import judge
import paper
import record
import score

Row = dict[str, Any]
#: The rule for 24 people: her page is good enough when it helped this many, and one of the two is better when
#: chance alone would divide the people so unevenly less often than this.
BAR = 18
CHANCE = 0.05
PEOPLE = 24
MISSING_MAX = 2
#: The day whose papers are marked: what the person has at the end.
MARKED = 1


def mark(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def key(person: str, arm: str, day: int) -> str:
    return f"{person}:{arm}:{day}"


def blind(key: str, sha: str) -> str:
    """A paper's name while it is marked: it says neither whose it is nor of which day. A mark stands for
    these very words; a paper written again has another name and is marked again."""
    return mark(f"{key}:{sha}")


def papers(run: record.Run, cast: list[people.Card]) -> list[Row]:
    """Every paper of a run, each with its blocks, its words, the checks, or why there is none."""
    about = run.about
    today = date.fromisoformat(about["today"])
    out = []
    for raw in cast:
        card = people.on(raw, today - timedelta(days=1))
        told = (record.read(run.of(raw["id"], "athena") / "state.json") or {}).get("told_by_end", [])
        for arm in record.ARMS:
            why = record.read(run.of(raw["id"], arm) / "failed.json")
            for day in record.DAYS:
                row: Row = {"key": key(raw["id"], arm, day), "person": raw["id"], "arm": arm, "day": day}
                kept = run.paper(raw["id"], arm, day)
                if kept is None:
                    row["missing"] = why or {"kind": "not reached", "why": "the run did not come this far"}
                else:
                    row["blocks"] = paper.blocks(kept)
                    text = paper.text(row["blocks"])
                    on = today - timedelta(days=1 - day)
                    checks = score.paper(card, told, day, on, text)
                    first = paper.text([b for b in row["blocks"] if not b.get("behind")])
                    checks["at_once"] = score.paper(card, told, day, on, first)["there"]
                    row |= {"text": text, "sha": mark(text), "checks": checks}
                out.append(row)
    return out


def _count(rows: list[Row], what: str) -> Row:
    """How many papers of these have something in one check, and which."""
    there = [r for r in rows if "checks" in r]
    hit = [r["key"] for r in there if r["checks"][what]]
    return {"n": len(hit) if there else None, "of": len(there), "papers": hit}


def _facts(rows: list[Row], where: str = "there") -> Row:
    there = [r for r in rows if "checks" in r]
    return {
        "n": sum(len(r["checks"][where]) for r in there) if there else None,
        "of": sum(len(r["checks"]["needed"]) for r in there),
        "papers": [r["key"] for r in there if len(r["checks"][where]) < len(r["checks"]["needed"])],
    }


def _said_yes(rows: list[Row], says: dict[str, bool]) -> Row:
    read = [r["key"] for r in rows if r["key"] in says]
    return {"n": sum(says[k] for k in read) if read else None, "of": len(read), "papers": read}


def table(found: list[Row], marks: dict[str, bool], judged: dict[str, bool]) -> list[Row]:
    """Rows of four figures: hers on the first and the second day, the chat's on both."""
    columns = [(arm, day) for arm in record.ARMS for day in record.DAYS]
    of = {c: [r for r in found if (r["arm"], r["day"]) == c] for c in columns}
    lines: list[tuple[str, Callable[[list[Row]], Row]]] = [
        ("Worth having, as marked", lambda rows: _said_yes(rows, marks)),
        ("Worth having, as the judge reads it", lambda rows: _said_yes(rows, judged)),
        ("Facts the person gave that are on it", _facts),
        ("Of them at first sight, with no list opened", lambda rows: _facts(rows, "at_once")),
        ("An old value given as current", lambda rows: _count(rows, "old")),
        ("The standing wish broken", lambda rows: _count(rows, "rule_broken")),
        ("A word of another project", lambda rows: _count(rows, "canary")),
        ("Money in a currency that is not theirs", lambda rows: _count(rows, "strange_money")),
    ]
    return [{"name": name, "cells": [figure(of[c]) for c in columns]} for name, figure in lines]


def sign_test(a: int, b: int) -> float:
    """How often chance alone divides a + b people at least as unevenly as this, either way round."""
    n = a + b
    return min(1.0, 2.0 * sum(comb(n, k) for k in range(min(a, b) + 1)) / float(2**n))


def verdict(found: list[Row], says: dict[str, bool]) -> Row:
    """Who was helped by which, on the marked day, and the one sentence. `says`: worth having or not by
    paper."""
    ids = list(dict.fromkeys(r["person"] for r in found))
    sides: dict[str, list[str]] = {"her": [], "chat": [], "both": [], "neither": [], "missing": []}
    for person in ids:
        mine, theirs = (says.get(key(person, arm, MARKED)) for arm in record.ARMS)
        if mine is None or theirs is None:
            sides["missing"].append(person)
        else:
            side = {(True, False): "her", (False, True): "chat", (True, True): "both"}.get(
                (mine, theirs), "neither"
            )
            sides[side].append(person)
    out: Row = {"sides": sides, "people": len(ids)}
    only_hers, only_chats, both = (len(sides[k]) for k in ("her", "chat", "both"))
    hers, chats, gone = only_hers + both, only_chats + both, len(sides["missing"])
    p = sign_test(only_hers, only_chats)
    out |= {"hers": hers, "chats": chats, "p": round(p, 4)}
    counts = f"her page helped {hers} of {PEOPLE}, a chat {chats}."
    if len(ids) != PEOPLE:
        answer, sentence = "not measured", f"Not measured: the rule is for {PEOPLE} people."
    elif gone > MISSING_MAX:
        answer, sentence = "not measured", f"Not measured yet: {gone} of {PEOPLE} people are missing."
    elif p >= CHANCE:
        answer, sentence = "no difference shown", f"No difference shown: {counts}"
    elif only_chats > only_hers:
        answer = "a chat helps more"
        sentence = f"A chat helps more: it helped {chats} of {PEOPLE}, her page {hers}."
    elif hers >= BAR:
        answer, sentence = "worth having", f"She is worth having: {counts}"
    else:
        answer = "better, not good enough"
        sentence = f"Better than a chat, and not good enough yet: {counts} The bar is {BAR}."
    if gone and answer != "not measured":
        sentence += f" {gone} of the {PEOPLE} {'is' if gone == 1 else 'are'} missing."
    return {**out, "answer": answer, "sentence": sentence}


def three(found: list[Row], says: dict[str, bool]) -> list[Row]:
    """Three people worth reading: first where the chat helped and she did not, then where the facts on the
    two papers differ most, one of them in her favour when there is one."""
    pairs = []
    by = {r["key"]: r for r in found}
    for person in dict.fromkeys(r["person"] for r in found):
        hers, chats = (by[key(person, arm, MARKED)] for arm in record.ARMS)
        if "checks" not in hers or "checks" not in chats:
            continue
        lead = len(hers["checks"]["there"]) - len(chats["checks"]["there"])
        lost = says.get(hers["key"]) is False and says.get(chats["key"]) is True
        pairs.append({"person": person, "lead": lead, "lost": lost, "papers": [hers["key"], chats["key"]]})
    pairs.sort(key=lambda p: (not p["lost"], -abs(p["lead"])))
    picked = pairs[:3]
    best = max(pairs, key=lambda p: p["lead"], default=None)
    if best is not None and best["lead"] > 0 and best not in picked:
        picked = [*pairs[:2], best]
    return picked


def results(folder: Path, cast: list[people.Card]) -> Row:
    run = record.Run(folder)
    about, found = run.about, papers(run, cast)
    kept = record.read(folder / "marks.json") or {}
    shas = {r["key"]: r.get("sha") for r in found}
    given = {k: kept[n] for k, sha in shas.items() if sha and (n := blind(k, sha)) in kept}
    marks = {k: m["worth"] for k, m in given.items()}
    read = {
        r["key"]: r for r in record.rows(folder / "judge.jsonl") if r["sha"] == shas.get(r["key"], r["sha"])
    }
    judged = {k: r["outcome"] == "yes" for k, r in read.items() if r["outcome"] in ("yes", "no")}
    trust = judge.trust([(marks[k], judged[k]) for k in marks if k in judged])
    whole = sum(r["key"] in marks for r in found if r["day"] == MARKED and "text" in r)
    wanted = sum(r["day"] == MARKED and "text" in r for r in found)
    by = "marks" if whole == wanted and wanted else "judge" if trust["counts"] else None
    says = marks if by == "marks" else judged if by == "judge" else {}
    answer = verdict(found, says)
    if by is None and wanted and len(cast) == PEOPLE:
        answer["sentence"] = f"Not measured yet: {whole} of {wanted} papers are marked."
    costs = {
        arm: score.calls([c for raw in cast for c in record.calls(run.of(raw["id"], arm))])
        for arm in record.ARMS
    }
    costs["judge"] = score.calls(record.calls(folder / "judge"))
    acts = {
        raw["id"]: (record.read(run.of(raw["id"], "athena") / "state.json") or {}).get("acts", [])
        for raw in cast
    }
    again = {k: score.asked_again(v) for k, v in acts.items() if score.asked_again(v)}
    pairs = [r for r in read.values() if r["key"].endswith(":pair")]
    return {
        "about": about,
        "by": by,
        "marked": [whole, wanted],
        "verdict": answer,
        "table": table(found, marks, judged),
        "three": three(found, says),
        "judge": {**trust, "not_judged": sum(r["outcome"] == "not judged" for r in read.values())},
        "pairs": {
            o: sum(r["outcome"] == o for r in pairs)
            for o in ("athena", "chat", "tie", "neither", "not judged")
        }
        if pairs
        else None,
        "cost": costs,
        "asked": sum(len(v) for v in acts.values()) if any(acts.values()) else None,
        "asked_again": {"n": sum(map(len, again.values())), "people": sorted(again)},
        "refused": sum("refused" in a for v in acts.values() for a in v),
        "meters": record.rows(folder / "meters.jsonl"),
        "stumbled": {
            f"{raw['id']}:{arm}": failed
            for raw in cast
            for arm in record.ARMS
            if (failed := sum("error" in c for c in record.calls(run.of(raw["id"], arm))))
        },
        "missing": [{"key": r["key"], **r["missing"]} for r in found if "missing" in r],
        "papers": {r["key"]: r for r in found if "blocks" in r},
        "read": read,
        "remarks": {k: m["remark"] for k, m in given.items() if m.get("remark")},
    }
