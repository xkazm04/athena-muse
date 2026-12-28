"""The records behind a figure (ADR 0093): what one binding reads now, and what each record gives the figure.

A report part's figure is computed from records (`compute.value`); the Lumen workspace opens it to show
the records it stands on, so every figure leads to its records. The binding is a report part's, one of
a pipeline's stages or an error-cost part's sides, or a part she showed in a reply (ADR 0022): it passes
the report's own door for bindings over the kinds the project keeps, and is matched exactly as the
report matches it (`compute.matching`, computed fields included). Where the binding names a field, each
record carries its figure in that field with its own unit (a currency code for money), as the sum, the
last reading, the series, the range and the bins read it; a record whose field holds no figure carries
none. The newest reading comes first: a stat by when it was measured, any other record by when it was
written. At most EVIDENCE_MAX are listed; `total` counts every one the figure reads."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena import clock, regions
from athena.contracts import EVIDENCE_MAX, Evidence, EvidenceItem, RecordItem
from athena.errors import ApiError
from athena.own import kinds, words
from athena.records.kinds import EARLIEST, instant
from athena.report import compute
from athena.report.validate import binding as checked_binding

if TYPE_CHECKING:
    from athena.app import Daemon


def _taken(item: RecordItem) -> str:
    """When a reading was taken: a stat's `measured_at`, else when the revision was written."""
    measured = item["body"].get("measured_at")
    return measured if isinstance(measured, str) and measured else item["created"]


def _own(daemon: Daemon, space_id: str, figure: str) -> Evidence:
    """The records behind a figure of the project's own rules, in the order the rule read them, with what each
    brings where the figure is a sum."""
    daemon.spaces.get(space_id)
    rev = regions.rev_of(daemon.store, space_id)
    held = words.held(daemon, space_id)
    found = next((f for f in held.figures if f["id"] == figure), None) if held else None
    if held is None or found is None:
        raise ApiError("unknown_ref", "there is no such figure in this project")
    unit = next(f.get("unit") for f in held.own["figures"] if f["key"] == found["key"])
    refs, parts = found["records"][:EVIDENCE_MAX], found.get("parts", [])
    items: list[EvidenceItem] = [{"record": r} for r in kinds.items(daemon, space_id, refs)]
    if len(parts) == len(found["records"]):
        for item, part in zip(items, parts, strict=False):
            item["figure"] = part
            if unit:
                item["unit"] = unit
    return {"items": items, "total": len(found["records"]), "region_rev": rev}


def evidence(daemon: Daemon, space_id: str, body: Any) -> Evidence:
    """The records `body["binding"]` reads in the project now, newest reading first."""
    from athena.report import compose

    if isinstance(body, dict) and isinstance(body.get("figure"), str):
        return _own(daemon, space_id, body["figure"])
    kept = compose.kinds_of(daemon, space_id)  # unknown project, or one that keeps no records
    if not isinstance(body, dict) or "binding" not in body:
        raise ApiError("bad_request", "send the binding of the figure to read its records")
    binding = checked_binding(body["binding"], kept)
    now = clock.now()
    rev = regions.rev_of(daemon.store, space_id)  # ADR 0050: read before the rows are
    matched = compute.matching(daemon.records, space_id, binding, now)
    matched.sort(key=lambda i: instant(_taken(i)) or instant(i["created"]) or EARLIEST, reverse=True)
    field = binding.get("field")
    items: list[EvidenceItem] = []
    for record in matched[:EVIDENCE_MAX]:
        item: EvidenceItem = {"record": record}
        if field:
            found = compute.figure(record, field, now)
            if found is not None:
                item["figure"] = found[0]
                if found[1] is not None:
                    item["unit"] = found[1]
        extra = compute.computed(record, now)
        if extra:
            item["computed"] = extra
        items.append(item)
    return {"items": items, "total": len(matched), "region_rev": rev}
