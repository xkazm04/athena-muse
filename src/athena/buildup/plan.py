"""The door a plan passes before it is kept (ADR 0091): the strict schema a model writes the plan under,
checked here, and the framework's rules the daemon applies on top of whatever was written.

`read` takes the JSON a model wrote (or the scripted engine's golden path) and answers the plan as the
wire carries it, or the problems in a developer's words for one repair round. On a plan that passes:

- the budget, the intake, the archetype and the develop path are the daemon's (rules.py);
- every option that would break a §8 rule is locked with the rule, and every output whose words name an
  act that waits for a signature is gated; a plan may lock and gate more, never less;
- a question none of whose options changes the blueprint is dropped (FRAMEWORK §1.2), and so is the
  colour it carried;
- an evidence option whose sources Athena can already read from a connected account becomes required:
  read, not asked;
- the questions stand in module order, each `when` naming an earlier question; then the questions of the
  intake's own kind (a pick, a calibrate, a sort or a place) lead, in their order, as the prototype starts
  with them: the person answers by looking at the material first. One whose `when` names a question
  that would then follow it keeps its place (`intake_first`).

What the daemon then decides without asking (the questions beyond the budget, a question every one of
whose options is read from a connected account) `Read.decided` names; the session answers those itself.

A request for software is answered with no plan (ADR 0104): `software` reads that answer.
"""

from __future__ import annotations

import re
import typing
from typing import Any, NamedTuple, cast

from athena.buildup import blueprint, rules
from athena.contracts import (
    ASK_TEXT_MAX,
    BUILDUP_SENTENCE_MAX,
    BUILDUP_TITLE_MAX,
    OPTION_LABEL_MAX,
    PART_LABEL_MAX,
    TWIN_WHY_MAX,
    BuildUpPlan,
    ConditionOp,
    PartGlyph,
    PartRole,
    PartSourceKind,
    Profile,
    ProfileEvidence,
    ProfileExpertise,
    ProfileHorizon,
    ProfileRecurrence,
    QuestionKind,
)
from athena.report.validate import key_in
from athena.twins.store import channels_of

ID = re.compile(r"[a-z][a-z0-9_-]{0,31}")
HEARD_MAX = 24  # facts read out of one message
HEARD_NAME_MAX, HEARD_VALUE_MAX = 60, 160
FACTS_MAX = 3  # questions for bare facts (`words`) one plan may ask
QUICK_MAX = 4  # quick answers beside one
IN_A_ROW = 2  # of them, one after the other
QUESTIONS_MAX = 12  # written; at most the budget's ceiling is asked
OPTIONS_MIN, OPTIONS_MAX = 2, 8
PARTS_MAX = 40
LINES_MAX = 8  # gates, locks, done
TEXT_MAX = 240  # a why, a because, a statement, a says, a line
SHORT_MAX = 40  # a short name, a scale's end, a domain
READING_MAX = 400  # her narration of how she read it
MATERIAL_MAX = 24
#: FRAMEWORK §2's scales: (low, high) for each number.
SCALES = {
    "stakes": (0, 3),
    "reversibility": (0, 2),
    "unknowns": (0, 2),
    "parties": (0, 3),
    "sensitivity": (0, 2),
}
KINDS: tuple[QuestionKind, ...] = typing.get_args(QuestionKind)

#: Connected accounts, and the sources each one reads: a mail source from a mailbox, any other source
#: from an account its words name.
READS: dict[str, re.Pattern[str]] = {
    "gmail": re.compile(r"mail|gmail|inbox", re.I),
    "outlook": re.compile(r"mail|outlook|inbox", re.I),
    "notion": re.compile(r"\bnotion\b", re.I),
    "slack": re.compile(r"\bslack\b", re.I),
    "whatsapp": re.compile(r"\bwhatsapp\b", re.I),
}


class Read(NamedTuple):
    plan: BuildUpPlan | None
    problems: list[str]  # for the repair round, in a developer's words; empty when the plan passed
    decided: dict[str, str]  # question id -> why Athena answers it herself
    dropped: list[str]  # questions that changed nothing in the blueprint
    reading: str  # her narration, when the model wrote one
    heard: tuple[dict[str, str], ...] = ()  # the facts the first sentence told already


class Software(NamedTuple):
    """What she answers in place of a plan when the request is for software."""

    name: str
    new: bool  # nothing is there yet; False: it changes software that is there already
    reading: str


def software(raw: Any) -> Software | None:
    """That answer, or None when it is none: then the answer is a plan, or not one."""
    found = raw.get("software") if isinstance(raw, dict) else None
    if not isinstance(found, dict) or not isinstance(found.get("name"), str):
        return None
    name = " ".join(found["name"].split())[:BUILDUP_TITLE_MAX].strip()
    said = raw.get("reading")
    narration = " ".join(said.split())[:READING_MAX] if isinstance(said, str) else ""
    return Software(name, found.get("new") is not False, narration) if name else None


class _Bad(Exception):
    pass


def _text(raw: Any, where: str, n: int, *, required: bool = True) -> str:
    if raw is None and not required:
        return ""
    if not isinstance(raw, str) or not raw.strip():
        raise _Bad(f"{where} must be text")
    text = " ".join(raw.split())
    if len(text) > n:
        raise _Bad(f"{where} is at most {n} characters ({len(text)} given)")
    return text


def heard(raw: Any) -> tuple[dict[str, str], ...]:
    """The facts she names out of the person's words, each with its name; what is no such pair is left out:
    a fact she named badly is no reason to refuse the rest."""
    out: dict[str, dict[str, str]] = {}
    for x in raw if isinstance(raw, list) else []:
        if not isinstance(x, dict):
            continue
        what, value = x.get("what"), x.get("value")
        if isinstance(value, int | float) and not isinstance(value, bool):
            value = str(value)
        if isinstance(what, str) and isinstance(value, str) and what.strip() and value.strip():
            name = " ".join(what.split())[:HEARD_NAME_MAX]
            out[name.casefold()] = {"what": name, "value": " ".join(value.split())[:HEARD_VALUE_MAX]}
    return tuple(out.values())[:HEARD_MAX]


def _lines(raw: Any, where: str, *, at_least: int = 0) -> list[str]:
    if raw is None:
        raw = []
    if not isinstance(raw, list):
        raise _Bad(f"{where} must be a list of lines")
    if not at_least <= len(raw) <= LINES_MAX:
        raise _Bad(f"{where} holds {at_least} to {LINES_MAX} lines")
    return [_text(x, f"{where}[{i}]", TEXT_MAX) for i, x in enumerate(raw)]


def _id(raw: Any, where: str) -> str:
    if not isinstance(raw, str) or not ID.fullmatch(raw):
        raise _Bad(f"{where} must be an id: lower-case letters, digits, - or _, starting with a letter")
    return raw


def _one(raw: Any, allowed: tuple[str, ...], where: str) -> str:
    if raw not in allowed:
        raise _Bad(f"{where} must be one of {', '.join(allowed)}")
    return cast("str", raw)


def profile_of(raw: Any) -> Profile:
    """FRAMEWORK §2's nine dimensions, each in its scale; `one-off` reads as `one_off`."""
    if not isinstance(raw, dict):
        raise _Bad("profile must be an object")
    out: dict[str, Any] = {}
    for name, (low, high) in SCALES.items():
        v = raw.get(name)
        if not isinstance(v, int) or isinstance(v, bool) or not low <= v <= high:
            raise _Bad(f"profile.{name} must be a whole number from {low} to {high}")
        out[name] = v
    recurrence = raw.get("recurrence")
    if isinstance(recurrence, str):
        recurrence = recurrence.replace("-", "_")
    out["recurrence"] = _one(recurrence, typing.get_args(ProfileRecurrence), "profile.recurrence")
    out["horizon"] = _one(raw.get("horizon"), typing.get_args(ProfileHorizon), "profile.horizon")
    out["expertise"] = _one(raw.get("expertise"), typing.get_args(ProfileExpertise), "profile.expertise")
    evidence = raw.get("evidence")
    allowed = typing.get_args(ProfileEvidence)
    if not isinstance(evidence, list) or not evidence or len(set(map(str, evidence))) != len(evidence):
        raise _Bad("profile.evidence must list one or more kinds of evidence, the dominant first, once each")
    # in words of its own: as good as none said, and no reason to have the whole plan written again
    out["evidence"] = [e for e in evidence if e in allowed] or ["text"]
    return cast("Profile", out)


def _conditions(raw: Any, where: str) -> list[dict[str, str]]:
    if not isinstance(raw, list) or not raw:
        raise _Bad(f"{where} must be a list of conditions")
    out = []
    for i, c in enumerate(raw):
        if not isinstance(c, dict):
            raise _Bad(f"{where}[{i}] must be an object")
        out.append(
            {
                "question": _id(c.get("question"), f"{where}[{i}].question"),
                "op": _one(c.get("op"), typing.get_args(ConditionOp), f"{where}[{i}].op"),
                "value": _text(c.get("value"), f"{where}[{i}].value", SHORT_MAX),
            }
        )
    return out


def _layout(raw: Any, where: str) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise _Bad(f"{where} must be an object")
    out: dict[str, Any] = {}
    for k in ("w", "h", "order"):
        if k in raw:
            if not isinstance(raw[k], int) or isinstance(raw[k], bool) or not 0 <= raw[k] <= 12:
                raise _Bad(f"{where}.{k} must be a whole number from 0 to 12")
            out[k] = raw[k]
    for k in ("group", "at"):
        if k in raw:
            out[k] = _text(raw[k], f"{where}.{k}", SHORT_MAX)
    return out


def _part(raw: Any, where: str) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise _Bad(f"{where} must be an object")
    role = _one(raw.get("role"), typing.get_args(PartRole), f"{where}.role")
    out: dict[str, Any] = {
        "id": _id(raw.get("id"), f"{where}.id"),
        "role": role,
        "label": _text(raw.get("label"), f"{where}.label", PART_LABEL_MAX),
    }
    if raw.get("detail") is not None:
        out["detail"] = _text(raw["detail"], f"{where}.detail", TEXT_MAX)
    if role == "source" and raw.get("kind") is not None:
        out["kind"] = _one(raw["kind"], typing.get_args(PartSourceKind), f"{where}.kind")
    if role == "tile" and raw.get("glyph") in typing.get_args(PartGlyph):
        out["glyph"] = raw["glyph"]  # a drawing nobody has is left out: the panel stands without it
    if role == "output" and raw.get("gate") is True:
        out["gate"] = True
    if raw.get("when") is not None:
        out["when"] = _conditions(raw["when"], f"{where}.when")
    if raw.get("layout") is not None:
        out["layout"] = _layout(raw["layout"], f"{where}.layout")
    return out


def _change(raw: Any, where: str, parts: set[str]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise _Bad(f"{where} must be an object")
    part = _id(raw.get("part"), f"{where}.part")
    if part not in parts:
        raise _Bad(f"{where}.part names no part ({part})")
    out: dict[str, Any] = {"part": part}
    if raw.get("label") is not None:
        out["label"] = _text(raw["label"], f"{where}.label", PART_LABEL_MAX)
    if raw.get("detail") is not None:
        out["detail"] = _text(raw["detail"], f"{where}.detail", TEXT_MAX)
    if raw.get("layout") is not None:
        out["layout"] = _layout(raw["layout"], f"{where}.layout")
    if isinstance(raw.get("gate"), bool):
        out["gate"] = raw["gate"]
    if len(out) == 1:
        raise _Bad(f"{where} changes nothing")
    return out


def _ids(raw: Any, where: str, parts: set[str]) -> list[str]:
    if not isinstance(raw, list):
        raise _Bad(f"{where} must be a list of part ids")
    out = []
    for x in raw:
        if x not in parts:
            raise _Bad(f"{where} names no part ({str(x)[:32]})")
        if x not in out:
            out.append(x)
    return out


def _option(raw: Any, where: str, parts: set[str]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise _Bad(f"{where} must be an object")
    out: dict[str, Any] = {
        "value": _id(raw.get("value"), f"{where}.value"),
        "label": _text(raw.get("label"), f"{where}.label", OPTION_LABEL_MAX),
    }
    for k, n in (("short", SHORT_MAX), ("detail", TEXT_MAX), ("says", TEXT_MAX), ("locked", TEXT_MAX)):
        if raw.get(k) is not None:
            out[k] = _text(raw[k], f"{where}.{k}", n)
    if raw.get("required") is True:
        out["required"] = True
    for k in ("adds", "drops"):
        if raw.get(k):
            out[k] = _ids(raw[k], f"{where}.{k}", parts)
    if raw.get("changes"):
        if not isinstance(raw["changes"], list):
            raise _Bad(f"{where}.changes must be a list")
        out["changes"] = [_change(c, f"{where}.changes[{i}]", parts) for i, c in enumerate(raw["changes"])]
    return out


def _material(raw: Any, where: str) -> dict[str, Any]:
    if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
        raise _Bad(f"{where} must be an object with a list of items")
    if not 1 <= len(raw["items"]) <= MATERIAL_MAX:
        raise _Bad(f"{where}.items holds 1 to {MATERIAL_MAX} items")
    items = []
    for i, it in enumerate(raw["items"]):
        w = f"{where}.items[{i}]"
        if not isinstance(it, dict):
            raise _Bad(f"{w} must be an object")
        item: dict[str, Any] = {
            "id": _id(it.get("id"), f"{w}.id"),
            "label": _text(it.get("label"), f"{w}.label", TEXT_MAX),
        }
        for k in ("detail", "file", "group"):
            if it.get(k) is not None:
                item[k] = _text(it[k], f"{w}.{k}", TEXT_MAX)
        if isinstance(it.get("fields"), dict):
            item["fields"] = {
                str(k)[:SHORT_MAX]: _text(v, f"{w}.fields", TEXT_MAX) for k, v in it["fields"].items()
            }
        if isinstance(it.get("at"), list) and all(isinstance(x, int | float) for x in it["at"]):
            item["at"] = [float(x) for x in it["at"][:2]]
        items.append(item)
    out: dict[str, Any] = {"items": items}
    for k in ("buckets", "verdicts"):
        if raw.get(k) is not None:
            out[k] = (
                [_text(x, f"{where}.{k}[]", SHORT_MAX) for x in raw[k][:LINES_MAX]]
                if isinstance(raw[k], list)
                else []
            )
    if isinstance(raw.get("extra"), dict):
        out["extra"] = raw["extra"]
    return out


def _question(raw: Any, where: str, parts: set[str]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise _Bad(f"{where} must be an object")
    kind = _one(raw.get("kind"), KINDS, f"{where}.kind")
    out: dict[str, Any] = {
        "id": _id(raw.get("id"), f"{where}.id"),
        "module": _one(raw.get("module"), rules.MODULES, f"{where}.module"),
        "kind": kind,
        "ask": _text(raw.get("ask"), f"{where}.ask", ASK_TEXT_MAX),
    }
    if raw.get("short") is not None:
        out["short"] = _text(raw["short"], f"{where}.short", SHORT_MAX)
    out["why"] = _text(raw.get("why"), f"{where}.why", TEXT_MAX)
    if kind == "assume":
        out["statement"] = _text(raw.get("statement"), f"{where}.statement (what you will assume)", TEXT_MAX)
    if kind == "scale":
        ends = raw.get("ends")
        if not isinstance(ends, list) or len(ends) != 2:
            raise _Bad(f"{where}.ends must name the scale's two ends")
        out["ends"] = [_text(e, f"{where}.ends[]", SHORT_MAX) for e in ends]
    options = raw.get("options")
    if kind == "words":  # what only the person knows: quick answers at most, and nothing of hers to suggest
        quick = options if isinstance(options, list) else []
        out.update(suggest=[], because="", options=[])
        plain = ("value", "label", "short", "detail")
        for i, o in enumerate(quick[:QUICK_MAX]):
            o = {k: v for k, v in o.items() if k in plain} if isinstance(o, dict) else o
            out["options"].append(_option(o, f"{where}.options[{i}]", parts))
        if len({o["value"] for o in out["options"]}) != len(out["options"]):
            raise _Bad(f"{where}.options: each value once")
        if raw.get("when") is not None:
            out["when"] = _conditions(raw["when"], f"{where}.when")
        return out
    if not isinstance(options, list) or not OPTIONS_MIN <= len(options) <= OPTIONS_MAX:
        raise _Bad(f"{where}.options holds {OPTIONS_MIN} to {OPTIONS_MAX} options")
    opts = [_option(o, f"{where}.options[{i}]", parts) for i, o in enumerate(options)]
    values = [o["value"] for o in opts]
    if len(set(values)) != len(values):
        raise _Bad(f"{where}.options: each value once")
    material = _material(raw["material"], f"{where}.material") if raw.get("material") is not None else None
    several = rules.many(kind, material)  # a multi, a sort, or an intake drawing a multi
    suggest = raw.get("suggest")
    if isinstance(suggest, str):
        suggest = [suggest]
    if not isinstance(suggest, list) or any(v not in values for v in suggest):
        raise _Bad(f"{where}.suggest must name option values")
    if not several and len(suggest) != 1:
        raise _Bad(f"{where}.suggest names exactly one option for a {kind} question")
    if several and any(o.get("required") and o["value"] not in suggest for o in opts):
        raise _Bad(f"{where}.suggest must include every required option")
    if not several and any(o.get("required") for o in opts):
        raise _Bad(f"{where}: only a question of several values has required options")
    out["suggest"] = list(dict.fromkeys(suggest))
    out["because"] = _text(raw.get("because"), f"{where}.because", TEXT_MAX)
    out["options"] = opts
    if raw.get("when") is not None:
        out["when"] = _conditions(raw["when"], f"{where}.when")
    if material is not None:
        out["material"] = material
    return out


def _develop(raw: Any, path: str) -> dict[str, str]:
    why = raw.get("why") if isinstance(raw, dict) and raw.get("path") == path else None
    if isinstance(why, str) and why.strip():
        return {"path": path, "why": _text(why, "develop.why", TEXT_MAX)}
    return {"path": path, "why": rules.DEVELOP_WHY[cast("Any", path)]}


def _example(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    n, eid, persona, basis = raw.get("n"), raw.get("id"), raw.get("persona"), raw.get("basis")
    if not (
        isinstance(n, int) and isinstance(eid, str) and isinstance(persona, str) and isinstance(basis, list)
    ):
        return None
    return {"n": n, "id": eid, "persona": persona, "basis": [str(b) for b in basis]}


def _twin(raw: Any) -> dict[str, Any] | None:
    """The twin the plan calls for. Anything else said there is no twin: the plan stands without one."""
    why = raw.get("why") if isinstance(raw, dict) else None
    why = " ".join(why.split()) if isinstance(why, str) else ""
    if not 1 <= len(why) <= TWIN_WHY_MAX:
        return None
    return {"why": why, "channels": channels_of(raw.get("channels"))}


def _structure(raw: Any, *, profile: Profile | None) -> dict[str, Any]:
    """The draft checked against the schema; `profile` (the person's correction) stands over the model's."""
    if not isinstance(raw, dict):
        raise _Bad("answer with one JSON object: the plan")
    raw_parts = raw.get("parts")
    if not isinstance(raw_parts, list) or not 1 <= len(raw_parts) <= PARTS_MAX:
        raise _Bad(f"parts must be a list of 1 to {PARTS_MAX} parts")
    parts = [_part(p, f"parts[{i}]") for i, p in enumerate(raw_parts)]
    ids = [p["id"] for p in parts]
    if len(set(ids)) != len(ids):
        raise _Bad("parts: each id once")
    if not any(p["role"] == "output" for p in parts):
        raise _Bad("parts must include at least one output: what the person gets")
    raw_questions = raw.get("questions")
    if not isinstance(raw_questions, list) or len(raw_questions) > QUESTIONS_MAX:
        raise _Bad(f"questions must be a list of at most {QUESTIONS_MAX}")
    questions = [_question(q, f"questions[{i}]", set(ids)) for i, q in enumerate(raw_questions)]
    qids = [q["id"] for q in questions]
    if len(set(qids)) != len(qids):
        raise _Bad("questions: each id once")
    order = {m: i for i, m in enumerate(rules.MODULES)}
    questions.sort(key=lambda q: order[q["module"]])
    seen: dict[str, set[str]] = {}
    for q in questions:
        for c in q.get("when", []):
            if c["question"] not in seen or c["value"] not in seen[c["question"]]:
                raise _Bad(
                    f"question {q['id']}: its when must name an earlier question (in module order) "
                    "and one of its values"
                )
        seen[q["id"]] = {o["value"] for o in q["options"]}
    for p in parts:
        for c in p.get("when", []):
            if c["question"] not in seen or c["value"] not in seen[c["question"]]:
                raise _Bad(f"part {p['id']}: its when must name a question and one of its values")
    out: dict[str, Any] = {
        "title": _text(raw.get("title"), "title", BUILDUP_TITLE_MAX),
        "request": _text(raw.get("request"), "request", BUILDUP_SENTENCE_MAX),
        "profile": profile if profile is not None else profile_of(raw.get("profile")),
        "questions": questions,
        "parts": parts,
        "gates": _lines(raw.get("gates"), "gates"),
        "locks": _lines(raw.get("locks"), "locks"),
        "done": _lines(raw.get("done"), "done", at_least=1),
    }
    if raw.get("domain") is not None:
        out["domain"] = _text(raw["domain"], "domain", SHORT_MAX)
    key = key_in(raw.get("title_key"), out["title"])  # the head's accent; dropped when not in the title
    if key:
        out["title_key"] = key
    out["_intake"], out["_archetype"], out["_develop"] = (
        raw.get("intake"),
        raw.get("archetype"),
        raw.get("develop"),
    )
    example = _example(raw.get("example"))
    if example is not None:
        out["example"] = example
    twin = _twin(raw.get("twin"))
    if twin is not None:
        out["twin"] = twin
    return out


def _readable(part: dict[str, Any], connected: list[str]) -> str | None:
    """The connected account that reads this source, if one does."""
    if part["role"] != "source":
        return None
    for account in connected:
        if account in ("gmail", "outlook") and part.get("kind") == "mail":
            return account
        words = READS.get(account)
        if words is not None and account not in ("gmail", "outlook") and words.search(part["label"]):
            return account
    return None


def intake_first(questions: list[dict[str, Any]], intake: str) -> list[dict[str, Any]]:
    """The questions with those of the intake's own kind first, each kept in order; a question of that
    kind leads only when every question its `when` names leads before it, so each `when` still names an
    earlier question. Pure; a plan with no question of that kind keeps its order."""
    lead: list[dict[str, Any]] = []
    for q in questions:
        if q["kind"] == intake and all(c["question"] in {x["id"] for x in lead} for c in q.get("when", [])):
            lead.append(q)
    led = {q["id"] for q in lead}
    return lead + [q for q in questions if q["id"] not in led]


def spread(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The questions with at most IN_A_ROW for bare facts one after the other, as long as there is another
    that may come between: asked for nothing but figures, a person fills in a form."""
    out: list[dict[str, Any]] = []
    left = list(questions)
    while left:
        row = [q["kind"] for q in out[-IN_A_ROW:]]
        full = row == ["words"] * IN_A_ROW
        there = {q["id"] for q in out}
        ready = [q for q in left if all(c["question"] in there for c in q.get("when", []))]
        take = next((q for q in ready if q["kind"] != "words"), left[0]) if full else left[0]
        out.append(take)
        left.remove(take)
    return out


def read(
    raw: Any, *, profile: Profile | None = None, connected: list[str] | None = None, reading: bool = True
) -> Read:
    """The plan as the wire carries it, or the problems; see the module's docstring for what is applied."""
    try:
        d = _structure(raw, profile=profile)
    except _Bad as e:
        return Read(None, [str(e)], {}, [], "")
    narration = ""
    if reading and isinstance(raw, dict) and isinstance(raw.get("reading"), str):
        narration = " ".join(raw["reading"].split())[:READING_MAX]
    prof = cast("Profile", d["profile"])
    parts_by_id = {p["id"]: p for p in d["parts"]}
    # §8: gates the daemon reads from an output's words, on the part and on any change to it.
    for p in d["parts"]:
        if p["role"] == "output" and rules.gated(p["label"], p.get("detail", "")):
            p["gate"] = True
    for q in d["questions"]:
        for o in q["options"]:
            for ch in o.get("changes", []):
                if parts_by_id[ch["part"]]["role"] == "output" and rules.gated(
                    ch.get("label", ""), ch.get("detail", "")
                ):
                    ch["gate"] = True
    # §8: locks the daemon applies; a model's own lock stays, in its words.
    taken: list[str] = []  # questions nobody could answer
    for q in d["questions"]:
        for o in q["options"]:
            if "locked" not in o:
                rule = rules.lock_rule(prof, cast("Any", q), cast("Any", o))
                if rule is not None:
                    o["locked"] = rule
            if "locked" in o:
                o.pop("required", None)
        locked = {o["value"] for o in q["options"] if "locked" in o}
        if q["options"] and len(locked) == len(q["options"]):
            taken.append(q["id"])
        elif set(q["suggest"]) & locked:  # what nobody may choose is not suggested; the next one is
            free = [o["value"] for o in q["options"] if o["value"] not in locked]
            q["suggest"] = [v for v in q["suggest"] if v not in locked] or free[:1]
    d["questions"] = [q for q in d["questions"] if q["id"] not in taken]
    for one in (*d["questions"], *d["parts"]):
        if kept := [c for c in one.get("when", []) if c["question"] not in taken]:
            one["when"] = kept
        else:
            one.pop("when", None)
    # Read, not asked: an evidence option whose sources a connected account reads is always chosen.
    decided: dict[str, str] = {}
    for q in d["questions"]:
        if q["kind"] != "multi" or q["module"] != "evidence":
            continue
        reads: list[str] = []
        for o in q["options"]:
            adds = [parts_by_id[i] for i in o.get("adds", [])]
            sources = [p for p in adds if p["role"] == "source"]
            accounts = [_readable(p, connected or []) for p in sources]
            if sources and all(accounts) and "locked" not in o:
                o["required"] = True
                o.setdefault("detail", "Connected: I read it, I don't ask")
                if o["value"] not in q["suggest"]:
                    q["suggest"].append(o["value"])
                reads += [a for a in accounts if a]
        if reads and all(o.get("required") or "locked" in o for o in q["options"]):
            decided[q["id"]] = "Read from your connected accounts: " + ", ".join(dict.fromkeys(reads))
    locks = list(d["locks"])
    for q in d["questions"]:
        for o in q["options"]:
            if "locked" in o and o["locked"] not in locks:
                locks.append(o["locked"])
    budget = rules.budget(prof)
    develop = _develop(d["_develop"], rules.develop_path(prof))
    intake = rules.intake(prof, d["_intake"])
    plan: dict[str, Any] = {
        "title": d["title"],
        **({"title_key": d["title_key"]} if "title_key" in d else {}),
        "request": d["request"],
        **({"domain": d["domain"]} if "domain" in d else {}),
        "profile": prof,
        "budget": budget,
        "intake": intake,
        "archetype": rules.archetype(prof, d["_archetype"]),
        "questions": spread(intake_first(d["questions"], intake)),
        "parts": d["parts"],
        "gates": d["gates"],
        "locks": locks[: LINES_MAX * 2],
        "develop": develop,
        "done": d["done"],
        **({"example": d["example"]} if "example" in d else {}),
        **({"twin": d["twin"]} if "twin" in d else {}),
    }
    built = cast("BuildUpPlan", plan)
    # §1.2: a question that changes nothing in the blueprint is not asked.
    dropped = [
        q["id"] for q in built["questions"] if q["id"] not in decided and not blueprint.earns(built, q)
    ]
    built["questions"] = [q for q in built["questions"] if q["id"] not in dropped]
    # §3: the budget is a ceiling on what is asked; Athena decides the rest herself, and says so.
    # What only the person knows is never decided for them: it is asked, or (past FACTS_MAX) left out.
    facts = [q["id"] for q in built["questions"] if q["kind"] == "words"]
    built["questions"] = [q for q in built["questions"] if q["id"] not in facts[FACTS_MAX:]]
    dropped += facts[FACTS_MAX:]
    asked = [q for q in built["questions"] if q["id"] not in decided and q["kind"] != "words"]
    for q in asked[max(1, budget["ceiling"] - len(facts[:FACTS_MAX])) :]:
        decided[q["id"]] = f"Within the budget of {budget['ceiling']} questions, I decided this one"
    told = heard(raw.get("heard")) if isinstance(raw, dict) else ()
    return Read(built, [], decided, dropped, narration, told)
