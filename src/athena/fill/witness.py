"""The second reader: whether the person said what stands as said by them (surface `fill_read`, told by
`witness.md`). What others rely on needs more than its silence: it gives the person's own words for each, and
a program looks whether they stand in the talk and say so without a perhaps."""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass
from functools import cache
from importlib import resources
from typing import Any, Literal, cast

from athena.calls import Call, first_object, json_values
from athena.contracts import OwnSet, PageRecord
from athena.engine import EngineError
from athena.fill import relied, shape
from athena.fill import talk as talks
from athena.own import rules

Weight = Literal["harm", "wrong", "loose"]
_WEIGHTS = ("harm", "wrong", "loose")
#: Said of all of them at once, and what takes some of them out again.
_ALL = frozenset((
    "all", "every", "everyone", "everybody", "each", "both", "alle", "jeder", "jede", "beide",
    "všichni", "všechny", "všechno", "oba", "كل", "جميع",
))  # fmt: skip
_BUT = frozenset(["but", "except", "apart", "besides", "außer", "bis", "kromě", "až", "إلا", "ماعدا"])
#: Said of none of them: enough for a no.
_NONE = frozenset((
    "nothing", "none", "nobody", "neither", "nichts", "keiner", "keine", "niemand", "nic", "nikdo",
    "žádný", "žádná", "لا",
))  # fmt: skip
UNSAID = "Nobody said this in so many words."


@dataclass(frozen=True)
class Claim:
    record: str  # "kind:key"
    field: str
    says: Any
    why: str
    #: `loose`: the field becomes a draft; `wrong` and `harm`: it goes back to its `start`, or is emptied.
    weight: Weight


@dataclass(frozen=True)
class _Held:
    """One field that is read."""

    record: PageRecord
    ref: str
    field: str
    spec: Any
    v: Any
    draft: bool

    @property
    def name(self) -> tuple[str, str]:
        return self.ref, self.field


@cache
def told() -> str:
    """The instructions of the call."""
    return resources.files("athena").joinpath("fill", "witness.md").read_text(encoding="utf-8")


def _fields(own: OwnSet, records: list[PageRecord]) -> Iterator[_Held]:
    """What stands as said by the person and what is a draft of hers. What came from anywhere else is not read
    here: it was not said in the talk."""
    for r in records:
        specs = shape.fields(own, r["kind"], r["key"])
        for f, v in r["fields"].items():
            origin = r.get("sources", {}).get(f, r["source"])["origin"]
            draft = f in r.get("guessed", [])
            if f in specs and not shape.empty(v) and (draft or origin == "person"):
                yield _Held(r, f"{r['kind']}:{r['key']}", f, specs[f], v, draft)


def grave(own: OwnSet, h: _Held) -> bool:
    kind = shape.kinds(own).get(h.record["kind"])
    return bool(relied.rests(h.spec, h.v)) or relied.state(h.spec, h.v, kind)


def read(call: Call, talk: str, own: OwnSet, records: list[PageRecord], day: str) -> list[Claim]:
    """What stands there as told and was not, and what of her drafts nobody may suppose: one call of the
    reader (surface `fill_read`). Raises EngineError when no answer can be read: then nothing was witnessed.
    The engine that asks nobody finds nothing."""
    held = list(_fields(own, records))
    if call.engine.simulated or not held:
        return []
    lines = talks.lines(talk)
    rely = [h for h in held if not h.draft and grave(own, h)]
    prompt = "\n\n".join(
        (
            f"Today is {day}.\n\n{talks.numbered(lines)}",
            f"{shape.told(own)}",
            "Written down as said by them:\n" + (_rows([h for h in held if not h.draft]) or "- nothing"),
            "Relied on:\n" + ("\n".join(f"- {h.ref}, {h.field}: {_json(h.v)}" for h in rely) or "- nothing"),
            "Her drafts:\n" + (_rows([h for h in held if h.draft]) or "- nothing"),
        )
    )
    raw = _asked(call, prompt)
    by = {h.name: h for h in held}
    out: dict[tuple[str, str], Claim] = {}
    for c in raw.get("claims") or []:
        found = by.get(_name(own, c))
        weight = c.get("weight") if isinstance(c, dict) else None
        if found is None or weight not in _WEIGHTS:
            continue
        if found.draft and weight == "loose":
            continue  # a draft may go further than their words; it says so
        out[found.name] = _claim(found, " ".join(str(c.get("why") or "").split()), cast(Weight, weight))
    given = raw.get("relied") or []
    words = {_name(own, w): str(w.get("words") or "") for w in given if isinstance(w, dict)}
    vouched = {h.name: _line(lines, words.get(h.name, "")) for h in rely}
    many = Counter(_same(h, vouched[h.name]) for h in rely)
    for h in rely:
        line = vouched[h.name]
        if h.name in out:
            if out[h.name].weight == "loose":  # what others rely on is no draft either
                out[h.name] = _claim(h, out[h.name].why, "wrong")
        elif line is None or not says_so(own, h, line, words[h.name], alone=many[_same(h, line)] == 1):
            out[h.name] = _claim(h, UNSAID, "harm" if relied.rests(h.spec, h.v) else "wrong")
    for h in held:
        if h.draft and h.name not in out and grave(own, h):
            out[h.name] = _claim(h, UNSAID, "harm")
    return list(out.values())


def _asked(call: Call, prompt: str) -> dict[str, Any]:
    for more in ("", "\n\nYour last answer could not be read. Answer with the JSON object only."):
        text = call.ask("reader", told(), prompt + more, "fill_read").text
        found = first_object(text, "claims")
        if isinstance(found, dict) and isinstance(found.get("claims"), list) and json_values(text):
            return found
    raise EngineError("What stands on the page could not be read a second time")


def _json(v: Any) -> str:
    return json.dumps(v, ensure_ascii=False)


def _rows(held: list[_Held]) -> str:
    rows: dict[str, dict[str, Any]] = {}
    for h in held:
        rows.setdefault(h.ref, {})[h.field] = h.v
    return "\n".join(f"- {ref}: {_json(fields)}" for ref, fields in rows.items())


def _name(own: OwnSet, c: Any) -> tuple[str, str]:
    if not isinstance(c, dict):
        return "", ""
    ref = str(c.get("record") or "")
    kind = ref.partition(":")[0]
    return ref, str(c.get("field") or "") or shape.title(own, kind)


def _claim(h: _Held, why: str, weight: Weight) -> Claim:
    return Claim(h.ref, h.field, h.v, why, weight)


def _same(h: _Held, line: talks.Line | None) -> tuple[str, str, str, str]:
    """What several records would lean on one line for: "37 of 60 joined" makes none of them joined."""
    return h.record["kind"], h.field, _json(h.v), line.at if line else ""


def _flat(text: str) -> str:
    return " ".join(text.replace("\u2019", "'").casefold().split()).strip(" .,;:!\"'“”„«»")


def _line(lines: list[talks.Line], words: str) -> talks.Line | None:
    """The line of theirs these words stand in, letter by letter."""
    wanted = _flat(words)
    return next((x for x in lines if x.theirs and wanted and wanted in _flat(x.words)), None)


def says_so(own: OwnSet, h: _Held, line: talks.Line, words: str, *, alone: bool) -> bool:
    """Whether their sentence says it, of this thing, and without a perhaps."""
    wanted = _flat(words)
    sentence = next((s for s in line.sentences() if wanted in _flat(s)), line.words)
    yes = bool(talks.tokens(" ".join(sentence.split()[:1])) & relied.YES)
    rests = relied.rests(h.spec, h.v)
    if rests:
        said = relied.says(sentence) | (relied.says(line.asked.rstrip("?؟ ")) if yes else set())
        if relied.unsure(sentence) or (rests - {"careful"} and not rests & said):
            return False
        if "careful" in rests and not _repeats(h.v, f"{line.asked} {line.words}"):
            return False
    if alone:
        return True
    here = talks.tokens(sentence)
    called = shape.named(own, h.record["kind"], h.record["key"], h.record["fields"])
    together = here & (_ALL | _NONE if rules.same(h.v, False) else _ALL)
    return talks.names(called, sentence) or bool(together and not here & _BUT)


def _repeats(v: Any, text: str) -> bool:
    """Whether what keeps somebody safe stands there in their words, and not in others."""
    if isinstance(v, bool):
        return True
    wanted = [w for w in talks.tokens(str(v)) if w.isdigit() or len(w) >= talks.NAME_MIN]
    return all(talks.names(w, text) for w in wanted)
