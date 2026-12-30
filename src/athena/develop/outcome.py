"""The outcome of a delivered project (ADR 0081, ADR 0094): a headline, a sentence and its facts, the
OUTCOME_FACTS_MAX shown first, each with what backs it. Pure: built from a `History`, never from a model.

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
from athena.own import words as own_words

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


def _own_answer(h: History) -> OutcomeFact | None:
    """What the project's own page answers, by a rule of its own (ADR 0136)."""
    found = own_words.answer(h.own) if h.own is not None else None
    if found is None:
        return None
    label, value, unit, records, about = found
    shown = (
        said("figure.unit" if unit else "figure.number", n=f"{about}{own_words.said(value)}", unit=unit)
        if about
        else words.figure_said({"value": value, **({"unit": unit} if unit else {})})
    )
    return None if shown is None else _fact(label, shown, [], said("develop.outcome.answer.own", n=records))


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


def _cost(h: History) -> OutcomeFact | None:
    """What the project's calls came to, on the ledger's definition (ADR NEXT-ae): billed first, plan use
    apart, unpriced calls said. None when no call had anything to bill (all on this computer)."""
    led = h.ledger
    if not (led.cost_usd or led.unpriced or led.plan_calls or led.gift_calls):
        return None
    parts = []
    if led.cost_usd:
        parts.append(phrase("develop.outcome.cost.billed", usd=led.cost_usd))
    elif not led.unpriced:
        parts.append(phrase("develop.outcome.cost.nothing"))
    if led.plan_usd:
        parts.append(phrase("develop.outcome.cost.plan", usd=led.plan_usd))
    elif led.plan_calls:
        parts.append(phrase("develop.outcome.cost.plan.calls", n=led.plan_calls))
    if led.gift_calls:
        parts.append(phrase("develop.outcome.cost.gift", usd=led.gift_usd))
    if led.unpriced:
        parts.append(phrase("develop.outcome.cost.unpriced", n=led.unpriced))
    if not led.cost_usd:
        basis = said("develop.outcome.cost.unbilled")
    elif led.cost_estimated:
        basis = said("develop.outcome.cost.estimated")
    else:
        basis = said("develop.outcome.cost.priced")
    return _fact(
        said("develop.outcome.cost.label"),
        said("common.list", items=list(parts)),
        [],
        basis,
        estimate=led.cost_estimated,
    )


def facts(h: History) -> tuple[list[OutcomeFact], list[Said]]:
    """Every fact the project can back, in order, and what it lacks, in plain words."""
    out: list[OutcomeFact] = []
    missing: list[Said] = []
    own, answer = _own_answer(h), _answer(h)
    if own is not None and (answer is None or (h.report is not None and h.report["default"])):
        out.append(own)  # the layout every project begins with answers no question of this one
    elif answer is not None:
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
    elif h.record_count:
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
        cost = _cost(h)
        if cost is not None:
            out.append(cost)
    else:
        missing.append(NO_LEDGER)
    if h.record_count:
        out.append(
            _fact(
                said("develop.outcome.records.label"),
                said(
                    "develop.outcome.records.value",
                    n=h.record_count,
                    kinds=words.counted(
                        "count.kind", len(h.kinds) + (len(own_words.counts(h.own)) if h.own else 0) or 1
                    ),
                ),
                [],
                said("develop.outcome.records.basis"),
            )
        )
    return out, missing


def _headline(h: History) -> Said:
    if h.receipts_ok:
        return said("develop.outcome.headline.actions", n=h.receipts_ok)
    if h.record_count:
        return said("develop.outcome.headline.records", n=h.record_count)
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


def _ordered(found: list[OutcomeFact]) -> list[OutcomeFact]:
    """The facts with the band's OUTCOME_FACTS_MAX first, the cost always among them; the rest follow,
    for the opened view."""
    cost = [f for f in found if f.get("label_code", {}).get("code") == "develop.outcome.cost.label"]
    others = [f for f in found if f not in cost]
    band = cost + others[: OUTCOME_FACTS_MAX - len(cost)]
    return [f for f in found if f in band] + [f for f in found if f not in band]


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
    chosen = _ordered(found)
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
