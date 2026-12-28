"""Forgetting reaches what she wrote out of it (`memory_told.py`, ADR NEXT-sp): the pages of her journal, her
readings of the projects, and what of them is exported."""

from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

import pytest

from athena import delivery, export
from athena.app import Daemon
from athena.contracts import MemoryRow, RecordOrigin
from athena.develop import decisions
from athena.errors import ApiError
from athena.memory import Source, memory_sha
from athena.portfolio import journal, reader, rounds, store
from athena.usage.params import Params
from partner_kit import Hands
from portfolio_kit import READ, Model, clocks, flat, runs_on
from records_kit import creator

TODAY = "2026-12-01"
PERSON = Source(by="person")
PEER = "dev_bbbbbbbbbbbb"


@pytest.fixture
def hands(monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> Hands:
    hands = clocks(monkeypatch)
    daemon.memory._now = hands.now
    return hands


@pytest.fixture
def heard(daemon: Daemon) -> list[Any]:
    """What the windows are told from here on, without the project's own news."""
    out: list[Any] = []
    daemon.events.listen(lambda e: out.append((e["type"], e.get("space_id"))))
    return out


def _page(daemon: Daemon, engine: Model | None = None) -> str:
    """Writes the page of today; what she was told."""
    engine = engine or Model("A day.")
    journal.write_one(daemon, TODAY, engine)  # type: ignore[arg-type]
    return engine.user()


def _shown(daemon: Daemon) -> bool:
    return bool(store.pages(daemon.store)["days"])


def _kept(daemon: Daemon) -> int:
    return int(daemon.store.query("SELECT COUNT(*) AS n FROM journal")[0]["n"])


def _a_day_later(daemon: Daemon, hands: Hands) -> None:
    hands.later(days=1, seconds=1)
    daemon.memory.sweep()


def _fact(daemon: Daemon, space_id: str = "", text: str = "Petr eats fish", **more: Any) -> MemoryRow:
    return daemon.memory.write_fact(space_id, text, source=PERSON, **more)


def _exchange(
    daemon: Daemon, space_id: str, asked: str, reply: str, held: list[MemoryRow] | None = None
) -> str:
    """One exchange with the memory of it, as a turn leaves them; the question's id."""
    question = daemon.conversation.append(space_id, "person", asked)["id"]
    items: Any = [
        {"id": m["id"], "line": m["line"], "kind": m["kind"], "space_id": space_id, "how": "kept"}
        for m in held or []
    ]
    parts: Any = [{"kind": "recalled", "items": items, "at_ms": 0}, {"kind": "text", "text": reply}]
    daemon.conversation.append(space_id, "athena", reply, answers=question, parts=parts)
    daemon.memory.append_episode(space_id, f"{asked}\n{reply}", source=Source(turn_id=question))
    return question


# --- a page -----------------------------------------------------------------------------------------


@pytest.mark.parametrize("more", [{}, {"personal": True}])
def test_a_page_is_away_while_a_fact_of_it_is_and_goes_with_it(
    hands: Hands, daemon: Daemon, heard: list[Any], more: dict[str, Any]
) -> None:
    fact = _fact(daemon, **more)
    assert "Petr eats fish" in _page(daemon) and _shown(daemon)
    assert heard == [("journal_changed", None)]
    daemon.memory.delete("", fact["id"])
    assert not _shown(daemon) and _kept(daemon) == 1 and len(heard) == 2
    daemon.memory.restore("", fact["id"])
    assert _shown(daemon) and heard == [("journal_changed", None)] * 3
    daemon.memory.delete("", fact["id"])
    _a_day_later(daemon, hands)
    assert _kept(daemon) == 0


def test_forgetting_something_else_leaves_the_page_and_tells_nobody(
    hands: Hands, daemon: Daemon, heard: list[Any]
) -> None:
    _fact(daemon)
    _page(daemon)
    heard.clear()
    other = _fact(daemon, text="Jana dances")
    daemon.memory.delete("", other["id"])
    _a_day_later(daemon, hands)
    assert _shown(daemon) and heard == []


def test_a_fact_in_other_words_takes_the_page_of_the_old_ones(
    hands: Hands, daemon: Daemon, heard: list[Any]
) -> None:
    fact = _fact(daemon)
    _page(daemon)
    daemon.memory.edit("", fact["id"], "Petr eats fish")  # the same words: nothing went
    assert _shown(daemon) and len(heard) == 1
    daemon.memory.edit("", fact["id"], "Petr eats no fish")
    assert _kept(daemon) == 0 and len(heard) == 2
    assert "Petr eats no fish" in _page(daemon) and _shown(daemon)


def test_a_wrong_fact_hides_the_page_and_one_that_changed_does_not(
    hands: Hands, daemon: Daemon, heard: list[Any]
) -> None:
    fact = _fact(daemon)
    _page(daemon)
    now = daemon.memory.supersede("", fact["id"], "Petr eats rice", source=PERSON).row
    assert _shown(daemon) and len(heard) == 1  # the old one held then, and is kept as that
    daemon.memory.replace("", now["id"], "Petr eats bread", source=PERSON)
    assert not _shown(daemon) and len(heard) == 2  # it leads to one that never held
    daemon.memory.take_back("", daemon.memory.kept("")[0]["id"])
    assert _shown(daemon)


def test_a_page_that_told_what_held_before_goes_with_the_fact(hands: Hands, daemon: Daemon) -> None:
    old = _fact(daemon)
    hands.later(days=-2)
    daemon.store.run("UPDATE memory SET created = '2026-11-01T12:00:00Z'")
    hands.later(days=2)
    now = daemon.memory.supersede("", old["id"], "Petr eats rice", source=Source(by="athena")).row
    assert "Petr eats fish" in _page(daemon)
    given = daemon.store.query("SELECT given FROM journal")[0]["given"]
    assert json.loads(given) == sorted([old["id"], now["id"]])


def test_the_same_words_held_otherwise_are_not_forgotten(hands: Hands, daemon: Daemon) -> None:
    question = _exchange(daemon, "", "Petr eats fish, keep that", "Kept.")
    fact = daemon.memory.write_fact("", "Petr eats fish", source=Source(turn_id=question))
    _page(daemon)
    again = daemon.memory.supersede("", fact["id"], "Petr eats fish", source=PERSON, always=True).row
    assert again["id"] != fact["id"] and _shown(daemon)
    _a_day_later(daemon, hands)
    assert _shown(daemon) and "keep that" in _page(daemon)
    daemon.memory.delete("", again["id"])  # and are, once they are under their new id
    assert not _shown(daemon)


def test_a_fact_that_was_moved_is_still_the_one_the_page_told(hands: Hands, daemon: Daemon) -> None:
    space_id = flat(daemon)
    fact = _fact(daemon, space_id)
    _page(daemon)
    daemon.memory.make_core(space_id, fact["id"])
    assert _shown(daemon)
    daemon.memory.forget(fact["id"])
    assert not _shown(daemon)


def test_a_paired_computer_that_forgets_takes_the_page_too(
    hands: Hands, daemon: Daemon, heard: list[Any]
) -> None:
    fact = _fact(daemon)
    _page(daemon)
    at = "2026-12-01T12:00:00Z"
    mark = {"id": fact["id"], "kind": "fact", "created": fact["created"], "why": "deleted", "at": at}
    assert daemon.memory.withdraw({**mark, "sha256": memory_sha("Petr eats fish")}, peer_id=PEER)
    assert not _shown(daemon) and len(heard) == 2


def test_an_erased_project_takes_a_page_that_told_a_fact_before_it_was_in_it(
    hands: Hands, daemon: Daemon, heard: list[Any]
) -> None:
    space_id, fact = flat(daemon), _fact(daemon)
    daemon.store.run("DELETE FROM turns")
    daemon.store.run("DELETE FROM memory WHERE space_id = ?", (space_id,))
    _page(daemon)
    assert store.pages(daemon.store)["days"][0]["projects"] == []
    daemon.memory.move("", fact["id"], space_id)
    daemon.spaces.erase(space_id)
    assert _kept(daemon) == 0 and heard == [("journal_changed", None)] * 2


# --- what was said ----------------------------------------------------------------------------------


def test_an_exchange_that_was_forgotten_hides_the_page_and_is_told_in_no_other(
    hands: Hands, daemon: Daemon
) -> None:
    _exchange(daemon, "", "Petr is ill", "I am sorry to hear it.")
    _exchange(daemon, "", "We go by train", "At nine.")
    said = daemon.memory.page("", "episode", 9)["rows"][-1]
    assert "Petr is ill" in _page(daemon)
    daemon.memory.delete("", said["id"])
    assert not _shown(daemon)
    told = _page(daemon)  # written anew, out of the rest of the day
    assert _shown(daemon) and "Petr is ill" not in told and "sorry" not in told and "by train" in told
    _a_day_later(daemon, hands)
    told = _page(daemon)
    assert "Petr is ill" not in told and "sorry" not in told and "by train" in told
    talk = [t["text"] for t in daemon.conversation.list("")]
    assert "Petr is ill" in talk  # the conversation has it still


def test_a_fact_takes_the_exchange_it_was_kept_from_along(hands: Hands, daemon: Daemon) -> None:
    question = _exchange(daemon, "", "Petr is ill, keep that", "Kept.")
    hands.later(hours=8)  # signed when the page was written
    _page(daemon)
    fact = daemon.memory.write_fact("", "Petr is ill", source=Source(turn_id=question, card_id="card_1"))
    daemon.memory.delete("", fact["id"])
    assert not _shown(daemon)
    daemon.memory.restore("", fact["id"])
    daemon.memory.edit("", fact["id"], "Petr is well")
    assert _kept(daemon) == 0
    told = _page(daemon)
    assert "Petr is well" in told and "keep that" not in told and "Kept." not in told


@pytest.mark.parametrize(("reply", "says"), [("No fish then, as Petr eats none.", True), ("At nine.", False)])
def test_a_reply_that_repeats_a_fact_was_made_of_it(
    hands: Hands, daemon: Daemon, reply: str, says: bool
) -> None:
    fact = _fact(daemon)
    daemon.store.run("UPDATE memory SET created = '2026-11-01T12:00:00Z'")  # told by a page long ago
    _exchange(daemon, "", "What do we cook?", reply, [fact])
    _exchange(daemon, "", "And tomorrow?", "Soup.", [fact])
    assert reply in _page(daemon)
    daemon.memory.delete("", fact["id"])
    assert _shown(daemon) is not says
    _a_day_later(daemon, hands)
    assert _kept(daemon) == (0 if says else 1)
    told = _page(daemon)
    assert (reply in told) is not says and "Soup." in told


def test_what_ends_by_the_retention_setting_takes_no_page(hands: Hands, daemon: Daemon) -> None:
    _exchange(daemon, "", "We go by train", "At nine.")
    _page(daemon)
    daemon.settings.set("episode_days", "30")
    hands.later(days=40)
    assert daemon.memory.sweep().episodes == 1 and _shown(daemon)


@pytest.mark.parametrize("how", ["cleared", "one"])
def test_a_delivery_that_clears_the_talk_leaves_the_page_and_one_that_forgets_does_not(
    hands: Hands, daemon: Daemon, heard: list[Any], how: str
) -> None:
    space_id: str = daemon.spaces.create({"name": "Trip"})["id"]
    _exchange(daemon, space_id, "We go by train", "At nine.")
    _exchange(daemon, space_id, "And back?", "By bus.")
    _page(daemon)
    _read(daemon, space_id)
    heard.clear()
    daemon.store.run("UPDATE spaces SET phase = 'delivered' WHERE id = ?", (space_id,))
    item = delivery.review(daemon, space_id)["items"][0]
    named = {"drop": [item["memory"]["id"]], "revs": {item["memory"]["id"]: item["rev"]}}
    # the window names those it listed, also when all of them go
    done = delivery.apply(daemon, space_id, named | ({"drop_exchanges": 2} if how == "cleared" else {}))
    assert len(done["dropped"]) == (2 if how == "cleared" else 1)
    stays = how == "cleared"
    assert _shown(daemon) is stays and (_reading(daemon, space_id) is not None) is stays
    assert (heard == []) is stays
    _a_day_later(daemon, hands)
    assert _kept(daemon) == int(stays) and (_reading(daemon, space_id) is not None) is stays
    assert ("By bus." in _page(daemon)) is stays  # what was said may still be told, unless it was forgotten


def test_a_fact_let_go_of_while_the_talk_is_cleared_is_forgotten(hands: Hands, daemon: Daemon) -> None:
    space_id: str = daemon.spaces.create({"name": "Trip"})["id"]
    question = _exchange(daemon, space_id, "We go by train", "At nine.")
    fact = daemon.memory.write_fact(space_id, "They go by train", source=Source(turn_id=question))
    _page(daemon)
    daemon.store.run("UPDATE spaces SET phase = 'delivered' WHERE id = ?", (space_id,))
    revs = {i["memory"]["id"]: i["rev"] for i in delivery.review(daemon, space_id)["items"]}
    body = {"drop": [fact["id"]], "revs": {fact["id"]: revs[fact["id"]]}, "drop_exchanges": 1}
    delivery.apply(daemon, space_id, body)
    assert not _shown(daemon)
    _a_day_later(daemon, hands)
    assert _kept(daemon) == 0


# --- while she writes -------------------------------------------------------------------------------


@pytest.mark.parametrize("how", ["forget", "edit"])
def test_what_is_forgotten_while_she_writes_is_in_no_page(hands: Hands, daemon: Daemon, how: str) -> None:
    fact, engine = _fact(daemon), Model("A day.")
    _fact(daemon, text="Jana dances")

    def meanwhile() -> None:
        engine.meanwhile = lambda: None
        if how == "forget":
            daemon.memory.delete("", fact["id"])
        else:
            daemon.memory.edit("", fact["id"], "Petr eats no fish")

    engine.meanwhile = meanwhile
    with pytest.raises(ApiError) as e:
        _page(daemon, engine)
    assert e.value.code is not None and e.value.code["code"] == "portfolio.journal.erased"
    assert _kept(daemon) == 0
    told = _page(daemon, engine)
    assert "Petr eats fish" not in told and "Jana dances" in told


def test_a_page_that_lost_something_is_written_at_the_next_look(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon
) -> None:
    fact, engine = _fact(daemon), Model("A day.")
    _fact(daemon, text="Jana dances")
    runs_on(monkeypatch, engine)

    def meanwhile() -> None:
        engine.meanwhile = lambda: None
        daemon.memory.delete("", fact["id"])

    engine.meanwhile = meanwhile
    hands.later(hours=11)
    assert not rounds.tick(daemon) and not _shown(daemon)
    hands.later(minutes=1)
    assert rounds.tick(daemon) and _shown(daemon) and "Petr" not in engine.user()


# --- a reading --------------------------------------------------------------------------------------


def _read(daemon: Daemon, space_id: str, engine: Model | None = None) -> Model:
    engine = engine or Model()
    reader.read_one(daemon, space_id, engine)  # type: ignore[arg-type]
    return engine


def _reading(daemon: Daemon, space_id: str) -> Any:
    summary = daemon.spaces.get(space_id)
    daemon.spaces.stamp_used([summary], space_id)
    store.stamp(daemon.store, [summary], space_id)
    return summary.get("reading")


def _due(daemon: Daemon, hands: Hands) -> list[str]:
    return [why for _, why in rounds._due(daemon, hands.now(), timedelta(minutes=30))]


def test_a_reading_is_away_while_a_fact_of_the_project_is(
    hands: Hands, daemon: Daemon, heard: list[Any]
) -> None:
    space_id = flat(daemon)
    _read(daemon, space_id)
    fact = daemon.memory.kept(space_id)[0]
    assert _reading(daemon, space_id)["stand"] == READ["stand"] and _due(daemon, hands) == []
    heard.clear()
    daemon.memory.delete(space_id, fact["id"])
    assert _reading(daemon, space_id) is None and _due(daemon, hands) == [rounds.FORGOTTEN]
    assert store.categories(daemon.store) == {"categories": [], "unread": 1}
    assert heard == [("space_changed", space_id)]
    daemon.memory.restore(space_id, fact["id"])
    assert _reading(daemon, space_id)["stand"] == READ["stand"] and _due(daemon, hands) == []


@pytest.mark.parametrize("how", ["later", "edit"])
def test_what_the_person_said_of_a_project_stays(hands: Hands, daemon: Daemon, how: str) -> None:
    space_id = flat(daemon)
    _read(daemon, space_id)
    own: Any = {"category": "Garden", "steps": [{"text": "Dig", "state": "now"}]}
    store.set_own(daemon.store, space_id, own)
    fact = daemon.memory.kept(space_id)[0]
    if how == "edit":
        daemon.memory.edit(space_id, fact["id"], "The bank said no")
    else:
        daemon.memory.delete(space_id, fact["id"])
    for _ in range(2):  # in the trash, and gone from it
        found = _reading(daemon, space_id)
        assert (found["category"], found["steps"], found["stand"]) == ("Garden", own["steps"], "")
        assert _due(daemon, hands) == [rounds.FORGOTTEN]
        _a_day_later(daemon, hands)
    held = daemon.store.query("SELECT body, given FROM project_readings")[0]
    assert tuple(held) == ("{}", "[]")
    _read(daemon, space_id)
    found = _reading(daemon, space_id)
    assert (found["category"], found["stand"]) == ("Garden", READ["stand"]) and _due(daemon, hands) == []


def test_a_reading_that_was_lost_is_owed_until_it_is_read(hands: Hands, daemon: Daemon) -> None:
    space_id = flat(daemon)
    _read(daemon, space_id)
    daemon.memory.delete(space_id, daemon.memory.kept(space_id)[0]["id"])
    _a_day_later(daemon, hands)
    assert _reading(daemon, space_id) is None and _due(daemon, hands) == [rounds.FORGOTTEN]
    store.set_own(daemon.store, space_id, None)  # and giving nothing back does not settle it
    assert _due(daemon, hands) == [rounds.FORGOTTEN]


def test_it_is_read_again_at_the_next_look_and_without_what_was_forgotten(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon
) -> None:
    Params(daemon.settings).set("journal_on", False)
    space_id = flat(daemon)
    question = _exchange(daemon, space_id, "The bank answered on Monday", "Good news.")
    engine = _read(daemon, space_id)
    runs_on(monkeypatch, engine)
    fact = daemon.memory.write_fact(space_id, "The bank answered", source=Source(turn_id=question))
    assert "Good news." in engine.user() and not rounds.tick(daemon)
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space_id,))
    daemon.memory.delete(space_id, fact["id"])
    assert rounds.tick(daemon)  # closed, and used a moment ago
    assert "Good news." not in engine.user() and "Two flats are left" in engine.user()
    assert _reading(daemon, space_id) is not None and not rounds.tick(daemon)


def test_a_reading_that_fails_after_it_is_not_tried_every_minute(
    monkeypatch: pytest.MonkeyPatch, hands: Hands, daemon: Daemon
) -> None:
    Params(daemon.settings).set("journal_on", False)
    space_id, engine = flat(daemon), Model("no JSON")
    runs_on(monkeypatch, engine)
    hands.later(hours=1)
    assert not rounds.tick(daemon) and len(engine.sent) == 1  # nothing came of it
    store.put_reading(
        daemon.store, space_id, "Home", "Read.", [], given=[daemon.memory.kept(space_id)[0]["id"]]
    )
    daemon.memory.delete(space_id, daemon.memory.kept(space_id)[0]["id"])
    for tries in (2, 2):  # at once whatever failed before, and then not until hours later
        assert not rounds.tick(daemon) and len(engine.sent) == tries
        hands.later(minutes=1)
    hands.later(hours=6)
    assert not rounds.tick(daemon) and len(engine.sent) == 3


@pytest.mark.parametrize("by", ["turn", "card"])
def test_a_fact_kept_from_its_talk_for_every_project_is_the_projects_too(
    hands: Hands, daemon: Daemon, by: str
) -> None:
    space_id = flat(daemon)
    question = _exchange(daemon, space_id, "Petr is ill", "I am sorry.")
    card = daemon.gate.file(space_id, "remember", {"text": "Petr is ill"}, "Remember: Petr is ill")
    source = Source(turn_id=question) if by == "turn" else Source(card_id=card["id"])
    fact = daemon.memory.write_fact("", "Petr is ill", source=source)
    _read(daemon, space_id)
    daemon.memory.delete("", fact["id"])
    assert _reading(daemon, space_id) is None


@pytest.mark.parametrize("how", ["forget", "edit"])
def test_what_is_forgotten_while_she_reads_is_in_no_reading(hands: Hands, daemon: Daemon, how: str) -> None:
    space_id, engine = flat(daemon), Model()
    fact = daemon.memory.kept(space_id)[0]

    def meanwhile() -> None:
        if how == "forget":
            daemon.memory.delete(space_id, fact["id"])
        else:
            daemon.memory.edit(space_id, fact["id"], "The bank said no")

    engine.meanwhile = meanwhile
    _read(daemon, space_id, engine)
    assert _reading(daemon, space_id) is None and _due(daemon, hands) == [rounds.FORGOTTEN]
    assert daemon.store.query("SELECT body FROM project_readings")[0]["body"] == "{}"


@pytest.mark.parametrize("when", ["after", "meanwhile"])
def test_an_answer_that_could_not_be_used_goes_too(hands: Hands, disk: Daemon, when: str) -> None:
    space_id, engine = flat(disk), Model("no JSON")
    fact = disk.memory.kept(space_id)[0]
    if when == "meanwhile":
        engine.meanwhile = lambda: disk.memory.delete(space_id, fact["id"])
    with pytest.raises(ApiError):
        _read(disk, space_id, engine)
    assert disk.data_dir is not None
    kept = disk.data_dir / "spaces" / space_id / "reading"
    assert len(list(kept.glob("*"))) == (1 if when == "after" else 0)
    if when == "after":
        disk.memory.delete(space_id, fact["id"])
        assert list(kept.glob("*")) == []


@pytest.mark.parametrize("what", ["record", "source", "answer"])
def test_what_else_the_person_takes_away_takes_the_reading(hands: Hands, daemon: Daemon, what: str) -> None:
    space_id = flat(daemon)
    origin: RecordOrigin = {"kind": "file", "ref": "file_1"}
    record = daemon.records.put(space_id, "creator", creator(), "athena", origin)
    _read(daemon, space_id)
    assert _reading(daemon, space_id) is not None
    if what == "record":
        daemon.records.remove(record["id"])
    elif what == "source":
        assert daemon.records.forget_source(space_id, origin) == 1
    else:
        decisions.forget(daemon, space_id, "bld_1", ["heating"])
    assert _reading(daemon, space_id) is None and _due(daemon, hands) == [rounds.FORGOTTEN]


# --- what leaves with a bundle ----------------------------------------------------------------------


def test_a_bundle_holds_nothing_that_is_hidden(hands: Hands, daemon: Daemon) -> None:
    space_id = flat(daemon)
    _page(daemon)
    _read(daemon, space_id)
    store.set_own(daemon.store, space_id, {"category": "Garden"})

    def told() -> tuple[Any, Any]:
        with daemon.store.snapshot() as db:
            made = export.bundle(db)
        rows = made["data"]["journal"] + made["data"]["project_readings"] + made["data"]["turns"]
        assert not any({"given", "lost", "untold"} & set(r) for r in rows)
        return made["data"]["journal"], made["data"]["project_readings"][0]

    pages, reading = told()
    assert len(pages) == 1 and reading["body"]["stand"] == READ["stand"]
    daemon.memory.delete(space_id, daemon.memory.kept(space_id)[0]["id"])
    pages, reading = told()
    assert pages == [] and (reading["body"], reading["at"]) == ({}, "")
    assert reading["own"] == {"category": "Garden"}


# --- the store's news -------------------------------------------------------------------------------


def test_nothing_is_told_of_what_was_not_written(hands: Hands, daemon: Daemon, heard: list[Any]) -> None:
    facts = [_fact(daemon), _fact(daemon, text="Jana dances")]
    _page(daemon)
    heard.clear()
    with pytest.raises(ZeroDivisionError), daemon.store.tx():
        daemon.memory.delete("", facts[0]["id"])
        _ = 1 / 0
    daemon.memory.write_fact("", "Eva sings")
    assert _shown(daemon) and heard == []
    with daemon.store.tx():  # many at once are told once, when all of it is written
        for fact in facts:
            daemon.memory.delete("", fact["id"])
        assert heard == []
    assert heard == [("journal_changed", None)]
