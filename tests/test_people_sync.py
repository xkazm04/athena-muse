"""Every copy of a shared project comes to hold the same (ADR 0070)."""

from __future__ import annotations

import json
from collections.abc import Callable

import pytest

from athena.people import log, members, sync
from people_kit import DAY, Side, exchange, hand, join, people, refusals, settle, share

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


# --- an envelope that waits for a missing one --------------------------------------------------------


def states(s: str, a: Side, b: Side) -> tuple[str, str]:
    """How each of two says the other's copy stands."""
    return sync.standing(a.store, s, b.fp)[0], sync.standing(b.store, s, a.fp)[0]


def titles(side: Side, s: str) -> list[str]:
    return sorted(r["body"]["title"] for r in side.records(s, "note"))


def second_without_the_first(by: Side, to: Side, s: str) -> bytes:
    """``by`` writes two notes, each in a bundle of its own, and only the second is read. The first."""
    by.note(s, "One", "on its way")
    first = by.bundle(to)
    by.note(s, "Two", "read before it")
    to.reads(by.bundle(to))
    assert titles(to, s) == []
    return first


def test_a_copy_that_waits_for_a_lost_bundle_does_not_say_up_to_date(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    first = second_without_the_first(ada, olga, s)
    assert states(s, olga, ada) == ("waiting", "handed_over")
    olga.reads(first)
    exchange(ada, olga, s)
    assert titles(olga, s) == ["One", "Two"] and states(s, olga, ada) == ("up_to_date", "up_to_date")


@pytest.mark.parametrize("owner_writes", [False, True])
def test_what_waits_for_one_only_a_lost_disk_held_takes_effect(people: People, owner_writes: bool) -> None:
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s)
    by, to = (olga, ada) if owner_writes else (ada, olga)
    by.back_up()
    second_without_the_first(by, to, s)
    by.put_back()
    settle(s, olga, ada, bo)
    assert [titles(side, s) for side in (olga, ada, bo)] == [["Two"]] * 3
    assert states(s, olga, ada) == states(s, olga, bo) == ("up_to_date", "up_to_date")
    assert by.found(s, "note", "title", "Two")["by"] == "person"  # her own words, back as her own


def test_an_author_put_back_twice_closes_the_gap_once_more(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    ada.back_up()
    second_without_the_first(ada, olga, s)
    for _ in range(2):
        ada.put_back()
        ask = ada.says(s, olga)
        assert ask is not None
        olga.hears(ask.sealed)
        answer = olga.says(s, ada)
        assert answer is not None
        ada.hears(answer.sealed)  # she closes it, and the computer stops before anyone hears
        assert titles(ada, s) == ["Two"]
    ada.note(s, "Three", "written since")
    settle(s, olga, ada)
    assert titles(olga, s) == titles(ada, s) == ["Three", "Two"]
    assert states(s, olga, ada) == ("up_to_date", "up_to_date")


def test_a_removal_lost_with_a_disk_is_known_from_the_welcome_after_it(people: People) -> None:
    olga, ada, bo, cy = people("Olga", "Ada", "Bo", "Cy")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s)
    bo.note(s, "Bo's", "so a welcome still names him")
    settle(s, olga, ada, bo)
    olga.back_up()
    members.remove_member(olga.store, olga.keys, s, bo.fp)
    olga.bundle(ada)  # lost
    join(olga, cy, s)
    ada.reads(olga.bundle(ada))
    olga.put_back()
    settle(s, olga, ada, bo)
    assert olga.state(s, bo) == ada.state(s, bo) == bo.state(s) == "removed"


def test_an_authors_own_that_waited_is_placed_once_they_wrote_as_far_again(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    ada.back_up()
    ada.note(s, "One", "nobody has it any more")
    ada.bundle(olga)
    ada.note(s, "Two", "came back to her alone")
    ada.bundle(olga)
    two = ada.store.query("SELECT envelope FROM people_log WHERE author_fp = ? ORDER BY seq DESC", (ada.fp,))
    ada.put_back()
    assert log.hold(ada.store, json.loads(two[0]["envelope"]), refused=False)
    ada.note(s, "Three", "under the number of the first")
    settle(s, olga, ada)
    assert titles(olga, s) == titles(ada, s) == ["Three", "Two"]
    assert states(s, olga, ada) == ("up_to_date", "up_to_date")


def test_a_lost_one_that_turns_up_after_all_is_kept_beside_the_empty_one(people: People) -> None:
    olga, ada = people("Olga", "Ada")
    s = share(olga)
    join(olga, ada, s)
    ada.back_up()
    first = second_without_the_first(ada, olga, s)
    ada.put_back()
    settle(s, olga, ada)
    olga.reads(first)
    settle(s, olga, ada)
    assert titles(olga, s) == titles(ada, s) == ["One", "Two"]
    assert states(s, olga, ada) == ("up_to_date", "up_to_date")


# --- a change to a record of someone this copy does not know -----------------------------------------


def dinner(side: Side, s: str) -> list[str]:
    return [r["body"]["title"] for r in side.records(s, "event")]


def owner_forgets_cy(olga: Side, s: str, cy: Side, ada: Side, *others: Side) -> None:
    """Cy came after Olga's backup and wrote an event, Ada changed it, and Olga is put back. She has written
    since, so what is past her last number comes to her before the welcome that names Cy."""
    olga.back_up()
    join(olga, cy, s)
    cy.event(s, "Dinner")
    settle(s, olga, cy, ada, *others)
    held = ada.found(s, "event", "title", "Dinner")
    ada.put(s, "event", {**held["body"], "title": "Dinner at eight", "key": held["key"]})
    settle(s, olga, ada, cy, *others)
    olga.put_back()
    for n in range(3):
        olga.note(s, f"n{n}", "written since")


def test_a_change_heard_before_the_welcome_of_whose_record_it_is_still_stands(people: People) -> None:
    olga, ada, cy = people("Olga", "Ada", "Cy")
    s = share(olga)
    join(olga, ada, s)
    owner_forgets_cy(olga, s, cy, ada)
    settle(s, olga, ada, cy)
    assert dinner(olga, s) == dinner(ada, s) == dinner(cy, s) == ["Dinner at eight"]
    assert olga.holds(s) == ada.holds(s) == cy.holds(s)
    assert states(s, olga, ada) == states(s, olga, cy) == ("up_to_date", "up_to_date")


def test_a_member_takes_the_owners_word_for_a_change_before_they_know_whose_record_it_is(
    people: People,
) -> None:
    olga, ada, bo, cy = people("Olga", "Ada", "Bo", "Cy")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s)
    bo.back_up()
    owner_forgets_cy(olga, s, cy, ada, bo)
    bo.put_back()
    exchange(bo, olga, s)  # both are past the number of the welcome, and neither has it
    settle(s, olga, ada)
    settle(s, olga, bo)
    assert dinner(olga, s) == dinner(bo, s) == ["Dinner at eight"]
    assert olga.holds(s) == ada.holds(s) == bo.holds(s)


def test_a_change_to_a_record_of_nobody_stops_its_authors_words_alone(
    people: People, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(log, "HELD_MAX", 5)
    olga, ada, bo = people("Olga", "Ada", "Bo")
    s = share(olga)
    join(olga, ada, s)
    join(olga, bo, s)
    body = {"title": "Nobody's", "starts_at": DAY, "status": "planned", "key": "k"}
    said = {"kind": "event", "key": "k", "of": "ab" * 32, "clock": 1, "by": "person", "body": body}
    log.write(ada.store, ada.keys, s, "record", dict(said))
    for n in range(9):
        ada.note(s, f"n{n}", "behind it")
    bo.note(s, "Bo's", "goes on")
    for _ in range(3):
        settle(s, olga, ada, bo)
    held = olga.store.query("SELECT 1 FROM people_log WHERE turn IS NULL")
    assert len(held) == 5  # and no more, however often she says it
    assert titles(olga, s) == titles(bo, s) == ["Bo's"] and "Bo's" in titles(ada, s)
    assert states(s, olga, ada) == ("waiting", "waiting")
    assert states(s, olga, bo) == ("up_to_date", "up_to_date")
