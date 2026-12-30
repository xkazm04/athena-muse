"""The decisions a delivered project carries (What I'll remember): the answers of its signed build-up, the
cards the person signed or declined, and the rules its signed plan keeps.

Each is listed with a revision of what it says (ADR 0058), so a call names the words it saw. An answer is
the person's to forget: forgotten, it no longer carries into the next build-up when the project grows
(`forgotten`, read by the build-up engine), nor into a playbook as a default. A card and a rule are fixed:
a signature stays on record and a rule holds whatever is remembered, so forgetting never unlocks
anything. What was forgotten is kept per signed build-up in the project's develop state, so a project
grown and signed again starts its own answers afresh.

Only reads and one write; the delivery review lists and applies them (`delivery.review`, `delivery.apply`).
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any

from athena import clock, memory_told
from athena.contracts import REVIEW_CARDS, Answer, BuildUp, KeepDecision, WorkspaceSpec
from athena.develop import workspace
from athena.memory import memory_sha

if TYPE_CHECKING:
    from athena.app import Daemon

ANSWER, CARD, RULE = "answer:", "card:", "rule:"
FORGOTTEN_KEY = "forgotten"  # in develop_state: {buildup id: [question ids]}
REV_LEN = 16
ANSWERS_MAX = 12  # a plan writes at most this many questions (buildup/plan.py QUESTIONS_MAX)


def is_decision(item_id: str) -> bool:
    """Whether an id a review call names is a decision's rather than a memory's."""
    return item_id.startswith((ANSWER, CARD, RULE))


def _rev(*said: Any) -> str:
    return memory_sha(json.dumps(said, ensure_ascii=False, sort_keys=True))[:REV_LEN]


def _state(daemon: Daemon, space_id: str) -> dict[str, Any]:
    rows = daemon.store.query("SELECT body FROM develop_state WHERE space_id = ?", (space_id,))
    body = json.loads(rows[0]["body"]) if rows else {}
    return body if isinstance(body, dict) else {}


def forgotten(daemon: Daemon, space_id: str, buildup_id: str) -> set[str]:
    """The question ids of a signed build-up whose answers the person forgot."""
    gone = _state(daemon, space_id).get(FORGOTTEN_KEY, {})
    ids = gone.get(buildup_id, []) if isinstance(gone, dict) else []
    return {i for i in ids if isinstance(i, str)}


def forget(daemon: Daemon, space_id: str, buildup_id: str, questions: list[str]) -> None:
    """Keeps these answers out of what the project remembers (inside the caller's transaction)."""
    body = _state(daemon, space_id)
    kept = body.get(FORGOTTEN_KEY)
    gone: dict[str, list[str]] = kept if isinstance(kept, dict) else {}
    gone[buildup_id] = sorted({*forgotten(daemon, space_id, buildup_id), *questions})
    body[FORGOTTEN_KEY] = gone
    daemon.store.run(
        "INSERT INTO develop_state(space_id, body, updated) VALUES (?,?,?) ON CONFLICT(space_id) DO UPDATE"
        " SET body = excluded.body, updated = excluded.updated",
        (space_id, json.dumps(body), clock.now_iso()),
    )
    with daemon.store.tx() as db:  # ADR 0197: her reading of the project was given them
        memory_told.unread(daemon.store, db, space_id, clock.now_iso())


def signed(daemon: Daemon, space_id: str) -> tuple[WorkspaceSpec | None, BuildUp | None]:
    """The project's workspace spec and the signed build-up behind it; None for either it does not have."""
    spec = workspace.spec(daemon, space_id)
    return spec, (workspace.buildup(daemon, spec["buildup_id"]) if spec is not None else None)


def _answer(a: Answer, questions: dict[str, Any], gone: set[str]) -> KeepDecision | None:
    q = questions.get(a["question"])
    if q is None:
        return None
    labels = {o["value"]: o["label"] for o in q.get("options", [])}
    order = [o["value"] for o in q.get("options", [])]
    values = [labels[v] for v in order if v in a["values"]] + [v for v in a["values"] if v not in labels]
    label = q.get("short") or q["ask"]
    out: KeepDecision = {
        "id": ANSWER + a["question"],
        "source": "answer",
        "label": label,
        "values": values,
        "by": a["source"],
        "at": a["at"],
        "fixed": False,
        "forgotten": a["question"] in gone,
        "rev": _rev(label, values, a.get("note", ""), a["source"]),
    }
    return out


def listed(daemon: Daemon, space_id: str) -> list[KeepDecision]:
    """The decisions in the order the person made them: the build-up's answers in question order, then
    the newest signed or declined cards (at most REVIEW_CARDS), then the plan's rules."""
    spec, built = signed(daemon, space_id)
    out: list[KeepDecision] = []
    if spec is not None and built is not None and built.get("plan") is not None:
        questions = {q["id"]: q for q in built["plan"]["questions"]}
        gone = forgotten(daemon, space_id, spec["buildup_id"])
        out += [d for a in built["answers"] if (d := _answer(a, questions, gone)) is not None]
    rows = daemon.store.query(
        "SELECT id, label, state, created, resolved FROM cards WHERE space_id = ?"
        " AND state IN ('approved', 'declined')"
        " AND CASE WHEN json_valid(args) THEN json_extract(args, '$.by_word') END IS NULL"
        " ORDER BY COALESCE(resolved, created) DESC, rowid DESC LIMIT ?",
        (space_id, REVIEW_CARDS),
    )
    for r in rows:
        card: KeepDecision = {
            "id": CARD + str(r["id"]),
            "source": "card",
            "label": str(r["label"]),
            "state": r["state"],
            "at": str(r["resolved"] or r["created"]),
            "fixed": True,
            "forgotten": False,
            "rev": _rev(r["label"], r["state"]),
        }
        out.append(card)
    if spec is not None:
        for n, words in enumerate([*spec["locks"], *spec["gates"]]):
            rule: KeepDecision = {
                "id": f"{RULE}{n}",
                "source": "rule",
                "label": words,
                "fixed": True,
                "forgotten": False,
                "rev": _rev(words),
            }
            out.append(rule)
    return out
