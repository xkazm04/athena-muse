"""What the daemon computes from a plan and its answers, deterministically (ADR 0080, ADR 0091).

The part rules are the golden engine's (docs/concepts/next-gen-ui/golden/engine.js): a part without
`when` that no option adds is there from the first sketch; one with `when` while every condition holds;
then each chosen option adds and drops, in question order; a locked option changes nothing. On top:

- a question applies while its `when` holds; changing an answer prunes, to a fixed point, the answers
  whose question no longer applies (`prune`);
- an option's `changes` give a part that stays new words, a new size, or a gate;
- links: a source runs into the panels an option adds with it, else the first panel; a panel runs into
  the outputs an option adds with it, else the first output; an output nothing runs into is fed by the
  first panel;
- states: every part is `ghost` until the first answer; then `assumed` when the answer that last put
  or changed it was assumed, `needs_signature` for a gated output, `warm` when what it carries leaves
  this computer, else `set`; once signed `live`, the gated outputs still `needs_signature`;
- previews: what choosing each option (toggling it, for multi) would add, drop and change, and the
  answers it would prune, from the same computation;
- understanding: `12 + 88 x answered / applicable`, an answer weighing 1 when the person gave it (or
  their words, or an earlier round), 0.85 when Athena decided, 0.55 when assumed: the prototype's
  meter, a count of what was settled and by whom, never a model's score.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any, NamedTuple, cast

from athena.buildup import rules
from athena.contracts import (
    AccessGrant,
    AccessSignature,
    Answer,
    AnswerSource,
    AssumedLine,
    Blueprint,
    BlueprintLink,
    BlueprintPart,
    BuildUpChange,
    BuildUpPlan,
    CarryLine,
    Condition,
    DevelopDefault,
    PartChange,
    PartState,
    Picture,
    PlanPart,
    Question,
    QuestionOption,
)

Given = dict[str, list[str]]  # question id -> the option values chosen

#: The prototype's meter (lumen/journey.js `renderMeter`): how much an answer settles, by who gave it.
WEIGHT: dict[AnswerSource, float] = {"you": 1.0, "note": 1.0, "memory": 1.0, "athena": 0.85, "assumed": 0.55}
UNDERSTANDING_FLOOR = 12  # what one sentence alone gives her, in percent

WHEN_WORDS = {"hours": "Within hours", "weeks": "Within a few weeks", "months": "Over the coming months"}


def given_of(answers: Iterable[Answer]) -> Given:
    return {a["question"]: list(a["values"]) for a in answers}


def _holds_one(c: Condition, given: Given) -> bool:
    values = given.get(c["question"], [])
    if not values:
        return False
    return c["value"] not in values if c["op"] == "not" else c["value"] in values


def holds(conditions: list[Condition] | None, given: Given) -> bool:
    """A list holds when every condition does; one on a question not answered does not."""
    return all(_holds_one(c, given) for c in conditions or [])


def applies(question: Question, given: Given) -> bool:
    return holds(question.get("when"), given)


def applicable(plan: BuildUpPlan, given: Given) -> list[Question]:
    return [q for q in plan["questions"] if applies(q, given)]


def develop_of(plan: BuildUpPlan, answers: Iterable[Answer]) -> DevelopDefault:
    """How the project lives on: what the person answered about afterwards decides it, over the plan's
    own reading of the profile."""
    given = given_of(answers)
    for question in applicable(plan, given):
        if question["module"] != "after":
            continue
        for value in given.get(question["id"], []):
            path = rules.AFTER_PATHS.get(value)
            if path is None or path == plan["develop"]["path"]:
                continue
            chosen = option(question, value)
            label = chosen["label"] if chosen else value
            return {"path": path, "why": f"Your answer about afterwards: {label}."}
    return plan["develop"].copy()


def option(question: Question, value: str) -> QuestionOption | None:
    return next((o for o in question["options"] if o["value"] == value), None)


def question_of(plan: BuildUpPlan, question_id: str) -> Question | None:
    return next((q for q in plan["questions"] if q["id"] == question_id), None)


def prune(plan: BuildUpPlan, answers: list[Answer]) -> tuple[list[Answer], list[str]]:
    """The answers whose question still exists and applies, in question order, and the ids of those
    taken out; repeated until nothing more goes (a pruned answer can take a later question with it)."""
    order = {q["id"]: i for i, q in enumerate(plan["questions"])}
    kept = sorted((a for a in answers if a["question"] in order), key=lambda a: order[a["question"]])
    pruned = [a["question"] for a in answers if a["question"] not in order]
    while True:
        given = given_of(kept)
        gone = [a for a in kept if not applies(cast("Question", question_of(plan, a["question"])), given)]
        if not gone:
            return kept, pruned
        pruned += [a["question"] for a in gone]
        kept = [a for a in kept if a not in gone]


class Evaluated(NamedTuple):
    on: list[str]  # part ids, in the plan's order
    changes: dict[str, PartChange]  # by part id, merged in question order
    touched: dict[str, str]  # part id -> the question whose answer last put, kept or changed it


def added(plan: BuildUpPlan) -> set[str]:
    return {i for q in plan["questions"] for o in q["options"] for i in o.get("adds", [])}


def evaluate(plan: BuildUpPlan, given: Given) -> Evaluated:
    """The golden engine's `evaluate`, with the parts each answer touched and the changes it made."""
    adds = added(plan)
    on: set[str] = set()
    touched: dict[str, str] = {}
    for p in plan["parts"]:
        if "when" in p:
            if holds(p["when"], given):
                on.add(p["id"])
                touched[p["id"]] = p["when"][-1]["question"]
        elif p["id"] not in adds:
            on.add(p["id"])
    changes: dict[str, PartChange] = {}
    for q in plan["questions"]:
        for value in given.get(q["id"], []):
            o = option(q, value)
            if o is None or "locked" in o:
                continue
            for i in o.get("adds", []):
                on.add(i)
                touched[i] = q["id"]
            for i in o.get("drops", []):
                on.discard(i)
            for ch in o.get("changes", []):
                merged = cast("dict[str, Any]", dict(changes.get(ch["part"], {"part": ch["part"]})))
                merged.update(ch)
                changes[ch["part"]] = cast("PartChange", merged)
                touched[ch["part"]] = q["id"]
    ids = [p["id"] for p in plan["parts"] if p["id"] in on]
    return Evaluated(ids, {k: v for k, v in changes.items() if k in on}, touched)


def _shown(part: PlanPart, change: PartChange | None) -> PlanPart:
    out = cast("dict[str, Any]", dict(part))
    if change is not None:
        ch = cast("dict[str, Any]", change)
        for key in ("label", "detail", "gate"):
            if key in ch:
                out[key] = ch[key]
        if "layout" in ch:
            out["layout"] = {**part.get("layout", {}), **ch["layout"]}
    if out.get("gate") is False:
        del out["gate"]
    return cast("PlanPart", out)


def _state(part: PlanPart, how: AnswerSource | None, answered: bool, signed: bool) -> PartState:
    gate = part["role"] == "output" and bool(part.get("gate"))
    if signed:
        return "needs_signature" if gate else "live"
    if not answered:
        return "ghost"
    if how == "assumed":
        return "assumed"
    if gate:
        return "needs_signature"
    if part["role"] != "output" and rules.leaving(part["label"], part.get("detail", "")):
        return "warm"
    return "set"


def _links(plan: BuildUpPlan, parts: list[BlueprintPart]) -> list[BlueprintLink]:
    by_role: dict[str, list[str]] = {"source": [], "tile": [], "output": []}
    for p in parts:
        by_role[p["role"]].append(p["id"])
    on = {p["id"] for p in parts}
    together: dict[str, set[str]] = {}
    for q in plan["questions"]:
        for o in q["options"]:
            if "locked" in o:
                continue
            group = [i for i in o.get("adds", []) if i in on]
            for i in group:
                together.setdefault(i, set()).update(x for x in group if x != i)
    tiles, outputs = by_role["tile"], by_role["output"]
    pairs: list[tuple[str, str]] = []
    for s in by_role["source"]:
        into = [t for t in tiles if t in together.get(s, set())] or tiles[:1] or outputs[:1]
        pairs += [(s, t) for t in into]
    for t in tiles:
        into = [o for o in outputs if o in together.get(t, set())] or outputs[:1]
        pairs += [(t, o) for o in into]
    fed = {b for _, b in pairs}
    feeder = tiles[:1] or by_role["source"][:1]
    pairs += [(feeder[0], o) for o in outputs if o not in fed and feeder]
    state = {p["id"]: p["state"] for p in parts}
    links: list[BlueprintLink] = []
    seen: set[tuple[str, str]] = set()
    for a, b in pairs:
        if (a, b) in seen:
            continue
        seen.add((a, b))
        link = cast("BlueprintLink", {"from": a, "to": b})
        if "ghost" in (state[a], state[b]):
            link["state"] = "ghost"
        elif state[b] == "needs_signature":
            link["state"] = "needs_signature"
        links.append(link)
    return links


def blueprint(plan: BuildUpPlan, answers: list[Answer], *, signed: bool = False) -> Blueprint:
    given = given_of(answers)
    ev = evaluate(plan, given)
    how = {a["question"]: a["source"] for a in answers}
    by_id = {p["id"]: p for p in plan["parts"]}
    parts: list[BlueprintPart] = []
    for part_id in ev.on:
        shown = _shown(by_id[part_id], ev.changes.get(part_id))
        source = how.get(ev.touched[part_id]) if part_id in ev.touched else None
        part = cast("BlueprintPart", {**shown, "state": _state(shown, source, bool(answers), signed)})
        parts.append(part)
    return {"parts": parts, "links": _links(plan, parts)}


def _face(part: PlanPart) -> tuple[Any, ...]:
    return (part["label"], part.get("detail"), bool(part.get("gate")), repr(part.get("layout")))


def change(
    plan: BuildUpPlan, before: list[Answer], after: list[Answer], question: str, pruned: list[str]
) -> BuildUpChange:
    """What going from `before` to `after` added, dropped and changed in the blueprint."""
    old, new = evaluate(plan, given_of(before)), evaluate(plan, given_of(after))
    by_id = {p["id"]: p for p in plan["parts"]}
    kept = [i for i in new.on if i in old.on]
    return {
        "question": question,
        "added": [i for i in new.on if i not in old.on],
        "dropped": [i for i in old.on if i not in new.on],
        "changed": [
            i
            for i in kept
            if _face(_shown(by_id[i], old.changes.get(i))) != _face(_shown(by_id[i], new.changes.get(i)))
        ],
        "pruned": pruned,
    }


def suggested(question: Question) -> list[str]:
    """The suggestion as an answer: for a question of several values, with every required option."""
    values = list(question["suggest"])
    if rules.takes_many(question):
        values += [o["value"] for o in question["options"] if o.get("required") and o["value"] not in values]
    return values


def choose(question: Question, current: list[str] | None, value: str) -> list[str]:
    """The values after the person picks `value`: it alone, or (several values) toggled in what is chosen
    now."""
    if not rules.takes_many(question):
        return [value]
    now = list(current if current is not None else suggested(question))
    return [v for v in now if v != value] if value in now else [*now, value]


def with_answer(answers: list[Answer], answer: Answer) -> list[Answer]:
    return [*(a for a in answers if a["question"] != answer["question"]), answer]


def previews(plan: BuildUpPlan, answers: list[Answer]) -> dict[str, dict[str, BuildUpChange]]:
    """For each question that applies, what choosing each option the person may choose would change."""
    given = given_of(answers)
    out: dict[str, dict[str, BuildUpChange]] = {}
    for q in applicable(plan, given):
        per: dict[str, BuildUpChange] = {}
        for o in q["options"]:
            if "locked" in o or o.get("required"):
                continue
            values = choose(q, given.get(q["id"]), o["value"])
            trial = cast("Answer", {"question": q["id"], "values": values, "source": "you", "at": ""})
            after, pruned = prune(plan, with_answer(answers, trial))
            per[o["value"]] = change(plan, answers, after, q["id"], pruned)
        out[q["id"]] = per
    return out


def earns(plan: BuildUpPlan, question: Question) -> bool:
    """FRAMEWORK §1.2: a question earns its place when two of its options give different blueprints (the
    other questions answered as suggested), or when a part or another question depends on its answer. One
    that asks for facts (`words`) earns it by what is counted with them."""
    if question["kind"] == "words":
        return True
    for p in plan["parts"]:
        if any(c["question"] == question["id"] for c in p.get("when", [])):
            return True
    for q in plan["questions"]:
        if any(c["question"] == question["id"] for c in q.get("when", [])):
            return True
    by_id = {p["id"]: p for p in plan["parts"]}

    def drawn(given: Given) -> tuple[Any, ...]:
        ev = evaluate(plan, given)
        return tuple((i, _face(_shown(by_id[i], ev.changes.get(i)))) for i in ev.on)

    base = {q["id"]: suggested(q) for q in plan["questions"]}
    seen = {drawn(base)}  # the suggestion is one of its outcomes
    for o in question["options"]:
        if "locked" not in o and not o.get("required"):
            seen.add(drawn({**base, question["id"]: choose(question, base[question["id"]], o["value"])}))
    return len(seen) > 1


def understanding(plan: BuildUpPlan, answers: list[Answer]) -> int:
    given = given_of(answers)
    asked = applicable(plan, given)
    how = {a["question"]: a["source"] for a in answers}
    got = sum(WEIGHT[how[q["id"]]] for q in asked if q["id"] in how)
    return round(UNDERSTANDING_FLOOR + (100 - UNDERSTANDING_FLOOR) * got / max(1, len(asked)))


def _named(question: Question) -> str:
    return question.get("short") or question["ask"]


def _line(question: Question, values: list[str], note: str = "") -> str:
    """`Pace: From the last 8 weeks`, or `How should I estimate pace? From the last 8 weeks`; for facts the
    person's own words are the answer."""
    named = _named(question)
    if question["kind"] == "words":
        told = ", ".join(x for x in (_chosen(question, values) if values else "", note) if x)
        return f"{named}{' ' if named.endswith('?') else ': '}{told or 'not told yet'}"
    return f"{named}{' ' if named.endswith('?') else ': '}{_chosen(question, values)}"


def _chosen(question: Question, values: list[str]) -> str:
    names = []
    for v in values:
        o = option(question, v)
        if o is not None:
            names.append(o.get("short") or o["label"])
    return ", ".join(names) or "nothing"


def picture(plan: BuildUpPlan, answers: list[Answer], bp: Blueprint, engine_label: str) -> Picture:
    """Athena's picture in plain words, from the plan, the answers and the blueprint."""
    given = given_of(answers)
    need = plan["request"]
    for q in plan["questions"]:
        # an outcome told in their words alone has no option that says it
        if q["module"] == "outcome" and given.get(q["id"]):
            o = option(q, given[q["id"]][0])
            if o is not None and o.get("says"):
                need = o["says"]
            break
    sources = [p for p in bp["parts"] if p["role"] == "source"]
    tiles = [p for p in bp["parts"] if p["role"] == "tile"]
    outputs = [p for p in bp["parts"] if p["role"] == "output"]
    gated = [p for p in outputs if p.get("gate")]
    does = []
    if sources:
        n = len(sources)
        does.append(
            f"Read {n} source{'s' if n != 1 else ''} when you ask, read-only: "
            f"{', '.join(p['label'] for p in sources)}"
        )
    if tiles:
        n = len(tiles)
        does.append(
            f"Set up {n} panel{'s' if n != 1 else ''}, empty until something goes in: "
            f"{', '.join(p['label'] for p in tiles)}"
        )
    does += [f"Draft {p['label']} for you to sign" for p in gated]
    how = {a["question"]: a["source"] for a in answers}
    decide = [f"Sign {p['label']}" for p in gated]
    for q in plan["questions"]:
        if how.get(q["id"]) == "assumed" and q["kind"] != "words":
            decide.append(f"Confirm what I assumed: {_named(q)}")
    behind = [
        f"A copy of {p['label']} on this computer, once added" for p in sources if p.get("kind") == "file"
    ]
    behind += [
        f"{p['label']}: what it carries leaves this computer" for p in bp["parts"] if p["state"] == "warm"
    ]
    behind.append(f"Read by {engine_label}")
    out: Picture = {
        "need": need,
        "get": [p["label"] for p in outputs],
        "when": WHEN_WORDS[plan["profile"]["horizon"]],
        "does": does,
        "decide": decide,
        "behind": behind,
        "understanding": understanding(plan, answers),
    }
    return out


def carry(plan: BuildUpPlan, answers: list[Answer]) -> list[CarryLine]:
    """Every answer, in plain words, as it reaches the workspace."""
    lines: list[CarryLine] = []
    for a in answers:
        q = question_of(plan, a["question"])
        if q is None:
            continue
        line = _line(q, a["values"], a.get("note", ""))
        if a["source"] == "assumed":
            line += " (assumed)"
        lines.append({"question": q["id"], "line": line})
    return lines


def signature(plan: BuildUpPlan, answers: list[Answer], bp: Blueprint, rev: int) -> AccessSignature:
    """The one read-only signature: the grants, what was checked, what was assumed, what still waits."""
    grants: list[AccessGrant] = [
        {"part": p["id"], "label": p["label"], "kind": p.get("kind", "app"), "access": "read"}
        for p in bp["parts"]
        if p["role"] == "source"
    ]
    asked = applicable(plan, given_of(answers))
    how = [a["source"] for a in answers]
    checks = [
        f"{len(asked)} question{'s' if len(asked) != 1 else ''} within a budget of "
        f"{plan['budget']['ceiling']}: {how.count('athena')} decided for you, {how.count('assumed')} assumed",
        "Every source is read-only; nothing is written to them",
    ]
    warm = [p["label"] for p in bp["parts"] if p["state"] == "warm"]
    checks.append(
        f"Leaves this computer: {', '.join(warm)}"
        if warm
        else "Nothing is sent to others or bought without your signature"
    )
    checks += [f"Locked: {rule}" for rule in plan["locks"]]
    assumptions: list[AssumedLine] = []
    for a in answers:
        q = question_of(plan, a["question"])
        if q is not None and a["source"] == "assumed" and q["kind"] != "words":
            assumptions.append({"question": q["id"], "line": _line(q, a["values"])})
    gates = [p["label"] for p in bp["parts"] if p["role"] == "output" and p.get("gate")]
    return {
        "grants": grants,
        "checks": checks,
        "assumptions": assumptions,
        "gates": gates,
        "rev": rev,
    }
