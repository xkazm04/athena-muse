"""A Reuse playbook (ADR 0081, ADR 0094): a delivered project's shape, never its person.

`make` (pure) keeps what the work looks like: where it reads (the kinds of source, counted, never which
account, page or file), its panels (each named from what it counts, never from the report's own words,
which were written over the records), what waits for a signature, its limits and the kinds of record it
keeps. From a signed build-up (ADR 0080) it keeps the plan's parts, questions (without the samples a
question showed), gates, locks and the answers as option values, without the person's notes or what
they marked. It never holds a record, a file, a memory, a receipt, the conversation, the people in it or
when anything happened, and says so in `left_out`, in plain words.

`Playbooks` keeps them on this computer (`reuse_playbooks`, no project's id, so a playbook outlives the
project it came from). `start` makes the next run: a new project from the shape (its name, kinds of
record and limits), with no access: its sources are asked for again, as a build-up asks for them.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, cast

from athena.contracts import (
    BRIEF_MAX,
    BUILDUP_TITLE_MAX,
    CATALOG,
    NAME_MAX,
    PART_LABEL_MAX,
    Answer,
    Block,
    PartGlyph,
    PartSourceKind,
    PlanPart,
    Question,
    ReusePlaybook,
    ReuseStarted,
)
from athena.develop import words
from athena.develop.decisions import ANSWER
from athena.develop.history import History, put_state
from athena.errors import ApiError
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

ALWAYS_LEFT_OUT = (
    "Who did what, and when: the playbook keeps no history.",
    "The people in it and anything they wrote.",
)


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
        detail = words.count(n, "file") if origin == "file" else words.count(n, "source")
        out.append(
            {"id": f"source-{origin}", "role": "source", "label": label, "kind": kind, "detail": detail}
        )
    return out


def _tiles(h: History) -> list[PlanPart]:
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


def left_out(h: History) -> list[str]:
    """What the playbook leaves behind, in plain words, with how much of each the project holds."""
    out: list[str] = []
    if h.records:
        out.append(f"Its {words.count(h.records, 'record revision')}, and where each came from.")
    if h.files:
        out.append(f"Its {words.count(h.files, 'file')}.")
    memories = h.held.facts + h.held.episodes
    if memories:
        out.append(f"What Athena remembers of it: {words.count(memories, 'memory', 'memories')}.")
    if h.receipts_total:
        out.append(f"Its {words.count(h.receipts_total, 'receipt')} of what was done.")
    if h.turns:
        out.append(f"The conversation: {words.count(h.turns, 'message')}.")
    if h.buildup is not None:
        out.append("Your notes on each answer, and what you marked on the samples.")
    out.extend(ALWAYS_LEFT_OUT)
    return out


def _question(q: Question) -> Question:
    """A question without the samples it showed (a scan, a candidate, a place): those are the person's."""
    return cast("Question", {k: v for k, v in q.items() if k != "material"})


def _answer(a: Answer) -> Answer:
    """An answer as option values only: never the person's note or what they marked."""
    return cast("Answer", {k: v for k, v in a.items() if k not in ("note", "payload")})


def title_of(h: History) -> str:
    return _cut(f"{h.space['name']} playbook", BUILDUP_TITLE_MAX)


def make(h: History, *, playbook_id: str, made: str, forget: frozenset[str] = frozenset()) -> ReusePlaybook:
    """The project's shape, from its signed build-up when it has one, else from its own history. Pure.
    An answer the person forgot (`forget`, question ids, besides those the review marks forgotten) is
    not a default: its question is asked afresh."""
    out: ReusePlaybook
    if h.spec is not None:
        plan = h.buildup.get("plan") if h.buildup is not None else None
        carried = h.review["decisions"] if h.review is not None else []
        gone = forget | {d["id"].removeprefix(ANSWER) for d in carried if d["forgotten"]}
        out = {
            "id": playbook_id,
            "title": title_of(h),
            "made": made,
            "made_from": h.space["name"],
            "intake": h.spec["intake"],
            "archetype": h.spec["archetype"],
            "parts": [
                cast("PlanPart", {k: v for k, v in p.items() if k != "state"})
                for p in h.spec["blueprint"]["parts"]
            ],
            "questions": [_question(q) for q in plan["questions"]] if plan is not None else [],
            "gates": list(h.spec["gates"]),
            "locks": list(h.spec["locks"]),
            "answers": [_answer(a) for a in h.buildup["answers"] if a["question"] not in gone]
            if h.buildup is not None
            else [],
            "left_out": left_out(h),
            "runs": 0,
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
            "left_out": left_out(h),
            "runs": 0,
        }
    if h.kinds:
        out["kinds"] = list(h.kinds)
    if h.caps:
        out["caps"] = dict(h.caps)  # type: ignore[typeddict-item]
    return out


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


def _name_from(sentence: str, fallback: str) -> str:
    text = " ".join(sentence.split())
    if not text:
        return _cut(fallback, NAME_MAX)
    if len(text) <= NAME_MAX:
        return text
    cut = text[: NAME_MAX - 1].rsplit(" ", 1)[0] or text[: NAME_MAX - 1]
    return cut.rstrip(" ,.;:") + "…"


def start(daemon: Daemon, playbook_id: str, body: dict[str, Any]) -> ReuseStarted:
    """The next run: a new project from the playbook's shape (its name from the new sentence, the kinds of
    record it keeps and its limits), in one transaction with the run counted on the playbook. No access
    is carried over: the new project asks for its sources again."""
    sentence = body.get("sentence", "")
    if not isinstance(sentence, str):
        raise ApiError("bad_request", "the sentence must be text")
    if len(sentence) > BRIEF_MAX:
        raise ApiError("bad_request", f"the sentence is over {BRIEF_MAX} characters")
    books = Playbooks(daemon)
    with daemon.store.tx():
        playbook = books.get(playbook_id)  # unknown_ref first
        space = daemon.spaces.create(
            {"name": _name_from(sentence, playbook["made_from"]), "brief": " ".join(sentence.split())}
        )
        if playbook.get("kinds"):
            daemon.records.set_kinds(space["id"], {"kinds": list(playbook.get("kinds", []))})
        caps = playbook.get("caps")
        if caps:
            daemon.spend.set_caps(space["id"], dict(caps))
        put_state(daemon, space["id"], {"reuses": {"id": playbook["id"], "title": playbook["title"]}})
        books.ran(playbook_id)
    return {"space": daemon.spaces.get(space["id"]), "playbook": books.get(playbook_id)}
