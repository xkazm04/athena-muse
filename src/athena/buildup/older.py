"""Build-ups and playbooks kept before the picture questions went (ADR NEXT-up), read as they are now.

Four kinds of question (pick, calibrate, sort, place) were answered on material: pictures, samples, cards
or a map. Each answer named option values beside what was done on the material, so such a question reads as
the ordinary one over the same options, and its answer as the options chosen. A row is put right as it is
read; nothing goes over the ones a person has."""

from __future__ import annotations

from typing import Any

GONE = frozenset(("pick", "calibrate", "sort", "place"))


def _question(q: dict[str, Any], chosen: int) -> dict[str, Any]:
    out = {k: v for k, v in q.items() if k != "material"}
    if q.get("kind") in GONE:
        extra = (q.get("material") or {}).get("extra") or {}
        several = (
            q["kind"] == "sort"
            or extra.get("many") is True
            or len(q.get("suggest", [])) != 1
            or chosen > 1  # a playbook's question was kept without its material
        )
        out["kind"] = "multi" if several else "choice"
    return out


def _pair(plan: dict[str, Any], answers: list[dict[str, Any]]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    chosen = {a["question"]: len(a["values"]) for a in answers}
    questions = [_question(q, chosen.get(q["id"], 0)) for q in plan.get("questions", [])]
    said = [{k: v for k, v in a.items() if k != "payload"} for a in answers]
    return {**plan, "questions": questions}, said


def kept(row: dict[str, Any]) -> dict[str, Any]:
    """A kept build-up: its plan with its answers, and the round it grows from with those it remembers."""
    out = dict(row)
    for plan, answers in (("plan", "answers"), ("earlier", "memory")):
        if out.get(plan):
            out[plan], said = _pair(out[plan], out.get(answers) or [])
            if answers in out:
                out[answers] = said
    return out


def playbook(book: dict[str, Any]) -> dict[str, Any]:
    """A kept playbook, which holds its questions and answers itself."""
    out, out["answers"] = _pair(book, book.get("answers", []))
    return out
