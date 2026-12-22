"""The outcome of a delivered project (ADR 0081, ADR 0094): a headline, a sentence and at most four facts,
each with what backs it. Pure: built from a `History`, never from a model.

A fact is one of, in this order, those the project holds: the report's answer (its first part with a
figure, counted from the records), what was done on the person's behalf (receipts), what they signed
(cards, with the receipts of what ran), how long it took (from the project's start to its last receipt,
measured), Athena's work (the ledger's calls and the time they took, measured) and what it cost (est.),
then how many records it keeps. Each carries its `basis`: how it was counted, measured or estimated.
The report's answer, when there is one, is the headline instead, its basis leading the sentence.
What a project lacks for a fuller outcome is said in `missing`, in plain words. A project archived by
its develop signature answers the outcome as it stood when it was signed.
"""

from __future__ import annotations

from athena import clock
from athena.codes import Said, codes, day, of, phrase, said, texts
from athena.contracts import OUTCOME_FACTS_MAX, Block, Outcome, OutcomeFact, Receipt
from athena.develop import words
from athena.develop.history import History

#: Receipts a fact cites at most, newest first; its value counts them all.
CITED_MAX = 12

NO_RECEIPTS = said("develop.outcome.missing.receipts")
NO_SIGNED = said("develop.outcome.missing.signed")
NO_REPORT = said("develop.outcome.missing.report")
NO_LEDGER = said("develop.outcome.missing.ledger")
NO_PANELS = said("develop.outcome.missing.panels")


def _blueprint_only(h: History) -> bool:
    """A built-up project whose report is still the default layout: its answer is its signed blueprint's
    panels (FRAMEWORK §1.7), and the layout's generic counts are not it."""
    return h.spec is not None and h.report is not None and h.report["default"]


def _answer(h: History) -> tuple[Block, Said] | None:
    """The report's first part that has a figure: the answer, since a report is answer-first (ADR 0044)."""
    if h.report is None or _blueprint_only(h):
        return None
    for block in h.report["spec"]["blocks"]:
        shown = words.figure_said(h.report["values"].get(block["id"]))
        if shown is not None:
            return block, shown
    return None


def _cited(receipts: list[Receipt]) -> list[str]:
    return [r["id"] for r in receipts[:CITED_MAX]]


def _fact(
    label: Said | str, value: Said, receipts: list[str], basis: Said, *, estimate: bool | None = None
) -> OutcomeFact:
    """A fact and its codes; a label that is data (a report part's title) has none."""
    out: OutcomeFact = {
        "label": label if isinstance(label, str) else label.text,
        "value": value.text,
        "receipts": receipts,
    }
    if estimate is not None:
        out["estimate"] = estimate
    out["basis"] = basis.text
    if not isinstance(label, str):
        out["label_code"] = label.code
    out["value_code"] = value.code
    out["basis_code"] = basis.code
    return out


def facts(h: History) -> tuple[list[OutcomeFact], list[Said]]:
    """Every fact the project can back, in order, and what it lacks, in plain words."""
    out: list[OutcomeFact] = []
    missing: list[Said] = []
    answer = _answer(h)
    if answer is not None:
        block, shown = answer
        binding = block.get("binding")
        how = (
            said("develop.outcome.answer.records", kind=binding["kind"])
            if binding
            else said("develop.outcome.answer.report")
        )
        out.append(_fact(block["title"], shown, [], how))
    elif _blueprint_only(h):
        missing.append(NO_PANELS)
    elif h.records:
        missing.append(said("develop.outcome.missing.figure"))
    else:
        missing.append(NO_REPORT)
    if h.receipts_total:
        parts = [phrase("develop.outcome.done.ok", n=h.receipts_ok)]
        if h.receipts_failed:
            parts.append(phrase("develop.outcome.done.failed", n=h.receipts_failed))
        if h.receipts_unknown:
            parts.append(phrase("develop.outcome.done.unknown", n=h.receipts_unknown))
        out.append(
            _fact(
                said("develop.outcome.done.label"),
                said("common.list", items=list(parts)),
                _cited(h.receipts),
                said("develop.outcome.done.basis", n=h.receipts_total),
            )
        )
    else:
        missing.append(NO_RECEIPTS)
    if h.signed or h.declined:
        ran = [r for r in h.receipts if r.get("card_id") in h.signed_cards]
        value = (
            said("develop.outcome.decided.both", signed=h.signed, declined=h.declined)
            if h.declined
            else said("develop.outcome.decided.signed", signed=h.signed)
        )
        out.append(
            _fact(
                said("develop.outcome.decided.label"),
                value,
                _cited(ran),
                said("develop.outcome.decided.basis"),
            )
        )
    else:
        missing.append(NO_SIGNED)
    if h.first is not None and h.receipts:
        last = clock.parse_iso(h.receipts[0]["at"])
        if last is not None:
            seconds = max(0.0, (last - h.created).total_seconds())
            out.append(
                _fact(
                    said("develop.outcome.span.label"),
                    of(words.span_code(seconds)),
                    [h.receipts[0]["id"]],
                    said("develop.measured", made=day(h.created), last=day(last)),
                )
            )
    if h.ledger.calls:
        out.append(
            _fact(
                said("develop.outcome.work.label"),
                said(
                    "develop.outcome.work.value",
                    calls=words.counted("count.call", h.ledger.calls),
                    time=words.span_code(h.ledger.ms / 1000),
                ),
                [],
                said("develop.outcome.work.basis"),
            )
        )
        if h.ledger.cost_usd > 0:
            out.append(
                _fact(
                    said("develop.outcome.cost.label"),
                    said("develop.outcome.cost.value", usd=h.ledger.cost_usd),
                    [],
                    said(
                        "develop.outcome.cost.estimated"
                        if h.ledger.cost_estimated
                        else "develop.outcome.cost.priced"
                    ),
                    estimate=h.ledger.cost_estimated,
                )
            )
    else:
        missing.append(NO_LEDGER)
    if h.records:
        out.append(
            _fact(
                said("develop.outcome.records.label"),
                said(
                    "develop.outcome.records.value",
                    n=h.records,
                    kinds=words.counted("count.kind", len(h.kinds) or 1),
                ),
                [],
                said("develop.outcome.records.basis"),
            )
        )
    return out, missing


def _headline(h: History) -> Said:
    if h.receipts_ok:
        return said("develop.outcome.headline.actions", n=h.receipts_ok)
    if h.records:
        return said("develop.outcome.headline.records", n=h.records)
    return said("develop.outcome.headline.delivered", name=h.space["name"])


def _line(h: History, lead: Said | None = None) -> Said:
    said_: list[Said] = [lead] if lead is not None else []
    said_.append(said("develop.outcome.line.made", day=day(h.created)))
    if h.receipts:
        last = clock.parse_iso(h.receipts[0]["at"])
        if last is not None:
            summary = h.receipts[0]["summary"].rstrip(".")
            said_.append(said("develop.outcome.line.last", day=day(last), summary=summary))
    if h.signed:
        said_.append(said("develop.outcome.line.signed", n=h.signed))
    if not h.receipts and not h.signed:
        said_.append(said("develop.outcome.line.nothing"))
    return said("common.sentences", sentences=list(codes(said_)))


def build(h: History) -> Outcome:
    """The outcome as the project stands; the archived one when its develop signature archived it."""
    archived = h.archived_outcome
    if archived is not None:
        return archived
    found, missing = facts(h)
    # The report's answer, when it has one, is the headline, its basis leading the sentence; the facts
    # are the others, so the band never says it twice.
    headline, lead = _headline(h), None
    if _answer(h) is not None and found:
        top = found.pop(0)
        value, basis = top.get("value_code"), top.get("basis_code")
        if value is not None and basis is not None:  # every fact `_fact` makes carries both
            headline = said("develop.outcome.headline.answer", label=top["label"], value=value)
            lead = Said(top.get("basis", ""), basis)
    chosen = found[:OUTCOME_FACTS_MAX]
    cited = {rid for f in chosen for rid in f["receipts"]}
    line = _line(h, lead)
    return {
        "space_id": h.space["id"],
        "headline": headline.text,
        "line": line.text,
        "facts": chosen,
        "receipts": [r for r in h.receipts if r["id"] in cited],
        "simulated": h.ledger.scripted > 0,
        "at": clock.iso(h.now),
        "missing": texts(missing),
        "headline_code": headline.code,
        "line_code": line.code,
        "missing_code": codes(missing),
    }
