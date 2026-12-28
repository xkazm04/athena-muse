"""The kinds a project keeps for itself, and their records. W1.2 builds it on `PAGE_TABLES` and on rows of
`records` of the kind `own`; until then every answer is the kept project's, whatever project asks."""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING

from athena.contracts import OwnSet, PageBy, PageRecord, PageRow
from athena.pages import kept

if TYPE_CHECKING:
    from athena.app import Daemon


def of(daemon: Daemon, space_id: str) -> OwnSet:
    """All the project keeps that is its own, as it stands now; an empty set of revision 0 before there is
    any (W1.2)."""
    return kept.case()["own"]


def put_set(daemon: Daemon, space_id: str, new: OwnSet, *, by: PageBy, words: str) -> int:
    """Keeps a changed set as one line of what was done and answers its new revision. Refuses, with the
    number of records, one that would lose what a field holds (W1.2)."""
    return new["rev"] + 1


def records(daemon: Daemon, space_id: str, *, day: str | None = None) -> list[PageRecord]:
    """Every own record, made of all its revisions, in the order they were first kept; `day`: as they stood
    at the end of that day (W1.2)."""
    return kept.case()["records"]


def put_own(
    daemon: Daemon,
    space_id: str,
    rows: list[PageRow],
    *,
    by: PageBy,
    origin: str,
    change: int,
    usual: Mapping[str, Mapping[str, str]] | None = None,
) -> list[PageRecord]:
    """Writes the rows as one step of line `change`, checked against the project's set, and answers them as
    they stand after it. `origin` is where these fields came from: an `OriginKind`, with ":" and its ref where
    it has one ("file:fil_..."). What comes from "model" is `guessed`, field by field, so a record of which
    the person told a part is put in two calls. `usual`: "kind:key" -> field -> the trade it is usual in
    (W1.2)."""
    return [kept.put(row) for row in rows]


def taken(daemon: Daemon, space_id: str, refs: list[str], *, by: PageBy, change: int) -> list[str]:
    """Takes records out ("kind:key") as a step of line `change`, every revision kept, and answers those it
    took: one that is not there is left out of the answer (W1.2)."""
    there = {f"{r['kind']}:{r['key']}" for r in kept.case()["records"]}
    return [ref for ref in refs if ref in there]
