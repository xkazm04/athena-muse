"""What a page stands on, read out of the talk: her kinds, values, figures and lists, and what the page
promises. One call of the reader while they still talk (surface `stand`), told by `stand.md`; what a program
cannot read goes back to her once. What is still wrong then is said (`Stood.left`), never mended silently."""

from __future__ import annotations

import json
import re
import types
import typing
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from functools import cache
from importlib import resources
from typing import Any, Literal, NotRequired, cast, get_args, get_origin

from athena.buildup.trade import Missing
from athena.calls import Call, json_values
from athena.contracts import (
    PAGE_BRIDGE,
    OwnFigure,
    OwnFreeDays,
    OwnKind,
    OwnList,
    OwnReading,
    OwnSet,
    OwnValue,
    PageKeptFrom,
    PageLeaves,
    PagePromise,
    PageRecord,
    PageRow,
)
from athena.engine import EngineError
from athena.own import check, uses
from athena.pages import kept


@dataclass(frozen=True)
class Stood:
    own: OwnSet
    promise: PagePromise
    #: What was still wrong after it went back once, in the words of `faults`; empty when nothing is.
    left: list[str] = field(default_factory=list)


#: The parts of the answer that are lists of things with a name, and by what each is known.
PARTS: dict[str, tuple[Any, str]] = {
    "kinds": (OwnKind, "key"),
    "values": (OwnValue, "key"),
    "figures": (OwnFigure, "key"),
    "lists": (OwnList | OwnFreeDays, "key"),
    "readings": (OwnReading, "word"),
}
#: The parts there is one of.
SINGLE = ("language", "region", "question", "answer", "reads", "changes", "leaves", "kept_from")
#: What she may not say: it is the person's to sign, and a first set replaces nothing.
NOT_HERS = frozenset({"signed", "retired", "was", "draft", "assumed", "rev"})
#: A day written into a condition.
A_DAY = re.compile(r"\d{4}-\d\d-\d\d")
_HOLE = re.compile(r"\{([^{}]*)\}")


@cache
def told() -> str:
    """The instructions of the call."""
    return resources.files("athena").joinpath("pages", "stand.md").read_text(encoding="utf-8")


def stand(call: Call, talk: str, day: str, missing: list[Missing]) -> Stood:
    """The set and the promise for this talk; one with faults goes back to her once. Raises EngineError when
    no answer can be read. The engine that asks nobody answers with the kept project."""
    if call.engine.simulated:
        case = kept.case()
        return Stood(case["own"], case["promise"])
    said = "\n\n".join(x for x in (f"Today is {day}.", talk.strip(), trade(missing)) if x)
    raw = _asked(call, f"{said}\n\nWrite down what the page stands on.", "kinds")
    if raw is None:
        raise EngineError(
            "She could not write down what the page stands on; try again, or pick another engine"
        )
    stood, extra = _read(raw, missing)
    wrong = [*extra, *faults(stood.own, stood.promise, day)]
    if not wrong:
        return stood
    again = _asked(
        call,
        f"{said}\n\nYou wrote this down:\n{json.dumps(raw, ensure_ascii=False, indent=1)}\n\n"
        "A program could not read some of it:\n" + "\n".join(f"- {w}" for w in wrong) + "\n\n"
        "Answer with one JSON object that holds only what must change. In kinds, values, figures, lists and "
        "readings give each changed one whole: what has the same key (a reading: the same word) is replaced, "
        'the rest stays. {"drop": {"figures": ["key"]}} takes some out. Any other part you give replaces the '
        "whole of it.",
    )
    if again is not None:
        stood, _ = _read(_laid(raw, again), missing)
    return Stood(stood.own, stood.promise, faults(stood.own, stood.promise, day))


def _asked(call: Call, prompt: str, key: str | None = None) -> dict[str, Any] | None:
    """The object in her answer; asked once more when there is none."""
    for more in ("", "\n\nYour last answer could not be read. Answer with the JSON object only."):
        values = json_values(call.ask("reader", told(), prompt + more, "stand").text, key)
        found = [v for v in values if isinstance(v, dict) and (key in v if key else True)]
        if found:
            return max(found, key=len)
    return None


def trade(missing: list[Missing]) -> str:
    """What the trade knows, as it is told to her: usual values, and what is not counted yet."""
    guess = [m for m in missing if m["then"] == "guess"]
    say = [m for m in missing if m["then"] != "guess"]
    out = []
    if guess:
        out.append(
            "What is usual in the trade and was not told (a value or a field for it, so that a draft can "
            "stand there):\n"
            + "\n".join(
                f"- {m['what']}: {m.get('guess', '')} ({m.get('usual', '')}). Without it: {m['changes']}"
                for m in guess
            )
        )
    if say:
        out.append(
            "Not known yet, and not counted (the page says so beside the answer it changes):\n"
            + "\n".join(f"- {m['what']}. {m['changes']}" for m in say)
        )
    return "\n\n".join(out)


# --- reading her answer --------------------------------------------------------------------------------


def _laid(raw: dict[str, Any], change: dict[str, Any]) -> dict[str, Any]:
    """Her first answer with what she changed laid over it."""
    out = {**raw, **{k: change[k] for k in SINGLE if k in change}}
    dropped = change.get("drop")
    for part, (_, name) in PARTS.items():
        gone = _many(dropped.get(part)) if isinstance(dropped, dict) else []
        new = {str(x.get(name)): x for x in _many(change.get(part)) if isinstance(x, dict)}
        old = [x for x in _many(raw.get(part)) if isinstance(x, dict) and x.get(name) not in gone]
        out[part] = [new.pop(str(x.get(name)), x) for x in old] + list(new.values())
    return out


def _read(raw: Mapping[str, Any], missing: list[Missing]) -> tuple[Stood, list[str]]:
    """The set and the promise in the shape of the contract, and what stood there that nobody reads."""
    extra: list[str] = []
    parts = {
        part: [_trimmed(kind, _loose(part, x), part, extra) for x in _many(raw.get(part))]
        for part, (kind, _) in PARTS.items()
    }
    own: dict[str, Any] = {
        "rev": 0,
        "language": str(raw.get("language") or "en")[:8],
        **{k: parts[k] for k in ("kinds", "values", "figures", "lists")},
    }
    if raw.get("region"):
        own["region"] = raw["region"]
    if parts["readings"]:
        own["readings"] = parts["readings"]
    leaves = [_trimmed(PageLeaves, x, "leaves", extra) for x in _many(raw.get("leaves"))]
    promise: PagePromise = {
        "bridge": PAGE_BRIDGE,
        "question": str(raw.get("question") or "").strip(),
        "answer": str(raw.get("answer") or ""),
        "reads": _names(raw.get("reads")),
        "figures": _keys(parts["figures"]),
        "lists": _keys(parts["lists"]),
        "changes": _names(raw.get("changes")),
        "leaves": cast("list[PageLeaves]", leaves),
        "open": [{"what": m["what"], "changes": m["changes"]} for m in missing if m["then"] != "guess"],
    }
    secrets = [_trimmed(PageKeptFrom, x, "kept_from", extra) for x in _many(raw.get("kept_from"))]
    if secrets:
        promise["kept_from"] = cast("list[PageKeptFrom]", secrets)
    if not check.faults(cast(OwnSet, own)):
        promise["reads"] = _enough(cast(OwnSet, own), promise["reads"])
        asked = [*promise["changes"].get("value", []), *uses.values(cast(OwnSet, own))]
        if asked:  # a value that is counted with is one they can fill in and put right
            promise["changes"]["value"] = list(dict.fromkeys(asked))
    return Stood(cast(OwnSet, own), promise), list(dict.fromkeys(extra))


def _enough(own: OwnSet, reads: dict[str, list[str]]) -> dict[str, list[str]]:
    """What the page reads, and with it what its rules need and what names a record: given less, it would
    count something else than the daemon does."""
    used = uses.fields(own)
    out = dict(reads)
    for k in own["kinds"]:
        if k["key"] in reads or k["key"] in used:
            wanted = [*reads.get(k["key"], []), k["title"], *used.get(k["key"], [])]
            out[k["key"]] = list(dict.fromkeys(wanted))
    return out


def _many(x: Any) -> list[Any]:
    return x if isinstance(x, list) else [] if x is None else [x]


def _keys(them: list[Any]) -> list[str]:
    return [str(x["key"]) for x in them if isinstance(x, dict) and "key" in x]


def _names(x: Any) -> dict[str, list[str]]:
    given = x if isinstance(x, dict) else {}
    return {str(k): [str(f) for f in _many(v)] for k, v in given.items()}


def _loose(part: str, x: Any) -> Any:
    """One order or one condition without its list around it, and an order written as its field alone: she
    writes them so, and they can mean nothing else."""
    if not isinstance(x, dict):
        return x
    out = dict(x)
    if part == "lists" and "order" in out:
        out["order"] = [{"by": o} if isinstance(o, str) else o for o in _many(out["order"])]
    for many in ("where", "unless"):
        if isinstance(out.get(many), dict):
            out[many] = [out[many]]
    return out


def _trimmed(kind: Any, value: Any, where: str, extra: list[str]) -> Any:
    """`value` with only the names its shape has; what may be left out and says nothing (null, "", [], false)
    is left out. A name nobody knows goes into `extra`, so that she hears of it."""
    origin = get_origin(kind)
    if origin in (typing.Union, types.UnionType) and isinstance(value, dict):
        kind = next(k for k in get_args(kind) if ("days" in typing.get_type_hints(k)) == ("days" in value))
    elif origin is list and isinstance(value, list):
        return [_trimmed(get_args(kind)[0], x, where, extra) for x in value]
    if not typing.is_typeddict(kind) or not isinstance(value, dict):
        return value
    named = f"{where}, {value.get('key') or value.get('word') or value.get('label') or 'one without a key'}"
    out: dict[str, Any] = {}
    hints = typing.get_type_hints(kind, include_extras=True)
    for name, x in value.items():
        if name in NOT_HERS:
            continue
        if name not in hints:
            extra.append(f'{named}: nobody reads "{str(name)[:40]}" there')
            continue
        inner = hints[name]
        if get_origin(inner) is NotRequired:
            if x is None or x is False or x in ("", [], {}):
                continue
            inner = get_args(inner)[0]
        out[name] = x if get_origin(inner) is Literal else _trimmed(inner, x, named, extra)
    return out


# --- what cannot hold ----------------------------------------------------------------------------------


def faults(own: OwnSet, promise: PagePromise, day: str) -> list[str]:
    """What cannot hold in a set, a line each, as she is told it: a rule that cannot be read, a figure nobody
    can know, a promise that names what is not there."""
    wrong = check.faults(own)
    if wrong:  # what the promise says of a set that cannot be read means nothing yet
        return wrong
    return list(dict.fromkeys([*_answers(own, promise), *_presses(own, promise), *_days(own, day)]))


def _answers(own: OwnSet, promise: PagePromise) -> Iterator[str]:
    figures = {f["key"]: f for f in own["figures"]}
    there: dict[str, Any] = {**figures, **{x["key"]: x for x in own["lists"]}}
    if not promise["question"]:
        yield "the page has no question"
    for what in ("figures", "lists"):
        known = {x["key"] for x in own[what]}
        for key in promise[what]:
            if key not in known:
                yield f'the page promises "{key}", and there is none among the {what}'
    found = there.get(promise["answer"])
    if found is None:
        yield f'"{promise["answer"]}" answers the page\'s question, and there is no such figure or list'
    elif "none" in found.get("rule", {}):
        yield f'"{promise["answer"]}" answers the page\'s question, and no rule can say it'
    elif "states" not in found:
        yield f'"{promise["answer"]}" answers the page\'s question and has no states: a sentence for each'
    for key, x in there.items():
        for state, sentence in x.get("states", {}).items():
            for hole in _HOLE.findall(sentence):
                if hole != "n":
                    yield f'"{key}", {state}: only {{n}} is filled in, not {{{hole[:40]}}}'
            if state == "unknown" and "{n}" in sentence:
                yield f'"{key}", unknown: there is no number to put in for {{n}}'


def _presses(own: OwnSet, promise: PagePromise) -> Iterator[str]:
    kinds = {k["key"]: {f["key"] for f in k["fields"]} for k in own["kinds"]}
    values = {v["key"] for v in own["values"]}
    for what, named in (("reads", promise["reads"]), ("changes", promise["changes"])):
        for kind, keys in named.items():
            if kind == "value" and what == "changes":
                known = values
            elif kind not in kinds:
                yield f'{what} names "{kind}", and there is no such kind'
                continue
            else:
                known = kinds[kind] | ({"+", "-"} if what == "changes" else set())
            for key in keys:
                if key not in known:
                    yield f'{what}, {kind}: there is no "{key}"'
    for key in uses.values(own):
        if key not in promise["changes"].get("value", []):
            yield f'the value "{key}" is counted with and no press may change it, so nobody can fill it in'
    for out in promise["leaves"]:
        if out.get("does") not in ("ask", "propose", "take") or not out.get("label"):
            yield "each of leaves has a label and does one of ask, propose, take"
        elif out["does"] == "propose" and not out.get("to"):
            yield f'"{out["label"]}" goes to somebody and does not say to whom'
    for one in promise.get("kept_from", []):
        who, until = one.get("who"), one.get("until")
        if not isinstance(who, str) or not who or not one.get("what"):
            yield "each of kept_from says who must not know, and of what"
            continue
        if until is not None and not (isinstance(until, str) and A_DAY.fullmatch(until)):
            yield f'kept_from, {who}: "until" is a day (2027-05-08)'
        for out in promise["leaves"]:
            if out.get("does") == "propose" and until is None and same_person(out.get("to"), who):
                yield f'"{out["label"]}" goes to {who}, who must not know of it'


def same_person(to: object, who: str) -> bool:
    """Whether a message goes to them: names are compared as they stand, nothing is guessed out of a text."""

    def named(x: object) -> str:
        return " ".join(str(x or "").split()).casefold()

    return named(who) in [named(one) for one in re.split(r"[,;&/\n\u060c\u061b]", str(to or ""))]


def spared(own: OwnSet, promise: PagePromise, some: Sequence[PageRow | PageRecord], day: str) -> set[str]:
    """Those of these records ("kind:key") that are somebody who must not know of something on that day, by
    their key or by the name they are called by."""
    who = [k["who"] for k in promise.get("kept_from", []) if "until" not in k or day < k["until"]]
    titles = {k["key"]: k["title"] for k in own["kinds"]}
    return {
        f"{r['kind']}:{r['key']}"
        for r in some
        if r["kind"] in titles
        and any(
            same_person(x, w)
            for w in who
            for x in (r["key"], r.get("fields", {}).get(titles[r["kind"]]))
            if x
        )
    }


def _days(own: OwnSet, day: str) -> Iterator[str]:
    """A day that is already past, written into a rule: it can never move, and the figure stays wrong."""
    said = [(f'figure "{f["key"]}"', f["rule"]) for f in own["figures"]]
    for where, rule in [*said, *((f'list "{x["key"]}"', x) for x in own["lists"])]:
        for found in sorted(set(_written(rule))):
            if found < day:
                yield f"{where}: {found} is written into the rule and is past; keep it as a value"


def _written(x: Any) -> Iterator[str]:
    if isinstance(x, list):
        for one in x:
            yield from _written(one)
    elif isinstance(x, dict):
        for one in x.values():
            yield from _written(one)
    elif isinstance(x, str) and A_DAY.fullmatch(x):
        yield x
