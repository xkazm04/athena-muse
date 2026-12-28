"""How a project stands in her reading, the person's word over it, and her journal (ADR NEXT-sp)."""

from __future__ import annotations

import pytest

from athena.app import Daemon
from athena.contracts import JournalPages, ProjectReading
from athena.errors import ApiError
from athena.portfolio import routes, store
from shape_kit import conforms

ROAD: list[store.ReadingStep] = [
    {"text": "The offer", "state": "done"},
    {"text": "The deposit", "state": "now"},
]


def _read(daemon: Daemon, space_id: str) -> ProjectReading | None:
    summary = daemon.spaces.get(space_id)
    daemon.spaces.stamp_used([summary], space_id)
    store.stamp(daemon.store, [summary], space_id)
    return summary.get("reading")


def test_a_project_she_has_not_read_says_nothing(daemon: Daemon) -> None:
    assert _read(daemon, daemon.spaces.create({"name": "Flat"})["id"]) is None


def test_the_persons_word_stands_over_hers_until_it_is_given_back(daemon: Daemon) -> None:
    flat = daemon.spaces.create({"name": "Flat"})["id"]
    store.put_reading(daemon.store, flat, "Home", "The bank answered.", ROAD)
    hers = _read(daemon, flat)
    assert hers is not None
    conforms(hers, ProjectReading)
    assert (hers["category"], hers["category_by"], hers["steps"], hers["stale"]) == (
        "Home",
        "athena",
        ROAD,
        False,
    )
    store.set_own(daemon.store, flat, {"category": "Money"})
    store.put_reading(daemon.store, flat, "Travel", "Read again.", [])  # she reads it once more
    own = _read(daemon, flat)
    assert own is not None
    assert (own["category"], own["category_by"], own["stand"]) == ("Money", "person", "Read again.")
    store.set_own(daemon.store, flat, None)
    back = _read(daemon, flat)
    assert back is not None and (back["category"], back["category_by"]) == ("Travel", "athena")


def test_a_word_on_a_project_she_never_read_goes_without_a_trace(daemon: Daemon) -> None:
    flat = daemon.spaces.create({"name": "Flat"})["id"]
    store.set_own(daemon.store, flat, {"category": "Money"})
    assert store.categories(daemon.store) == {"categories": [{"name": "Money", "projects": 1}], "unread": 0}
    store.set_own(daemon.store, flat, None)
    assert _read(daemon, flat) is None
    assert store.categories(daemon.store) == {"categories": [], "unread": 1}


def test_the_road_of_a_project_with_goals_is_its_goals() -> None:
    goals = [
        {"title": "A", "status": "done"},
        {"title": "B", "status": "queued"},
        {"title": "C", "status": "running"},
        {"title": "D", "status": "dropped"},
    ]
    assert [(s["text"], s["state"]) for s in store.road(goals)] == [
        ("A", "done"),
        ("C", "now"),
        ("B", "ahead"),
    ]
    many = [{"title": str(n), "status": "done" if n < 9 else "proposed"} for n in range(20)]
    road = store.road(many)
    assert [s["state"] for s in road] == ["done", "done", "now", "ahead", "ahead", "ahead"]
    assert road[1]["text"] == "8"  # the last that was done, beside the one that is now
    assert [s["state"] for s in store.road(many[:9])] == ["done"] * 6


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"category": " "},
        {"category": "x" * 33},
        {"steps": [{"text": "a", "state": "soon"}]},
        {"steps": [{"text": "a", "state": "now"}, {"text": "b", "state": "now"}]},
        {"steps": [{"text": "a", "state": "done"}] * 7},
    ],
)
def test_a_word_that_does_not_fit_is_refused(body: dict[str, object]) -> None:
    with pytest.raises(ApiError):
        routes.own_of(body)


def test_her_journal_is_read_by_pages_and_loses_those_about_an_erased_project(daemon: Daemon) -> None:
    flat, japan = (daemon.spaces.create({"name": n})["id"] for n in ("Flat", "Japan"))
    for day, about in (("2026-12-01", [flat]), ("2026-12-02", [flat, japan]), ("2026-12-03", [japan])):
        store.put_page(daemon.store, day, f"On {day}.", about)
    first = store.pages(daemon.store, limit=2)
    conforms(first, JournalPages)
    assert ([d["day"] for d in first["days"]], first["more"]) == (["2026-12-03", "2026-12-02"], True)
    assert [d["day"] for d in store.pages(daemon.store, "2026-12-02")["days"]] == ["2026-12-01"]
    daemon.spaces.erase(flat)
    assert [d["day"] for d in store.pages(daemon.store)["days"]] == ["2026-12-03"]
