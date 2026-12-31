"""The reports other people sent: each version is opened with figures worked out from this copy's records."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from athena.errors import ApiError
from athena.people import sent
from athena.report import versions
from people_kit import Side, exchange, join, people, share

__all__ = ["people"]

COUNT = {
    "id": "b1",
    "kind": "stat",
    "title": "Notes so far",
    "span": 4,
    "binding": {"kind": "note", "metric": "count"},
    "config": {},
}


def _compose(side: Side, space: str, title: str) -> None:
    spec = {"v": 1, "vocab": 4, "title": title, "blocks": [COUNT]}
    with side.store.tx() as db:
        versions.save(db, space, spec, by="athena", saved="composed", made={"b1": "composed"})  # type: ignore[arg-type]


def test_a_sent_report_is_listed_and_opened_with_this_copys_figures(
    people: Callable[..., list[Side]],
) -> None:
    ann, bob = people("Ann", "Bob")
    shared = share(ann, "Autumn market")
    ann.note(shared, "stalls", "twelve")
    _compose(ann, ann.space(shared), "Where the market stands")
    join(ann, bob, shared)
    exchange(bob, ann, shared)

    listed = sent.every(bob.daemon)["items"]
    assert [(r["project"], r["owner_name"], r["title"], r["parts"]) for r in listed] == [
        ("Autumn market", "Ann", "Where the market stands", 1)
    ]
    first = sent.one(bob.daemon, shared, listed[0]["version"])
    assert first["view"]["values"]["b1"]["count"] == 1

    # a record that comes later counts in the version that came before it: the layout came, never a figure
    ann.note(shared, "lamps", "borrowed")
    exchange(bob, ann, shared)
    assert sent.one(bob.daemon, shared, listed[0]["version"])["view"]["values"]["b1"]["count"] == 2
    # the owner's own report was sent by nobody
    assert sent.every(ann.daemon)["items"] == []
    with pytest.raises(ApiError):
        sent.one(bob.daemon, shared, 99)
