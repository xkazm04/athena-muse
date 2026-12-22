"""The develop view (ADR 0081, ADR 0094): Athena's suggestion and why, a preview and a signature for each
path, and What I'll remember. Pure: built from a `History`.

**The suggestion** follows FRAMEWORK §9. A project built up names its own (the build-up's answer about
after delivery, `basis` "buildup"); any other reads its history (`basis` "history"): it started from a
playbook, so the work repeats (reuse); work still runs in it on its own (grow); else nothing in it
repeats or runs (close). The outcome overrides either: while something still waits on the person (a card,
an action that may have gone, a promise past due) the suggestion is to keep it going (grow).

**Reuse's bars** compare this run, measured from the project's start to its last receipt, with the next
run (est.): this run's time from its first receipt to its last, plus the setting up before the first one
scaled to the share of questions the playbook leaves open; without a build-up that share is not known,
so the setting up is left out and the basis says so.

`rev` is a digest of what the signature shows (the review's revisions, the signatures, what closing
removes and revokes, the playbook's kit): the signature names it, and anything changed since answers 409.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

from athena import clock
from athena.contracts import (
    DevelopBasis,
    DevelopPath,
    DevelopSignature,
    DevelopView,
    GrowPreview,
    GrowStep,
    KitLine,
    NextQuestion,
    Question,
    ReusePlaybook,
    ReusePreview,
    ReuseRun,
    SignField,
)
from athena.develop import close, words
from athena.develop.history import History
from athena.develop.playbook import gated, make
from athena.errors import ApiError
from athena.rulebook import SIGNED

DELIVER_FIRST = "Develop comes at delivery: deliver the project first."
#: The modules whose answers change from one round to the next (FRAMEWORK §4): what the next build-up of
#: a project that grows asks again, and what a playbook leaves open.
GROW_MODULES = ("outcome", "after")
REUSE_MODULES = ("outcome",)
GROW_GOAL: NextQuestion = {"id": "goal", "ask": "What is the next round for?"}
REUSE_GOAL: NextQuestion = {"id": "goal", "ask": "What is this run for?"}
NO_RUN = "No receipts: nothing was done here yet, so the reuse bars have no run to measure."


def _plan_questions(h: History) -> list[Question]:
    plan = h.buildup.get("plan") if h.buildup is not None else None
    return list(plan["questions"]) if plan is not None else []


def asks(h: History, modules: tuple[str, ...], goal: NextQuestion) -> list[NextQuestion]:
    """What the next build-up asks: the plan's questions in these modules, else the one sentence every
    build-up starts from (FRAMEWORK §1)."""
    found = [{"id": q["id"], "ask": q["ask"]} for q in _plan_questions(h) if q["module"] in modules]
    return found or [goal]  # type: ignore[return-value]


def _waiting(h: History) -> int:
    w = h.waiting
    return w["cards"] + w["drafts"] + w["unknown"] + w["overdue"]


def suggestion(h: History) -> tuple[DevelopPath, str, DevelopBasis]:
    """The path Athena suggests, why, and what she read it from."""
    waiting = _waiting(h)
    basis: DevelopBasis = "buildup" if h.spec is not None else "history"
    if waiting:
        return (
            "grow",
            f"{words.count(waiting, 'thing')} still {'waits' if waiting == 1 else 'wait'} on you here "
            "(a card to sign, an action that may have gone, a promise past due), so keep it going until "
            "they settle.",
            basis,
        )
    if h.spec is not None:
        return h.spec["develop"]["path"], h.spec["develop"]["why"], basis
    said = "It was not built up with an answer about after delivery, so I read its history: "
    if h.reuses is not None:
        return (
            "reuse",
            said + f"it started from the playbook {h.reuses.get('title', '')}, so this work repeats.",
            basis,
        )
    if any(a.kind in ("routine", "twin") for a in h.access):
        return (
            "grow",
            said + "work still runs in it on its own (a routine, its twin), so it carries on.",
            basis,
        )
    return "close", said + "nothing in it repeats or still runs, so it looks done for good.", basis


def _sources(h: History) -> int:
    refs = {(c.kind, c.ref) for c in h.copies} | {
        (a.kind, a.ref) for a in h.access if a.kind in ("site", "app")
    }
    return len(refs)


def grow(h: History) -> GrowPreview:
    ask = asks(h, GROW_MODULES, GROW_GOAL)
    started = "Built up" if h.spec is not None else "Made in conversation"
    timeline: list[GrowStep] = [
        {"when": words.day(h.created), "label": "Started", "detail": started, "state": "done"}
    ]
    if h.first is not None and h.receipts and h.first.id != h.receipts[0]["id"]:
        timeline.append(
            {
                "when": words.day(h.first.at),
                "label": "First action",
                "detail": h.first.summary,
                "state": "done",
            }
        )
    last = clock.parse_iso(h.receipts[0]["at"]) if h.receipts else None
    if last is not None:
        timeline.append(
            {
                "when": words.day(last),
                "label": "Last action",
                "detail": h.receipts[0]["summary"],
                "state": "done",
            }
        )
    timeline.append(
        {
            "when": "Today",
            "label": "Next build-up",
            "detail": words.count(len(ask), "question"),
            "state": "now",
        }
    )
    timeline.append(
        {"when": "Next", "label": "The next round", "detail": "With what carries over", "state": "next"}
    )
    carry: list[str] = list(h.spec["carry"][i]["line"] for i in range(len(h.spec["carry"]))) if h.spec else []
    if h.held.facts:
        carry.append(f"{words.count(h.held.facts, 'fact')} in her memory, as you keep them below")
    if h.report is not None:
        carry.append(f"The report's layout: {words.count(len(h.report['spec']['blocks']), 'part')}")
    sources = _sources(h)
    if sources:
        carry.append(f"{words.count(sources, 'source')}, read-only as before")
    if h.routines:
        carry.append(f"{words.count(h.routines, 'routine')}, as they are set")
    carry.append("Its receipts and signed decisions, as they were")
    return {"timeline": timeline, "carry": carry, "asks": ask}


def _run_unit(seconds: float) -> tuple[str, float]:
    unit, size = words.unit_for(seconds)
    return f"{unit.capitalize()} from the first sentence to the last action", size


def runs(h: History, ask: list[NextQuestion]) -> tuple[str, list[ReuseRun]]:
    """This run, measured from receipts, and the next one, est.; ("", []) with no receipt to measure."""
    last = clock.parse_iso(h.receipts[0]["at"]) if h.receipts else None
    if last is None or h.first is None:
        return "", []
    total = max(0.0, (last - h.created).total_seconds())
    setup = max(0.0, (h.first.at - h.created).total_seconds())
    doing = max(0.0, total - setup)
    unit, size = _run_unit(total)
    questions = _plan_questions(h)
    if questions:
        share = min(1.0, len(ask) / len(questions))
        nxt = doing + setup * share
        basis = (
            f"est.: this run's time from its first action to its last ({words.span(doing)}), plus its "
            f"setting up ({words.span(setup)}) scaled to the {len(ask)} of {len(questions)} questions the "
            "playbook leaves open."
        )
    else:
        nxt = doing
        basis = (
            f"est.: this run's time from its first action to its last ({words.span(doing)}). The setting "
            f"up before it ({words.span(setup)}) is what the playbook shortens; how much is not known yet, "
            "so it is left out."
        )
    return unit, [
        {
            "label": "This run",
            "value": round(total / size, 1),
            "estimate": False,
            "basis": f"Measured from when the project was made ({words.day(h.created)}) to its last receipt "
            f"({words.day(last)}).",
        },
        {"label": "Next run", "value": round(nxt / size, 1), "estimate": True, "basis": basis},
    ]


def kit(book: ReusePlaybook) -> list[KitLine]:
    roles = {"source": [], "tile": [], "output": []}  # type: dict[str, list[str]]
    for p in book["parts"]:
        roles[p["role"]].append(p["label"])
    out: list[KitLine] = []
    if roles["source"]:
        out.append(
            {
                "label": words.count(len(roles["source"]), "kind of source", "kinds of source"),
                "detail": ", ".join(roles["source"]),
            }
        )
    if roles["tile"]:
        out.append({"label": words.count(len(roles["tile"]), "panel"), "detail": ", ".join(roles["tile"])})
    if book["gates"]:
        out.append({"label": words.count(len(book["gates"]), "signature"), "detail": " ".join(book["gates"])})
    if book.get("kinds"):
        out.append(
            {
                "label": words.count(len(book.get("kinds", [])), "kind of record", "kinds of record"),
                "detail": ", ".join(book.get("kinds", [])),
            }
        )
    caps = book.get("caps") or {}
    if caps:
        limits = [f"${v:,.2f} a {'month' if k == 'month_usd' else 'turn'}" for k, v in caps.items()]
        out.append({"label": "Spending limits", "detail": ", ".join(limits) + " (est.)"})
    if book["questions"]:
        out.append(
            {
                "label": words.count(len(book["questions"]), "question"),
                "detail": "With your answers as the defaults",
            }
        )
    return out


def reuse(h: History, book: ReusePlaybook) -> ReusePreview:
    ask = asks(h, REUSE_MODULES, REUSE_GOAL)
    unit, measured = runs(h, ask)
    return {
        "title": book["title"],
        "kit": kit(book),
        "unit": unit,
        "runs": measured,
        "asks": ask,
        "left_out": book["left_out"],
    }


def _field(label: str, value: str) -> SignField:
    return {"label": label, "value": value}


def signatures(h: History, view: dict[str, Any], book: ReusePlaybook) -> dict[DevelopPath, DevelopSignature]:
    name = h.space["name"]
    shut = view["close"]
    removed, revoked = len(shut["remove"]), len(shut["revoke"])
    accesses = words.count(revoked, "access", "accesses")
    ending = f"{words.count(removed, 'kind')} of copy and cache removed, {accesses} ended"
    grow_asks = len(view["grow"]["asks"])
    return {
        "grow": {
            "title": "Grow this project",
            "fields": [
                _field("Project", name),
                _field("Next", f"A build-up that asks {words.count(grow_asks, 'question')}"),
                _field("Access", "The same sources, read-only"),
            ],
            "checks": [
                "The project is active again, with its memory, receipts and report.",
                "Nothing new is connected: access stays as it was.",
                "The next build-up asks only what changed.",
            ],
        },
        "reuse": {
            "title": "Save as a playbook and archive",
            "fields": [
                _field("Playbook", book["title"]),
                _field("Keeps", "Sources, panels, signatures, limits"),
                _field("Leaves out", "Records, files, memory, receipts, people"),
                _field("Archive", ending),
            ],
            "checks": [
                "The playbook holds no record, file, memory, receipt or person.",
                "This project is archived: its decisions and receipts stay.",
                "Copies and caches are deleted from this computer, and its access ends.",
                "A closed project stays closed; the next run starts from the playbook.",
            ],
        },
        "close": {
            "title": "Archive this project",
            "fields": [
                _field("Project", name),
                _field(
                    "Keeps",
                    f"{words.count(h.signed + h.declined, 'decision')}, "
                    f"{words.count(h.receipts_total, 'receipt')}",
                ),
                _field(
                    "Removes",
                    words.count(removed, "kind of copy", "kinds of copy and cache")
                    if removed
                    else "Nothing copied",
                ),
                _field(
                    "Revokes",
                    words.count(revoked, "access", "accesses") if revoked else "Nothing reaches out",
                ),
            ],
            "checks": [
                "Copies and caches are deleted from this computer.",
                "Every access the project had ends now.",
                "A closed project stays closed: reopening it means a new build-up and new access.",
                "Erasing it later removes the archive too.",
            ],
        },
    }


def why(h: History, view: dict[str, Any]) -> dict[DevelopPath, str]:
    sources = _sources(h)
    shut = view["close"]
    gates = len(gated(h))
    return {
        "grow": (
            "If the work carries on: it goes on with its history"
            + (
                f", {words.count(h.held.facts, 'fact')} and {words.count(sources, 'source')}"
                if h.held.facts or sources
                else ""
            )
            + ", and the next build-up asks only what changed."
        ),
        "reuse": (
            "If the work repeats: keep its shape as a playbook (where it reads, its panels"
            + (f", {words.count(gates, 'signature')}" if gates else "")
            + ") without its records or people, and archive this one."
        ),
        "close": (
            "If it is done for good: the decisions and receipts stay, "
            + (
                f"{words.count(len(shut['remove']), 'kind of copy goes', 'kinds of copy go')}"
                if shut["remove"]
                else "nothing copied needs removing"
            )
            + (
                f" and {words.count(len(shut['revoke']), 'access ends', 'accesses end')}."
                if shut["revoke"]
                else "."
            )
        ),
    }


def rev_of(view: dict[str, Any]) -> int:
    """A digest of what the signature shows, as a whole number a window can send back (under 2^48)."""
    shown = {
        "phase": view["phase"],
        "review": [(i["memory"]["id"], i["rev"]) for i in view["review"]["items"]],
        "decisions": [(d["id"], d["rev"], d["forgotten"]) for d in view["review"].get("decisions", [])],
        "signatures": view["signatures"],
        "remove": view["close"]["remove"],
        "revoke": view["close"]["revoke"],
        "kit": view["reuse"]["kit"],
        "left_out": view["reuse"]["left_out"],
    }
    digest = hashlib.sha256(json.dumps(shown, sort_keys=True).encode("utf-8")).hexdigest()
    return int(digest[:12], 16)


def build(h: History) -> DevelopView:
    """The view of a delivered or closed project. ApiError("bad_request") while it is active."""
    if h.phase == "active" or h.review is None:
        raise ApiError("bad_request", DELIVER_FIRST)
    path, because, basis = suggestion(h)
    book = make(h, playbook_id="", made=clock.iso(h.now))
    parts: dict[str, Any] = {"grow": grow(h), "reuse": reuse(h, book), "close": close.preview(h)}
    if h.archive is not None and isinstance(h.archive.get("close"), dict):
        # An archived project shows what its signature kept, removed and revoked, not what is left now.
        parts["close"] = {**parts["close"], **h.archive["close"]}
    parts["signatures"] = signatures(h, parts, book)
    missing = [] if parts["reuse"]["runs"] else [NO_RUN]
    out: DevelopView = {
        "space_id": h.space["id"],
        "suggest": path,
        "because": because,
        "why": why(h, parts),
        "grow": parts["grow"],
        "reuse": parts["reuse"],
        "close": parts["close"],
        "signatures": parts["signatures"],
        "review": h.review,
        "rev": 0,
        "simulated": h.ledger.scripted > 0,
        "basis": basis,
        "missing": missing,
    }
    if h.archive is not None and h.archive.get("path") in ("grow", "reuse", "close"):
        signed: dict[str, str] = {"path": str(h.archive["path"]), "at": str(h.archive.get("signed", ""))}
        if h.archive.get("playbook"):
            signed["playbook"] = str(h.archive["playbook"])
        out["signed"] = signed  # type: ignore[typeddict-item]
    out["rev"] = rev_of({**out, "phase": h.phase})
    return out


__all__ = ["SIGNED", "build", "rev_of", "suggestion"]
