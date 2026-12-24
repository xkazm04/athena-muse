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
from datetime import datetime
from typing import Any, cast

from athena import clock
from athena.buildup import blueprint as bp
from athena.codes import Said, codes, day, phrase, said, texts
from athena.contracts import (
    BuildUpPlan,
    DevelopBasis,
    DevelopPath,
    DevelopSignature,
    DevelopView,
    GrowPreview,
    GrowStep,
    KitLine,
    NextQuestion,
    Phrase,
    Question,
    ReusePlaybook,
    ReusePreview,
    ReuseRun,
    SignField,
    StepState,
)
from athena.develop import close, words
from athena.develop.history import History
from athena.develop.playbook import gated, make
from athena.develop.playbook import words as kept_words
from athena.errors import ApiError
from athena.rulebook import SIGNED

DELIVER_FIRST = "Develop comes at delivery: deliver the project first."
#: The modules whose answers change from one round to the next (FRAMEWORK §4): what the next build-up of
#: a project that grows asks again, and what a playbook leaves open.
GROW_MODULES = ("outcome", "after")
REUSE_MODULES = ("outcome",)
_GROW_ASK = said("develop.ask.grow")
_REUSE_ASK = said("develop.ask.reuse")
GROW_GOAL: NextQuestion = {"id": "goal", "ask": _GROW_ASK.text, "ask_code": _GROW_ASK.code}
REUSE_GOAL: NextQuestion = {"id": "goal", "ask": _REUSE_ASK.text, "ask_code": _REUSE_ASK.code}
NO_RUN = said("develop.missing.run")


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


def suggestion(h: History) -> tuple[DevelopPath, Said | str, DevelopBasis]:
    """The path Athena suggests, why, and what she read it from. Why is the build-up's own words (its
    answer about after delivery, as the model or the person wrote it) or hers, with its code."""
    waiting = _waiting(h)
    basis: DevelopBasis = "buildup" if h.spec is not None else "history"
    if waiting:
        return "grow", said("develop.suggest.waiting", n=waiting), basis
    if h.spec is not None:
        return h.spec["develop"]["path"], h.spec["develop"]["why"], basis
    if h.reuses is not None:
        return "reuse", said("develop.suggest.reuse", title=str(h.reuses.get("title", ""))), basis
    if any(a.kind in ("routine", "twin") for a in h.access):
        return "grow", said("develop.suggest.grow"), basis
    return "close", said("develop.suggest.close"), basis


def _sources(h: History) -> int:
    refs = {(c.kind, c.ref) for c in h.copies} | {
        (a.kind, a.ref) for a in h.access if a.kind in ("site", "app")
    }
    return len(refs)


def _step(when: Said, label: Said, detail: Said | str, state: StepState) -> GrowStep:
    """A step on the timeline; a detail that is data (a receipt's summary) keeps no code."""
    step: GrowStep = {"when": when.text, "label": label.text, "state": state}
    step["detail"] = detail if isinstance(detail, str) else detail.text
    step["when_code"], step["label_code"] = when.code, label.code
    if not isinstance(detail, str):
        step["detail_code"] = detail.code
    return step


def _on(when: datetime) -> Said:
    return said("common.day", day=day(when))


def grow(h: History) -> GrowPreview:
    ask = asks(h, GROW_MODULES, GROW_GOAL)
    started = said("develop.step.started.built" if h.spec is not None else "develop.step.started.made")
    timeline = [_step(_on(h.created), said("develop.step.started"), started, "done")]
    if h.first is not None and h.receipts and h.first.id != h.receipts[0]["id"]:
        timeline.append(_step(_on(h.first.at), said("develop.step.first"), h.first.summary, "done"))
    last = clock.parse_iso(h.receipts[0]["at"]) if h.receipts else None
    if last is not None:
        timeline.append(_step(_on(last), said("develop.step.last"), h.receipts[0]["summary"], "done"))
    questions = said("develop.step.questions", n=len(ask))
    timeline.append(_step(said("develop.step.today"), said("develop.step.buildup"), questions, "now"))
    round_ = said("develop.step.round.detail")
    timeline.append(_step(said("develop.step.next"), said("develop.step.round"), round_, "next"))
    # The build-up's own lines (as its plan wrote them) are data; hers carry their codes.
    carry: list[Said] = [said("common.text", text=c["line"]) for c in h.spec["carry"]] if h.spec else []
    if h.held.facts:
        carry.append(said("develop.carry.facts", n=h.held.facts))
    if h.report is not None:
        carry.append(said("develop.carry.layout", n=len(h.report["spec"]["blocks"])))
    sources = _sources(h)
    if sources:
        carry.append(said("develop.carry.sources", n=sources))
    if h.routines:
        carry.append(said("develop.carry.routines", n=h.routines))
    carry.append(said("develop.carry.history"))
    return {"timeline": timeline, "carry": texts(carry), "asks": ask, "carry_code": codes(carry)}


def _run_unit(seconds: float) -> tuple[Said, float]:
    unit, size = words.unit_for(seconds)
    return said(f"develop.run.unit.{unit}"), size


def runs(h: History, ask: list[NextQuestion]) -> tuple[Said | None, list[ReuseRun]]:
    """This run, measured from receipts, and the next one, est.; (None, []) with no receipt to measure."""
    last = clock.parse_iso(h.receipts[0]["at"]) if h.receipts else None
    if last is None or h.first is None:
        return None, []
    total = max(0.0, (last - h.created).total_seconds())
    setup = max(0.0, (h.first.at - h.created).total_seconds())
    doing = max(0.0, total - setup)
    unit, size = _run_unit(total)
    questions = _plan_questions(h)
    if questions:
        share = min(1.0, len(ask) / len(questions))
        nxt = doing + setup * share
        basis = said(
            "develop.run.next.share",
            doing=words.span_code(doing),
            setup=words.span_code(setup),
            ask=len(ask),
            questions=len(questions),
        )
    else:
        nxt = doing
        basis = said("develop.run.next.doing", doing=words.span_code(doing), setup=words.span_code(setup))
    measured = said("develop.measured", made=day(h.created), last=day(last))
    this, then = said("develop.run.this"), said("develop.run.next")
    return unit, [
        {
            "label": this.text,
            "value": round(total / size, 1),
            "estimate": False,
            "basis": measured.text,
            "label_code": this.code,
            "basis_code": measured.code,
        },
        {
            "label": then.text,
            "value": round(nxt / size, 1),
            "estimate": True,
            "basis": basis.text,
            "label_code": then.code,
            "basis_code": basis.code,
        },
    ]


def _kit(label: Said, detail: Said | str) -> KitLine:
    """A kit line; a detail that is data (the parts' names, as the plan wrote them) keeps no code."""
    line: KitLine = {"label": label.text, "detail": detail if isinstance(detail, str) else detail.text}
    line["label_code"] = label.code
    if not isinstance(detail, str):
        line["detail_code"] = detail.code
    return line


def kit(book: ReusePlaybook) -> list[KitLine]:
    roles = {"source": [], "tile": [], "output": []}  # type: dict[str, list[str]]
    shown: list[Any] = book["parts"]
    if book["questions"]:  # the parts its kept answers choose, not every one the plan knows
        planned = cast("BuildUpPlan", {"parts": book["parts"], "questions": book["questions"]})
        shown = bp.blueprint(planned, book["answers"])["parts"]
    for p in shown:
        roles[p["role"]].append(p["label"])
    out: list[KitLine] = []
    if roles["source"]:
        n = len(roles["source"])
        out.append(_kit(said("develop.kit.sources", n=n), ", ".join(roles["source"])))
    if roles["tile"]:
        out.append(_kit(said("develop.kit.panels", n=len(roles["tile"])), ", ".join(roles["tile"])))
    if book["gates"]:
        out.append(_kit(said("develop.kit.signatures", n=len(book["gates"])), " ".join(book["gates"])))
    if book.get("kinds"):
        kinds = book.get("kinds", [])
        out.append(_kit(said("develop.kit.kinds", n=len(kinds)), ", ".join(kinds)))
    caps = book.get("caps") or {}
    if caps:
        limits: list[str | Phrase] = [
            phrase(
                "develop.kit.limit.month" if k == "month_usd" else "develop.kit.limit.turn",
                usd=cast("float", v),
            )
            for k, v in caps.items()
        ]
        out.append(_kit(said("develop.kit.limits"), said("develop.kit.limits.detail", limits=limits)))
    if book["questions"]:
        n = len(book["questions"])
        out.append(_kit(said("develop.kit.questions", n=n), said("develop.kit.questions.detail")))
    return out


def reuse(h: History, book: ReusePlaybook) -> ReusePreview:
    ask = asks(h, REUSE_MODULES, REUSE_GOAL)
    unit, measured = runs(h, ask)
    out: ReusePreview = {
        "title": book["title"],
        "kit": kit(book),
        "unit": unit.text if unit is not None else "",
        "runs": measured,
        "asks": ask,
        "left_out": book["left_out"],
        "words": kept_words(book),
    }
    if unit is not None:
        out["unit_code"] = unit.code
    if "left_out_code" in book:
        out["left_out_code"] = book["left_out_code"]
    return out


def _field(label: Said, value: Said | str) -> SignField:
    """A field of a signature; a value that is data (a project's name, a playbook's title) keeps no code."""
    field: SignField = {"label": label.text, "value": value if isinstance(value, str) else value.text}
    field["label_code"] = label.code
    if not isinstance(value, str):
        field["value_code"] = value.code
    return field


def _signature(title: Said, fields: list[SignField], checks: list[Said]) -> DevelopSignature:
    return {
        "title": title.text,
        "fields": fields,
        "checks": texts(checks),
        "title_code": title.code,
        "checks_code": codes(checks),
    }


def signatures(h: History, view: dict[str, Any], book: ReusePlaybook) -> dict[DevelopPath, DevelopSignature]:
    name = h.space["name"]
    shut = view["close"]
    removed, revoked = len(shut["remove"]), len(shut["revoke"])
    ending = said(
        "develop.sign.archive.value",
        kinds=words.counted("count.kind", removed),
        accesses=words.counted("count.access", revoked),
    )
    grow_asks = len(view["grow"]["asks"])
    return {
        "grow": _signature(
            said("develop.sign.grow"),
            [
                _field(said("develop.sign.project"), name),
                _field(said("develop.sign.next"), said("develop.sign.next.value", n=grow_asks)),
                _field(said("develop.sign.access"), said("develop.sign.access.value")),
            ],
            [
                said("develop.check.grow.active"),
                said("develop.check.grow.access"),
                said("develop.check.grow.asks"),
            ],
        ),
        "reuse": _signature(
            said("develop.sign.reuse"),
            [
                _field(said("develop.sign.playbook"), book["title"]),
                _field(said("develop.sign.keeps"), said("develop.sign.keeps.reuse")),
                _field(said("develop.sign.leaves"), said("develop.sign.leaves.value")),
                _field(said("develop.sign.archive"), ending),
            ],
            [
                said("develop.check.reuse.empty"),
                said("develop.check.reuse.words"),
                said("develop.check.reuse.archived"),
                said("develop.check.reuse.deleted"),
                said("develop.check.reuse.closed"),
            ],
        ),
        "close": _signature(
            said("develop.sign.close"),
            [
                _field(said("develop.sign.project"), name),
                _field(
                    said("develop.sign.keeps"),
                    said(
                        "develop.sign.keeps.close",
                        decisions=words.counted("count.decision", h.signed + h.declined),
                        receipts=words.counted("count.receipt", h.receipts_total),
                    ),
                ),
                _field(
                    said("develop.sign.removes"),
                    said("develop.sign.removes.value", n=removed)
                    if removed
                    else said("develop.sign.removes.none"),
                ),
                _field(
                    said("develop.sign.revokes"),
                    said("develop.sign.revokes.value", n=revoked)
                    if revoked
                    else said("develop.sign.revokes.none"),
                ),
            ],
            [
                said("develop.check.close.deleted"),
                said("develop.check.close.access"),
                said("develop.check.close.closed"),
                said("develop.check.close.erase"),
            ],
        ),
    }


def why(h: History, view: dict[str, Any]) -> dict[DevelopPath, Said]:
    sources = _sources(h)
    shut = view["close"]
    gates = len(gated(h))
    grow_ = (
        said(
            "develop.why.grow.held",
            facts=words.counted("count.fact", h.held.facts),
            sources=words.counted("count.source", sources),
        )
        if h.held.facts or sources
        else said("develop.why.grow")
    )
    reuse_ = (
        said("develop.why.reuse.gates", signatures=words.counted("count.signature", gates))
        if gates
        else said("develop.why.reuse")
    )
    removed = phrase("develop.why.removed", n=len(shut["remove"]))
    revoked = phrase("develop.why.revoked", n=len(shut["revoke"]))
    if shut["remove"] and shut["revoke"]:
        close_ = said("develop.why.close.both", removed=removed, revoked=revoked)
    elif shut["remove"]:
        close_ = said("develop.why.close.remove", removed=removed)
    elif shut["revoke"]:
        close_ = said("develop.why.close.revoke", revoked=revoked)
    else:
        close_ = said("develop.why.close")
    return {"grow": grow_, "reuse": reuse_, "close": close_}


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
        "words": view["reuse"]["words"],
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
    whys = why(h, parts)
    out: DevelopView = {
        "space_id": h.space["id"],
        "suggest": path,
        "because": because if isinstance(because, str) else because.text,
        "why": {p: w.text for p, w in whys.items()},
        "grow": parts["grow"],
        "reuse": parts["reuse"],
        "close": parts["close"],
        "signatures": parts["signatures"],
        "review": h.review,
        "rev": 0,
        "simulated": h.ledger.scripted > 0,
        "basis": basis,
        "missing": texts(missing),
        "why_code": {p: w.code for p, w in whys.items()},
        "missing_code": codes(missing),
    }
    if not isinstance(because, str):
        out["because_code"] = because.code
    if h.archive is not None and h.archive.get("path") in ("grow", "reuse", "close"):
        signed: dict[str, str] = {"path": str(h.archive["path"]), "at": str(h.archive.get("signed", ""))}
        if h.archive.get("playbook"):
            signed["playbook"] = str(h.archive["playbook"])
        out["signed"] = signed  # type: ignore[typeddict-item]
    out["rev"] = rev_of({**out, "phase": h.phase})
    return out


__all__ = ["SIGNED", "build", "rev_of", "suggestion"]
