"""The 50 golden paths, replayed by the scripted engine (ADR 0080 §7, ADR 0091).

`golden.json` is a copy of docs/concepts/next-gen-ui/golden/paths.js (scripts/golden_buildup.mjs writes
it; tests/test_buildup_golden.py fails when it drifts). A path maps onto the plan a model writes, so the
replay passes the same validation door, the same locks and gates, as a real engine's plan. A sentence
picks its path by the words it shares with the path's request; a sentence no path tells gets a small
generic plan, so the simulated engine still builds anything up. Either way the build-up is labelled
simulated, and a replayed path carries `example` (its number, persona and research)."""

from __future__ import annotations

import json
import re
from functools import cache
from pathlib import Path
from typing import Any

#: How much of a sentence's words a path's request must share to be that path (Jaccard on words).
MATCH_MIN = 0.5

_WORD = re.compile(r"[a-z0-9]+")
_ROLES = (("source", "sources"), ("tile", "tiles"), ("output", "outputs"))
_OPS = ("is", "has", "not")


@cache
def paths() -> list[dict[str, Any]]:
    data: dict[str, Any] = json.loads((Path(__file__).parent / "golden.json").read_text(encoding="utf-8"))
    out: list[dict[str, Any]] = data["paths"]
    return out


def _words(text: str) -> set[str]:
    return {w for w in _WORD.findall(text.casefold()) if len(w) > 2}


def find(sentence: str) -> dict[str, Any] | None:
    """The golden path whose request the sentence is, or shares most words with (at least MATCH_MIN)."""
    said = _words(sentence)
    best: tuple[float, int] = (0.0, 0)
    for i, p in enumerate(paths()):
        theirs = _words(p["request"])
        score = len(said & theirs) / max(1, len(said | theirs))
        if score > best[0]:
            best = (score, i)
    return paths()[best[1]] if best[0] >= MATCH_MIN else None


def by_id(path_id: str) -> dict[str, Any] | None:
    return next((p for p in paths() if p["id"] == path_id), None)


def _conditions(when: Any) -> list[dict[str, str]]:
    out = []
    for c in when if isinstance(when, list) else [when]:
        op = next(k for k in _OPS if k in c)
        out.append({"question": c["q"], "op": op, "value": c[op]})
    return out


def _option(o: dict[str, Any]) -> dict[str, Any]:
    out = {"value": o["v"], "label": o["label"]}
    out.update({k: o[k] for k in ("adds", "drops", "required", "locked") if k in o})
    return out


def _question(q: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": q["id"],
        "module": q["module"],
        "kind": q["kind"],
        "ask": q["q"],
        "why": q["why"],
        "suggest": q["rec"] if q["kind"] == "multi" else [q["rec"]],
        "because": q["because"],
        "options": [_option(o) for o in q["options"]],
    }
    out.update({k: q[k] for k in ("statement", "ends") if k in q})
    if "when" in q:
        out["when"] = _conditions(q["when"])
    if "intake" in q:
        _intake(out, q["intake"], many=q["kind"] == "multi")
    return out


def _intake(out: dict[str, Any], intake: dict[str, Any], *, many: bool) -> None:
    """A question the person answers by looking at material (golden/intakes.js, ADR 0098): its registered
    kind and material, the intake's own words, and `many` when the golden question is a multi, so the
    door takes several values from it as it would from the multi."""
    out["kind"] = intake["kind"]
    for key in ("statement", "ends"):  # an assumption's and a scale's own words; the intake draws its own
        out.pop(key, None)
    out.update({k: intake[k] for k in ("ask", "why", "short") if k in intake})
    words = intake.get("options", {})
    for option in out["options"]:
        option.update(words.get(option["value"], {}))
    material = json.loads(json.dumps(intake["material"]))  # a copy: the cached paths stay as read
    if many:
        material.setdefault("extra", {})["many"] = True
    out["material"] = material


def draft(path: dict[str, Any]) -> dict[str, Any]:
    """The path as the plan a model writes: the contract's shape, without what the daemon computes."""
    parts = []
    for role, key in _ROLES:
        for it in path["blueprint"][key]:
            part = {"id": it["id"], "role": role, "label": it["label"]}
            part.update({k: it[k] for k in ("kind", "glyph", "gate") if k in it})
            if "when" in it:
                part["when"] = _conditions(it["when"])
            parts.append(part)
    out = {
        "title": path["title"],
        "request": path["request"],
        "domain": path["domain"],
        "profile": path["profile"],
        "intake": path["intake"],
        "archetype": path["archetype"],
        "questions": [_question(q) for q in path["questions"]],
        "parts": parts,
        "gates": path["gates"],
        "locks": path["locks"],
        "develop": path["develop"],
        "done": path["done"],
        "example": {"n": path["n"], "id": path["id"], "persona": path["persona"], "basis": path["basis"]},
    }
    if "twin" in path:
        out["twin"] = path["twin"]
    return out


def _cut(text: str, n: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1].rstrip(" ,;:.-") + "…"


def generic(sentence: str) -> dict[str, Any]:
    """A small plan for a sentence no golden path tells: what done looks like, where to read, who hears
    it and what happens after. Low stakes, nothing leaves the computer unsigned."""
    title = _cut(sentence.rstrip("?.! "), 40)
    return {
        "title": title,
        "request": " ".join(sentence.split()),
        "domain": "Anything",
        "profile": {
            "stakes": 1,
            "reversibility": 0,
            "unknowns": 1,
            "parties": 0,
            "sensitivity": 0,
            "recurrence": "one_off",
            "horizon": "weeks",
            "expertise": "practitioner",
            "evidence": ["text"],
        },
        "questions": [
            {
                "id": "goal",
                "module": "outcome",
                "kind": "choice",
                "ask": "What should you have at the end?",
                "short": "What you get",
                "why": "It decides the main panel and what I hand you.",
                "suggest": ["answer"],
                "because": "A short answer is the quickest way to see whether I understood you.",
                "options": [
                    {"value": "answer", "label": "A short answer, with my reasons"},
                    {"value": "plan", "label": "A plan with steps", "adds": ["steps", "plan"]},
                    {"value": "draft", "label": "A draft to send", "adds": ["draft"]},
                ],
            },
            {
                "id": "read",
                "module": "evidence",
                "kind": "multi",
                "ask": "Where can I read about it?",
                "short": "Sources",
                "why": "Everything is read-only. What I can read, I don't ask.",
                "suggest": ["you", "files"],
                "because": "Your own words and files on this computer never leave it.",
                "options": [
                    {"value": "you", "label": "What you tell me", "required": True},
                    {"value": "files", "label": "Files on this computer", "adds": ["files"]},
                    {"value": "mail", "label": "A mail thread", "adds": ["mail"]},
                ],
            },
            {
                "id": "after",
                "module": "after",
                "kind": "choice",
                "ask": "Once it is done, what happens to this workspace?",
                "short": "After",
                "why": "It decides what I keep.",
                "suggest": ["close"],
                "because": "A one-off is closed: access ends, the decisions stay.",
                "options": [
                    {"value": "close", "label": "Close it", "adds": ["archive"]},
                    {"value": "reuse", "label": "Keep it as a checklist", "adds": ["playbook"]},
                ],
            },
        ],
        "parts": [
            {"id": "said", "role": "source", "label": "What you tell me", "kind": "you"},
            {"id": "files", "role": "source", "label": "Files on this computer", "kind": "file"},
            {"id": "mail", "role": "source", "label": "Mail thread", "kind": "mail"},
            {"id": "notes", "role": "tile", "label": "What I found", "glyph": "doc"},
            {"id": "steps", "role": "tile", "label": "Steps", "glyph": "check"},
            {"id": "answer", "role": "output", "label": "An answer, with reasons"},
            {"id": "plan", "role": "output", "label": "A plan with steps"},
            {"id": "draft", "role": "output", "label": "A draft to send", "gate": True},
            {"id": "archive", "role": "output", "label": "Closed, decisions kept"},
            {"id": "playbook", "role": "output", "label": "A checklist for next time"},
        ],
        "gates": ["Anything sent on your behalf"],
        "locks": [],
        "develop": {"path": "close", "why": "A one-off: once it is done, access ends."},
        "done": ["You have what you asked for, with the reasons"],
    }
