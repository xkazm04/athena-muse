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
from athena.contracts import OUTCOME_FACTS_MAX, Block, Outcome, OutcomeFact, Receipt
from athena.develop import words
from athena.develop.history import History

#: Receipts a fact cites at most, newest first; its value counts them all.
CITED_MAX = 12

NO_RECEIPTS = "No receipts: nothing was done on your behalf here, so there is nothing to count or to time."
NO_SIGNED = "No signed decisions: no card was signed in this project."
NO_REPORT = "No report figure: the project keeps no records of a kind its report counts."
NO_LEDGER = "No model calls on the ledger, so Athena's time here cannot be measured."
NO_PANELS = "No panel figure: the workspace's panels have read nothing yet."


def _blueprint_only(h: History) -> bool:
    """A built-up project whose report is still the default layout: its answer is its signed blueprint's
    panels (FRAMEWORK §1.7), and the layout's generic counts are not it."""
    return h.spec is not None and h.report is not None and h.report["default"]


def _answer(h: History) -> tuple[Block, str] | None:
    """The report's first part that has a figure: the answer, since a report is answer-first (ADR 0044)."""
    if h.report is None or _blueprint_only(h):
        return None
    for block in h.report["spec"]["blocks"]:
        shown = words.figure(h.report["values"].get(block["id"]))
        if shown is not None:
            return block, shown
    return None


def _cited(receipts: list[Receipt]) -> list[str]:
    return [r["id"] for r in receipts[:CITED_MAX]]


def facts(h: History) -> tuple[list[OutcomeFact], list[str]]:
    """Every fact the project can back, in order, and what it lacks, in plain words."""
    out: list[OutcomeFact] = []
    missing: list[str] = []
    answer = _answer(h)
    if answer is not None:
        block, shown = answer
        binding = block.get("binding")
        how = (
            f"Counted now from its {binding['kind']} records"
            if binding
            else "Read from the report as it stands"
        )
        out.append({"label": block["title"], "value": shown, "receipts": [], "basis": how + "."})
    elif _blueprint_only(h):
        missing.append(NO_PANELS)
    elif h.records:
        missing.append("Its report has no figure yet.")
    else:
        missing.append(NO_REPORT)
    if h.receipts_total:
        parts = [f"{h.receipts_ok:,} done"]
        if h.receipts_failed:
            parts.append(f"{h.receipts_failed:,} failed")
        if h.receipts_unknown:
            parts.append(f"{h.receipts_unknown:,} may have gone")
        out.append(
            {
                "label": "Done on your behalf",
                "value": ", ".join(parts),
                "receipts": _cited(h.receipts),
                "basis": f"Counted from {words.count(h.receipts_total, 'receipt')} of what was done here.",
            }
        )
    else:
        missing.append(NO_RECEIPTS)
    if h.signed or h.declined:
        ran = [r for r in h.receipts if r.get("card_id") in h.signed_cards]
        value = f"{h.signed:,} signed" + (f", {h.declined:,} declined" if h.declined else "")
        out.append(
            {
                "label": "Decided by you",
                "value": value,
                "receipts": _cited(ran),
                "basis": "Counted from the signature cards filed here, with the receipts of what ran.",
            }
        )
    else:
        missing.append(NO_SIGNED)
    if h.first is not None and h.receipts:
        last = clock.parse_iso(h.receipts[0]["at"])
        if last is not None:
            seconds = max(0.0, (last - h.created).total_seconds())
            out.append(
                {
                    "label": "From start to last action",
                    "value": words.span(seconds),
                    "receipts": [h.receipts[0]["id"]],
                    "basis": (
                        f"Measured from when the project was made ({words.day(h.created)}) to its last "
                        f"receipt ({words.day(last)})."
                    ),
                }
            )
    if h.ledger.calls:
        out.append(
            {
                "label": "Athena's work",
                "value": f"{words.count(h.ledger.calls, 'call')} · {words.span(h.ledger.ms / 1000)}",
                "receipts": [],
                "basis": "Measured: the time each model call took, summed from the costs ledger.",
            }
        )
        if h.ledger.cost_usd > 0:
            out.append(
                {
                    "label": "What it cost",
                    "value": f"${h.ledger.cost_usd:,.2f}",
                    "receipts": [],
                    "estimate": h.ledger.cost_estimated,
                    "basis": (
                        "At list prices for each call's tokens (est.)."
                        if h.ledger.cost_estimated
                        else "As the provider priced each call."
                    ),
                }
            )
    else:
        missing.append(NO_LEDGER)
    if h.records:
        out.append(
            {
                "label": "Records kept",
                "value": f"{h.records:,} across {words.count(len(h.kinds) or 1, 'kind')}",
                "receipts": [],
                "basis": "Counted from the record revisions the project keeps.",
            }
        )
    return out, missing


def _headline(h: History) -> str:
    if h.receipts_ok:
        return f"{words.count(h.receipts_ok, 'action')} done on your behalf"
    if h.records:
        return f"{words.count(h.records, 'record')} kept"
    return f"{h.space['name']} is delivered"


def _line(h: History, lead: str = "") -> str:
    said = [lead] if lead else []
    said.append(f"Made on {words.day(h.created)}.")
    if h.receipts:
        last = clock.parse_iso(h.receipts[0]["at"])
        if last is not None:
            said.append(f"The last action was on {words.day(last)}: {h.receipts[0]['summary'].rstrip('.')}.")
    if h.signed:
        said.append(f"You signed {words.count(h.signed, 'decision')} along the way.")
    if not h.receipts and not h.signed:
        said.append("Nothing was done on your behalf yet; what it keeps is below.")
    return " ".join(said)


def build(h: History) -> Outcome:
    """The outcome as the project stands; the archived one when its develop signature archived it."""
    archived = h.archived_outcome
    if archived is not None:
        return archived
    found, missing = facts(h)
    # The report's answer, when it has one, is the headline, its basis leading the sentence; the facts
    # are the others, so the band never says it twice.
    headline, lead = _headline(h), ""
    if _answer(h) is not None and found:
        top = found.pop(0)
        headline, lead = f"{top['label']}: {top['value']}", top.get("basis", "")
    chosen = found[:OUTCOME_FACTS_MAX]
    cited = {rid for f in chosen for rid in f["receipts"]}
    return {
        "space_id": h.space["id"],
        "headline": headline,
        "line": _line(h, lead),
        "facts": chosen,
        "receipts": [r for r in h.receipts if r["id"] in cited],
        "simulated": h.ledger.scripted > 0,
        "at": clock.iso(h.now),
        "missing": missing,
    }
