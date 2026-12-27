"""Every copy of a shared project comes to hold the same (ADR 0070)."""

from __future__ import annotations

from collections.abc import Callable

from people_kit import Side, exchange, hand, join, people, refusals, settle, share

__all__ = ["people"]


People = Callable[..., list[Side]]


def test_events_notes_and_answers_reach_everyone_and_a_removal_reaches_them_too(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    olga.event(s, "Dinner", place="The boathouse")
    join(olga, ada, s)
    join(olga, bo, s)
    dinner = ada.found(s, "event", "title", "Dinner")
    ada.put(s, "rsvp", {"event_key": dinner["key"], "answer": "yes"})
    bo.put(s, "rsvp", {"event_key": bo.found(s, "event", "title", "Dinner")["key"], "answer": "maybe"})
    ada.note(s, "Food", "Bo brings salad")
    assert refusals(settle(s, olga, ada, bo)) == []
    assert olga.holds(s) == ada.holds(s) == bo.holds(s)
    assert len(olga.holds(s)) == 4
    # both answers name the owner's own event, by the owner's own key
    assert {r["body"]["event_key"] for r in olga.records(s, "rsvp")} == {"Dinner"}
    # Bo changes Ada's note: one note, everywhere
    food = bo.found(s, "note", "title", "Food")
    bo.put(s, "note", {"title": "Food", "text": "Bo brings two salads", "key": food["key"]})
    settle(s, olga, ada, bo)
    assert [r["body"]["text"] for r in ada.records(s, "note")] == ["Bo brings two salads"]
    # Ada removes the event: it goes from all, and its words from every log
    ada.daemon.records.remove(ada.found(s, "event", "title", "Dinner")["id"])
    settle(s, olga, ada, bo)
    for side in (olga, ada, bo):
        assert side.records(s, "event") == []
        assert not side.store.query("SELECT 1 FROM people_log WHERE envelope LIKE '%boathouse%'")
    assert olga.holds(s) == ada.holds(s) == bo.holds(s)


def test_files_go_with_the_project_and_with_what_names_them(people: People) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    big = bytes(range(256)) * 40_000  # over two parcels
    plan = olga.file(s, "plan.bin", big)
    olga.note(s, "Plan", "see the file")
    olga.put(s, "note", {"title": "Plan", "text": "see the file", "files": [plan["id"]], "key": "Plan"})
    join(olga, ada, s)
    small = ada.file(s, "list.txt", b"bread, cheese")
    ada.put(s, "note", {"title": "List", "text": "what to buy", "files": [small["id"]], "key": "List"})
    hand(ada, olga)
    join(olga, bo, s)
    settle(s, olga, ada, bo)
    assert olga.holds(s) == ada.holds(s) == bo.holds(s)
    kept = bo.found(s, "note", "title", "Plan")["body"]["files"]
    assert bo.daemon.files.path(bo.daemon.files.get(bo.space(s), kept[0])).read_bytes() == big
    bo.daemon.files.remove(bo.space(s), kept[0])
    settle(s, olga, ada, bo)
    for side in (olga, ada, bo):
        assert [f["name"] for f in side.daemon.files.list(side.space(s))] == ["list.txt"]
        assert len(list((side.root / "spaces" / side.space(s) / "files").glob("[0-9a-f]*"))) == 1


def test_bundles_alone_do_as_well(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    olga.note(s, "One", "1")
    lost = olga.bundle()
    assert lost and olga.bundle() == b""  # handed over: not carried twice
    olga.note(s, "Two", "2")
    later = olga.bundle()
    assert ada.reads(later)[0].held == 1  # type: ignore[union-attr]
    assert ada.records(s) == []
    ada.reads(lost)
    assert len(ada.records(s)) == 2
    olga.note(s, "Three", "3")
    olga.bundle()  # lost for good
    exchange(ada, olga, s)  # a direct word starts from what she has, whatever bundles carried
    assert olga.holds(s) == ada.holds(s)
