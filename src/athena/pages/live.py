"""Two weeks lived with a page before anybody sees it: likely entries, and the records and the days they
make. The window shows the page on those days to nobody (`PageCheckedBody.days`). W1.3 builds it."""

from __future__ import annotations

from dataclasses import dataclass, field

from athena.calls import Call
from athena.contracts import OwnSet, PageDay, PagePromise, PageRecord, PageRow
from athena.pages import kept


@dataclass(frozen=True)
class Entry:
    """What the person would likely do on one of those days."""

    day: str
    what: str
    rows: list[PageRow] = field(default_factory=list)
    remove: list[str] = field(default_factory=list)  # "kind:key"


def likely(
    call: Call, talk: str, own: OwnSet, promise: PagePromise, records: list[PageRecord], day: str
) -> list[Entry]:
    """Likely entries of two weeks, the first an hour after the telling: one call of the writer (surface
    `page_live`), made while the page is drawn (W1.3)."""
    return []


def after(own: OwnSet, records: list[PageRecord], entries: list[Entry], day: str) -> list[PageRecord]:
    """The records as they stand once every entry up to that day is in; the ones given stay as they are
    (W1.3)."""
    return records


def days(day: str, entries: list[Entry]) -> dict[PageDay, str]:
    """The five days the page is shown on: as it is, after the first entry, tomorrow, after a week not
    opened, after two weeks (W1.3)."""
    return {"today": kept.case()["day"]}
