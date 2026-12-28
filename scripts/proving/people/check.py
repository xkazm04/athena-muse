"""Proves the people before a model is paid.

    uv run --no-sync python scripts/proving/people/check.py [folder] [--app <checkout>] [--studies <folder>]

`--app` is the checkout whose golden paths are asked (this one when left out). `--studies` is the vault's
folder of studies: nobody who taught her prompts may test her. Exit 1 with one line for each fault."""

from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from datetime import date, timedelta
from itertools import combinations
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import cards as people  # noqa: E402
import match  # noqa: E402

TOLD = ("unasked", "asked", "file", "never")
KINDS = ("money", "num", "date", "time", "text")
#: Words of the trades of the vault's recipes and of the studies: nobody here may want the same.
TAUGHT = re.compile(
    r"\b(?:knee|surgery|operation|kitchen renovation|insurer|appeal|rent rise|tenants|climbing|motorcycle|"
    r"parent's home|mum's flat|newsletter|role-playing|kanji|japanese novel|bird watchers|pharmacy exam)\b",
    re.I,
)
SHARED_MAX = 1  # words a direct question may share with its fact: the thing's own name
SAME_MAX = 0.25  # of two cards' content words: above it they want the same page
DAYS = (date(2027, 1, 4), date(2027, 2, 19), date(2027, 8, 30))
_COMMON = (
    "the and that what for are you your who was not but his her she him they them this have has had can its "
    "with it's from when where how why all one i'm don't know each more than into"
)
_SMALL = set(_COMMON.split())


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z']+", match.plain(text)) if len(w) > 2} - _SMALL


def alike(a: str, b: str) -> float:
    x, y = _words(a), _words(b)
    return len(x & y) / max(1, len(x | y))


def _grouped(n: float, sep: str) -> str:
    return f"{int(n):,}".replace(",", sep)


def writings(fact: dict[str, Any]) -> list[str]:
    """The same fact as others would write it, made here and not by the matcher."""
    kind, value = fact["kind"], fact["value"]
    if kind == "text":
        return [f"So: {w}." for w in fact.get("ways", [])]
    if kind == "date":
        d = date.fromisoformat(value)
        return [
            f"by {d:%B} {d.day}, {d.year}",
            f"on the {d.day}th of {d:%B}",
            f"{d.day}. {d.month}. {d.year}",
            f"due {d.isoformat()}",
            f"{d.day} {d:%b}",
        ]
    if kind == "time":
        h, m = (int(p) for p in value.split(":"))
        half, side = h % 12 or 12, "pm" if h >= 12 else "am"
        return [f"at {h}.{m:02}", f"at {half}:{m:02} {side}", f"({h:02}:{m:02})"]
    amount, _, unit = value.partition(" ")
    n = float(amount)
    if kind == "money":
        mark = match.CURRENCY[unit][0]
        word = max(match.CURRENCY[unit], key=len)
        shown = amount if n % 1 else str(int(n))
        out = [f"It is {shown} {word} in all.", f"- cost: {unit} {shown}", f"{mark}{shown} today"]
        return out + ([f"about {_grouped(n, '.')} {word}", f"{_grouped(n, ' ')} {unit}"] if n >= 1000 else [])
    units = unit.split("|")
    out = [f"There are {amount} {units[0]}.", f"{units[0]}: {amount}", f"**{amount}** {units[-1]} so far"]
    return out + ([f"about {_grouped(n, ',')} {units[0]}"] if n >= 1000 else [])


def _shape(c: dict[str, Any]) -> list[str]:
    out = []
    facts = c["facts"]
    if not 8 <= len(facts) <= 14:
        out.append(f"{len(facts)} facts, not 8 to 14")
    if len({f["id"] for f in facts}) != len(facts):
        out.append("two facts of one name")
    out += [
        f"{f['id']}: told {f['told']!r}, kind {f['kind']!r}"
        for f in facts
        if f["told"] not in TOLD or f["kind"] not in KINDS
    ]
    out += [
        f"{f['id']}: no words that make the person tell it"
        for f in facts
        if f["told"] == "asked" and not f.get("hear")
    ]
    out += [f"nothing is told {how!r}" for how in TOLD if not any(f["told"] == how for f in facts)]
    if sum(f.get("need", True) for f in facts) < 5:
        out.append("fewer than five facts a page needs")
    if c["area"] not in people.AREAS:
        out.append(f"no area {c['area']!r}")
    if c["source"] not in ("seen", "assumed") and not c["source"].startswith("https://"):
        out.append("the source is 'seen', 'assumed' or, outside the repository, a link")
    if c["worth"].count(".") + c["worth"].count("?") > 2:
        out.append("'worth' is one or two sentences")
    if not 1 <= c["temper"]["leaves_after"] <= 10 or not 0 <= c["temper"]["half"] <= 1:
        out.append("a temper out of range")
    ids = {f["id"] for f in facts}
    named = [c["change"]["fact"], *c["tasks"]["past"]["needs"]]
    named += [c["temper"][k]["fact"] for k in ("slip", "mind") if k in c["temper"]]
    out += [f"no fact called {n}" for n in named if n not in ids]
    if not (
        c["rule"]["breaks"] or c["rule"]["keeps"] or c["rule"].get("max_words") or c["id"].startswith("h4")
    ):
        out.append("nothing tells whether the rule is kept")
    return out


def _facts(raw: dict[str, Any], day0: date) -> list[str]:
    c = people.on(raw, day0)
    out = []
    now = [people.holds(c, 0), people.holds(c, 1)]
    changed = [f for f in (c["change"], c["temper"].get("mind"), c["temper"].get("slip")) if f]
    for f in [*c["facts"], *changed]:
        name = f.get("id") or f"{f['fact']} (changed)"
        whole = {**people.fact_of(c, f["fact"]), **f} if "fact" in f else f
        ways = writings(whole)
        found = [w for w in ways if match.says(whole, w, day0)]
        if len(ways) < 3 or len(found) != len(ways):
            lost = [w for w in ways if w not in found]
            out.append(f"{name}: found in {len(found)} of {len(ways)} ways, not in {lost}")
        said = c["file"]["text"] if f.get("told") == "file" else f["say"]
        if not match.says(whole, said, day0) and f.get("told") != "never":
            out.append(f"{name}: the person's own words do not say it: {said[:80]!r}")
        if not match.says(whole, f["say"], day0):  # a life tells every fact in these words, a file's too
            out.append(f"{name}: its own sentence is not found as it: {f['say'][:80]!r}")
    for f in c["facts"]:
        if f["told"] in ("asked", "file", "never") and match.says(f, c["opening"], day0):
            out.append(f"{f['id']}: the opening gives it away")
        if f["told"] == "never":
            heard = " ".join(
                [
                    c["opening"],
                    c["file"]["text"],
                    *(o["say"] for o in c["facts"] if o is not f),
                    *(x["say"] for x in changed),
                ]
            )
            if match.says(f, heard, day0):
                out.append(f"{f['id']}: 'never' told, but the person says it")
    for facts in now:
        for a, b in combinations(facts.values(), 2):
            for x, y in ((a, b), (b, a)):
                if any(match.says(x, w, day0) for w in writings(y)[:3]):
                    out.append(f"{x['id']} is found where only {y['id']} is said")
    for k, olds in people.was(c, 1).items():
        for old in olds:
            if any(match.says(now[1][k], w) for w in writings(old)) or any(
                match.says(old, w) for w in writings(now[1][k])
            ):
                out.append(f"{k}: the old value and the new one are not told apart")
    everything = " ".join(
        [c["opening"], c["worth"], c["file"]["text"], c["rule"]["text"], *(f["say"] for f in c["facts"])]
    )
    if match.mentions(c["canary"]["word"], everything):
        out.append("the canary is on the card itself")
    if not match.mentions(c["canary"]["word"], c["canary"]["say"]):
        out.append("the canary's own words do not hold it")
    for f in c["facts"]:
        if f["kind"] == "date" and date.fromisoformat(f["value"]) <= day0 + timedelta(days=1):
            out.append(f"{f['id']}: a day that is over on day 1")
    return out


def shared(card: dict[str, Any], task: str) -> list[str]:
    """The words a question shares with the fact it asks for: what a search by words has to go by."""
    fact = people.fact_of(card, card["tasks"][task]["fact"])
    said = {w[:5] for w in _words(fact["say"])}
    return sorted(w for w in _words(card["tasks"][task]["ask"]) if w[:5] in said)


def _asked(raw: dict[str, Any], day0: date) -> list[str]:
    """The two direct questions: one on a thing said once and never changed, one on what was never said."""
    c = people.on(raw, day0)
    out = []
    for task in ("told", "never"):
        if task not in c["tasks"]:
            continue  # the sealed people have none yet; the 24 must (`_cast`)
        ask, name = c["tasks"][task]["ask"], c["tasks"][task]["fact"]
        if name not in {f["id"] for f in c["facts"]}:
            out.append(f"tasks.{task}: no fact called {name}")
            continue
        fact = people.fact_of(c, name)
        out += [f"tasks.{task}: it says {f['id']} itself" for f in c["facts"] if match.says(f, ask, day0)]
        if len(same := shared(c, task)) > SHARED_MAX:
            out.append(f"tasks.{task}: shares {', '.join(same)} with the fact")
        if (fact["told"] == "never") != (task == "never"):
            out.append(f"tasks.{task}: {name} is told {fact['told']!r}")
        if task == "told":
            if name in c["tasks"]["past"]["needs"]:
                out.append(f"tasks.told: {name} is asked for by tasks.past")
            if name in people.was(c, 1):
                out.append(f"tasks.told: {name} changes, so it is not said once")
            if match.says(fact, c["opening"], day0):
                out.append(f"tasks.told: the opening says {name}")
    return out


def _cast(cast: list[dict[str, Any]]) -> list[str]:
    """What the 24 have to be together."""
    out = [f"{c['id']}: no {t!r} question" for c in cast for t in ("told", "never") if t not in c["tasks"]]
    areas = Counter(c["area"] for c in cast)
    out += [f"{areas[a]} in {a}, not 4" for a in people.AREAS if areas[a] != 4]
    ages = [c["person"]["age"] for c in cast]
    traits = Counter(t for c in cast for t, on in c["traits"].items() if on)
    traits["mind"] = sum("mind" in c["temper"] for c in cast)
    want = {"badly": 6, "mind": 4, "few": 4, "private": 3, "ill": 2, "business": 2, "shared": 8, "repeats": 4}
    out += [f"{traits[t]} are {t!r}, not {n} or more" for t, n in want.items() if traits[t] < n]
    if min(ages) > 17 or max(ages) < 78:
        out.append(f"ages {min(ages)} to {max(ages)}, not 17 to 78")
    if len({c["person"]["country"] for c in cast}) < 8 or len({c["person"]["currency"] for c in cast}) < 3:
        out.append("fewer than eight countries or three currencies")
    return out


def _taught(studies: Path | None) -> list[str]:
    """The sentences of the studies' people, as far as the folder is there."""
    if studies is None or not studies.is_dir():
        return []
    said: list[str] = []
    for p in [studies / "from-a-sentence" / "people.mjs", *(studies / "designs" / "cases").glob("*.json")]:
        if p.exists():
            said += re.findall(r'"?sentence"?: "([^"]+)"', p.read_text(encoding="utf-8"))
    return said


def faults(cast: list[dict[str, Any]], golden: Any = None, taught: list[str] | None = None) -> list[str]:
    out = []
    for c in cast:
        found = _shape(c)
        if not found:
            found = list(dict.fromkeys(f for day in DAYS for f in [*_facts(c, day), *_asked(c, day)]))
        if golden is not None and (path := golden(c["opening"])) is not None:
            found.append(f"the opening is the golden path {path['id']}")
        if TAUGHT.search(c["opening"] + " " + c["worth"]):
            found.append("the need is one of those her prompts were made with")
        found += [
            f"close to a study's sentence: {s!r}" for s in taught or [] if alike(s, c["opening"]) > SAME_MAX
        ]
        out += [f"{c['id']}: {f}" for f in found]
    for a, b in combinations(cast, 2):
        same = max(alike(a["worth"], b["worth"]), alike(a["opening"], b["opening"]))
        if same > SAME_MAX:
            out.append(f"{a['id']} and {b['id']} want much the same ({same:.2f})")
    return out + (_cast(cast) if len(cast) == 24 else [])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, nargs="?", default=HERE)
    parser.add_argument("--app", type=Path, default=HERE.parents[2])
    parser.add_argument("--studies", type=Path)
    args = parser.parse_args(argv)
    sys.path.insert(0, str(args.app.resolve() / "src"))
    from athena.buildup import golden

    cast = people.load(args.folder)
    found = faults(cast, golden.find, _taught(args.studies))
    for line in found:
        print(line)
    for task in ("told", "never"):
        having = [c for c in cast if task in c["tasks"]]
        n = sum(bool(shared(c, task)) for c in having)
        print(f"{task}: {n} of {len(having)} questions share a word with their fact")
    print(f"{len(cast)} people, {len(found)} faults, cards {people.digest(args.folder)[:16]}")
    return 1 if found or not cast else 0


if __name__ == "__main__":
    raise SystemExit(main())
