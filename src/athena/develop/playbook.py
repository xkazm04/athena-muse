"""A Reuse playbook (ADR 0081, ADR 0094): a delivered project's shape, never its person.

`make` (pure) keeps what the work looks like: where it reads (the kinds of source, counted, never which
account, page or file), its panels (each named from what it counts, never from the report's own words,
which were written over the records), what waits for a signature, its limits and the kinds of record it
keeps. From a signed build-up (ADR 0080) it keeps the plan's parts, questions (without the samples a
question showed), gates, locks and the answers as option values, without the person's notes or what
they marked. It never holds a record, a file, a memory, a receipt, the conversation, the people in it or
when anything happened, and says so in `left_out`, in plain words.

The plan wrote its words from the person's own sentence, so every one that is kept is listed (`words`,
ADR NEXT-af): shown before the signature, each theirs to change (`reword`). Its ids are renumbered and the
dates and places a part stood at are dropped, so nothing of theirs stays where it is not shown.

`Playbooks` keeps them on this computer (`reuse_playbooks`, no project's id, so a playbook outlives the
project it came from). A build-up starts from one (`POST /buildups` with `reuses`, `athena.buildup.session`).
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import TYPE_CHECKING, Any, cast

from athena.buildup import plan as plans
from athena.buildup import rules
from athena.codes import Said, codes, said, texts
from athena.contracts import (
    ASK_TEXT_MAX,
    BUILDUP_TITLE_MAX,
    CATALOG,
    NAME_MAX,
    OPTION_LABEL_MAX,
    PART_LABEL_MAX,
    Answer,
    Block,
    KeptWord,
    KeptWordRole,
    PartGlyph,
    PartSourceKind,
    PlanPart,
    Question,
    ReusePlaybook,
)
from athena.develop import words as said_words
from athena.develop.decisions import ANSWER
from athena.develop.history import History
from athena.errors import ApiError
from athena.own import words as own_words
from athena.rulebook import SIGNED

if TYPE_CHECKING:
    from athena.app import Daemon

PREFIX = "rpb_"
LISTED_MAX = 200

#: A report part's drawing on the blueprint, by its kind.
GLYPHS: dict[str, PartGlyph] = {
    "stat": "gauge",
    "trend": "spark",
    "queue": "list",
    "pipeline": "steps",
    "list": "list",
    "thread": "doc",
    "cards": "gallery",
    "callout": "doc",
    "range": "range",
    "distribution": "dist",
    "error_cost": "curve",
}
KIND_WORDS = {
    "stat": "A figure",
    "trend": "A trend",
    "queue": "A queue",
    "pipeline": "A pipeline",
    "list": "A list",
    "thread": "Threads",
    "cards": "Cards to sign",
    "callout": "A note",
    "range": "A range",
    "distribution": "A spread",
    "error_cost": "What errors cost",
}
#: What each kind of outside source is called on the playbook: the kind, never the account or the page.
SOURCES: dict[str, tuple[PartSourceKind, str]] = {
    "connector": ("app", "Connected accounts"),
    "app": ("app", "Apps"),
    "site": ("web", "Web pages"),
    "file": ("file", "Your files"),
}

ALWAYS_LEFT_OUT = (said("develop.left.history"), said("develop.left.people"))


def _cut(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def tile_label(block: Block) -> str:
    """A panel named from what it counts (its kind and binding), never from its title, which the model wrote
    over the project's records."""
    binding = block.get("binding")
    if binding is None:
        return KIND_WORDS.get(block["kind"], "A panel")
    kind = binding["kind"]
    agg = binding.get("agg", "count")
    field = binding.get("field")
    if agg == "count":
        return _cut(f"How many {kind} records", PART_LABEL_MAX)
    if agg == "sum":
        return _cut(f"Total {field or 'value'} of {kind} records", PART_LABEL_MAX)
    if agg == "series":
        return _cut(f"{field or kind} over time", PART_LABEL_MAX).capitalize()
    return _cut(f"Latest {field or kind}", PART_LABEL_MAX)


def _sources(h: History) -> list[PlanPart]:
    refs: dict[str, set[str]] = {}
    for c in h.copies:
        refs.setdefault(c.kind, set()).add(c.ref or c.kind)
    for a in h.access:
        if a.kind == "site":
            refs.setdefault("site", set()).add(a.ref)
        elif a.kind == "app":
            refs.setdefault("app", set()).add(a.ref)
    if h.files:
        refs.setdefault("file", set()).add("files")
    out: list[PlanPart] = []
    for origin, (kind, label) in SOURCES.items():
        if origin not in refs:
            continue
        n = len(refs[origin]) if origin != "file" else h.files
        detail = said_words.count(n, "file") if origin == "file" else said_words.count(n, "source")
        out.append(
            {"id": f"source-{origin}", "role": "source", "label": label, "kind": kind, "detail": detail}
        )
    return out


def _tiles(h: History) -> list[PlanPart]:
    """The panels of its report, and one for each kind it keeps of its own: its name and nothing it holds."""
    own: list[PlanPart] = [
        {
            "id": f"own-{n}",
            "role": "tile",
            "label": _cut(f"How many {name}", PART_LABEL_MAX),
            "glyph": "list",
        }
        for n, (name, _) in enumerate(own_words.counts(h.own) if h.own else [], start=1)
    ]
    return [*_report_tiles(h), *own]


def _report_tiles(h: History) -> list[PlanPart]:
    if h.report is None:
        return [
            {
                "id": f"tile-{k}",
                "role": "tile",
                "label": _cut(f"How many {k} records", PART_LABEL_MAX),
                "glyph": "list",
            }
            for k in h.kinds
        ]
    out: list[PlanPart] = []
    for i, block in enumerate(h.report["spec"]["blocks"], start=1):
        part: PlanPart = {
            "id": f"tile-{i}",
            "role": "tile",
            "label": tile_label(block),
            "glyph": GLYPHS.get(block["kind"], "question"),
            "layout": {"w": max(1, min(12, int(block["span"])))},
        }
        out.append(part)
    return out


def gated(h: History) -> list[str]:
    """The actions that waited for the person's signature here, as the catalogue names them."""
    return [a for a in h.gates if a in SIGNED and CATALOG.get(a) == "gated"]


def _outputs(h: History) -> list[PlanPart]:
    return [
        {
            "id": f"out-{a}",
            "role": "output",
            "label": _cut(SIGNED[a][0], PART_LABEL_MAX),  # type: ignore[index]
            "gate": True,
        }
        for a in gated(h)
    ]


def left_out(h: History) -> list[Said]:
    """What the playbook leaves behind, in plain words, with how much of each the project holds."""
    out: list[Said] = []
    if h.records:
        out.append(said("develop.left.records", n=h.records))
    if h.files:
        out.append(said("develop.left.files", n=h.files))
    memories = h.held.facts + h.held.episodes
    if memories:
        out.append(said("develop.left.memories", n=memories))
    if h.receipts_total:
        out.append(said("develop.left.receipts", n=h.receipts_total))
    if h.turns:
        out.append(said("develop.left.turns", n=h.turns))
    if h.buildup is not None:
        out.append(said("develop.left.notes"))
    out.extend(ALWAYS_LEFT_OUT)
    return out


def _question(q: Question) -> Question:
    """A question without the samples it showed (a scan, a candidate, a place): those are the person's."""
    return cast("Question", {k: v for k, v in q.items() if k != "material"})


def _answer(a: Answer, made: str) -> Answer:
    """An answer as option values only: never the person's note, what they marked or when they gave it."""
    return cast("Answer", {**{k: v for k, v in a.items() if k not in ("note", "payload")}, "at": made})


def title_of(h: History) -> str:
    return _cut(f"{h.space['name']} playbook", BUILDUP_TITLE_MAX)


def _placed(part: dict[str, Any]) -> dict[str, Any]:
    """A part or an option's change without the date or place it stood at (`layout.at`)."""
    layout = {k: v for k, v in part.pop("layout", {}).items() if k != "at"}
    return {**part, "layout": layout} if layout else part


def _renumbered(
    parts: list[dict[str, Any]], questions: list[dict[str, Any]], answers: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """The plan under ids of its own (`p1`, `q1`, `o1`): the model wrote its ids from the person's words
    too. The values that say how a project lives on (`rules.AFTER_PATHS`) keep their meaning."""
    part = {p["id"]: f"p{i}" for i, p in enumerate(parts, start=1)}
    asked = {q["id"]: f"q{i}" for i, q in enumerate(questions, start=1)}
    value = {
        q["id"]: {
            o["value"]: o["value"]
            if q.get("module") == "after" and o["value"] in rules.AFTER_PATHS
            else f"o{i}"
            for i, o in enumerate(q["options"], start=1)
        }
        for q in questions
    }

    def when(item: dict[str, Any]) -> dict[str, Any]:
        if "when" not in item:
            return item
        conditions = [
            {**c, "question": asked[c["question"]], "value": value[c["question"]].get(c["value"], c["value"])}
            for c in item["when"]
            if c["question"] in asked
        ]
        return {**item, "when": conditions}

    def option(qid: str, o: dict[str, Any]) -> dict[str, Any]:
        out = {**o, "value": value[qid][o["value"]]}
        for key in ("adds", "drops"):
            if key in o:
                out[key] = [part[x] for x in o[key] if x in part]
        if "changes" in o:
            out["changes"] = [
                _placed({**c, "part": part[c["part"]]}) for c in o["changes"] if c["part"] in part
            ]
        return out

    return (
        [when(_placed({**p, "id": part[p["id"]]})) for p in parts],
        [
            when(
                {
                    **q,
                    "id": asked[q["id"]],
                    "suggest": [value[q["id"]].get(v, v) for v in q["suggest"]],
                    "options": [option(q["id"], o) for o in q["options"]],
                }
            )
            for q in questions
        ],
        [
            {
                **a,
                "question": asked[a["question"]],
                "values": [value[a["question"]].get(v, v) for v in a["values"]],
            }
            for a in answers
            if a["question"] in asked
        ],
    )


def make(h: History, *, playbook_id: str, made: str, forget: frozenset[str] = frozenset()) -> ReusePlaybook:
    """The project's shape, from its signed build-up when it has one, else from its own history. Pure.
    An answer the person forgot (`forget`, question ids, besides those the review marks forgotten) is
    not a default: its question is asked afresh."""
    out: ReusePlaybook
    left = left_out(h)
    if h.spec is not None:
        plan: dict[str, Any] = dict(h.buildup.get("plan") or {}) if h.buildup is not None else {}
        carried = h.review["decisions"] if h.review is not None else []
        gone = forget | {d["id"].removeprefix(ANSWER) for d in carried if d["forgotten"]}
        planned = plan.get("parts") or [
            {k: v for k, v in p.items() if k != "state"} for p in h.spec["blueprint"]["parts"]
        ]
        given = h.buildup["answers"] if h.buildup is not None else []
        parts, questions, answers = _renumbered(
            cast("list[dict[str, Any]]", planned),
            [cast("dict[str, Any]", _question(q)) for q in plan.get("questions", [])],
            [cast("dict[str, Any]", _answer(a, made)) for a in given if a["question"] not in gone],
        )
        out = {
            "id": playbook_id,
            "title": title_of(h),
            "made": made,
            "made_from": h.space["name"],
            "intake": h.spec["intake"],
            "archetype": h.spec["archetype"],
            "parts": cast("list[PlanPart]", parts),
            "questions": cast("list[Question]", questions),
            "gates": list(h.spec["gates"]),
            "locks": list(h.spec["locks"]),
            "answers": cast("list[Answer]", answers),
            "left_out": texts(left),
            "runs": 0,
            "left_out_code": codes(left),
        }
    else:
        out = {
            "id": playbook_id,
            "title": title_of(h),
            "made": made,
            "made_from": h.space["name"],
            "intake": "converse",  # FRAMEWORK §5: it was made in conversation, not built up
            "archetype": "flow",  # FRAMEWORK §6: sources into panels into what you get
            "parts": [*_sources(h), *_tiles(h), *_outputs(h)],
            "questions": [],
            "gates": [f"{SIGNED[a][0]}: waits for your signature." for a in gated(h)],  # type: ignore[index]
            "locks": [],
            "answers": [],
            "left_out": texts(left),
            "runs": 0,
            "left_out_code": codes(left),
        }
    if h.kinds:
        out["kinds"] = list(h.kinds)
    if h.caps:
        out["caps"] = dict(h.caps)  # type: ignore[typeddict-item]
    # a copy: rewording it never writes into the project's plan or workspace
    return cast("ReusePlaybook", json.loads(json.dumps(out)))


#: Where one string is kept: its id, its role, its most characters, and the holder and key that hold it.
Slot = tuple[str, KeptWordRole, int, Any, Any]


def _slots(book: ReusePlaybook) -> Iterator[Slot]:
    """Every string of the playbook that was written for this project, in the order it has them."""

    def at(holder: Any, key: Any, where: str, role: KeptWordRole, limit: int) -> Iterator[Slot]:
        if isinstance(key, int) or holder.get(key):
            yield where, role, limit, holder, key

    def part(p: Any, where: str) -> Iterator[Slot]:
        yield from at(p, "label", f"{where}.label", "part", PART_LABEL_MAX)
        yield from at(p, "detail", f"{where}.detail", "detail", plans.TEXT_MAX)
        yield from at(p.get("layout", {}), "group", f"{where}.group", "detail", plans.SHORT_MAX)

    raw = cast("dict[str, Any]", book)
    yield from at(raw, "title", "title", "title", BUILDUP_TITLE_MAX)
    yield from at(raw, "made_from", "from", "title", NAME_MAX)
    for p in raw["parts"]:
        yield from part(p, f"part.{p['id']}")
    for q in raw["questions"]:
        where = f"q.{q['id']}"
        yield from at(q, "ask", f"{where}.ask", "question", ASK_TEXT_MAX)
        yield from at(q, "short", f"{where}.short", "question", plans.SHORT_MAX)
        for key in ("why", "because", "statement"):
            yield from at(q, key, f"{where}.{key}", "question", plans.TEXT_MAX)
        for i in range(len(q.get("ends", []))):
            yield from at(q["ends"], i, f"{where}.end{i}", "option", plans.SHORT_MAX)
        for o in q["options"]:
            here = f"{where}.{o['value']}"
            yield from at(o, "label", f"{here}.label", "option", OPTION_LABEL_MAX)
            yield from at(o, "short", f"{here}.short", "option", plans.SHORT_MAX)
            yield from at(o, "detail", f"{here}.detail", "detail", plans.TEXT_MAX)
            yield from at(o, "says", f"{here}.says", "detail", plans.TEXT_MAX)
            yield from at(o, "locked", f"{here}.locked", "rule", plans.TEXT_MAX)
            for i, change in enumerate(o.get("changes", [])):
                yield from part(change, f"{here}.change{i}")
    for key in ("gates", "locks"):
        for i in range(len(raw[key])):
            yield from at(raw[key], i, f"{key}.{i}", "rule", plans.TEXT_MAX)


def _shown(book: ReusePlaybook) -> dict[str, tuple[str, KeptWordRole, int]]:
    """Each kept string once, by its words: its first id and role, and the narrowest of its limits, so a
    change reaches every place the same words stand."""
    out: dict[str, tuple[str, KeptWordRole, int]] = {}
    for where, role, limit, holder, key in _slots(book):
        word = holder[key]
        first = out.get(word, (where, role, limit))
        out[word] = (first[0], first[1], min(first[2], limit))
    return out


def words(book: ReusePlaybook) -> list[KeptWord]:
    """Every word the playbook would keep, with its role."""
    return [{"id": where, "role": role, "words": word} for word, (where, role, _) in _shown(book).items()]


def reword(book: ReusePlaybook, changes: object) -> None:
    """The person's words in place of the shown ones, by KeptWord.id, wherever each stands."""
    if not isinstance(changes, dict):
        raise ApiError("bad_request", "send the changed words by their ids")
    known = {where: (word, limit) for word, (where, _, limit) in _shown(book).items()}
    new: dict[str, str] = {}
    for where, value in changes.items():
        if where not in known:
            raise ApiError("bad_request", "one of the changed words is not one the playbook keeps")
        old, limit = known[where]
        text = " ".join(value.split()) if isinstance(value, str) else ""
        if not 1 <= len(text) <= max(limit, len(old)):
            raise ApiError("bad_request", f"each kept word takes 1 to {limit} characters")
        new[old] = text
    for _, _, _, holder, key in list(_slots(book)):
        holder[key] = new.get(holder[key], holder[key])


class Playbooks:
    """The Reuse playbooks on this computer (`reuse_playbooks`): newest first."""

    def __init__(self, daemon: Daemon) -> None:
        self._daemon = daemon

    @staticmethod
    def _of(row: Any) -> ReusePlaybook:
        body = cast("ReusePlaybook", json.loads(row["body"]))
        body["runs"] = int(row["runs"])
        return body

    def list(self) -> list[ReusePlaybook]:
        rows = self._daemon.store.query(
            "SELECT body, runs FROM reuse_playbooks ORDER BY made DESC, rowid DESC LIMIT ?", (LISTED_MAX,)
        )
        return [self._of(r) for r in rows]

    def get(self, playbook_id: str) -> ReusePlaybook:
        rows = self._daemon.store.query("SELECT body, runs FROM reuse_playbooks WHERE id = ?", (playbook_id,))
        if not rows:
            raise ApiError("unknown_ref", "there is no such playbook")
        return self._of(rows[0])

    def save(self, playbook: ReusePlaybook) -> ReusePlaybook:
        """Keeps one; inside a caller's transaction it commits with the signature that made it."""
        self._daemon.store.run(
            "INSERT INTO reuse_playbooks(id, title, made, body, runs) VALUES (?,?,?,?,?)",
            (playbook["id"], playbook["title"], playbook["made"], json.dumps(playbook), playbook["runs"]),
        )
        return playbook

    def delete(self, playbook_id: str) -> None:
        if not self._daemon.store.run("DELETE FROM reuse_playbooks WHERE id = ?", (playbook_id,)):
            raise ApiError("unknown_ref", "there is no such playbook")

    def ran(self, playbook_id: str) -> None:
        self._daemon.store.run("UPDATE reuse_playbooks SET runs = runs + 1 WHERE id = ?", (playbook_id,))
