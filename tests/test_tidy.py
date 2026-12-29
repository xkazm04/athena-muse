"""Once a day she goes over what was said (ADR 0180): what she keeps, ends and joins by herself, what code
never lets through, and that every line can be taken back."""

from __future__ import annotations

import asyncio
import contextlib
import sqlite3
import threading
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import export
from athena.app import Daemon
from athena.contracts import TIDY_CALLS_A_DAY, TidiedDay, Tidying
from athena.contracts.routes import ROUTES
from athena.engine import EngineError
from athena.engine.cli import current_limits
from athena.errors import ApiError
from athena.memory import Source
from athena.server import create_app
from athena.tidy import ground, part, run, write
from athena.tidy.quiet import BY_ITSELF, REST_S
from crash_kit import Crash, die, reopen
from memory_kit import holders, word
from old_data_kit import old_database
from partner_kit import T0, Script, pin, project, say
from shape_kit import conforms
from store_kit import selects
from tidy_kit import Reader, Rest, ends, facts, id_of, keeps, night, rest, told

__all__ = ["rest"]

SAID = "What do I cook on Sunday? Ben is vegan since March, by the way."
FACT = "Ben is vegan since March"


@pytest.fixture(autouse=True)
def _rested(rest: Rest) -> None:
    """The person was away for some minutes."""


def lines(daemon: Daemon, space: str) -> list[dict[str, Any]]:
    """What the page says of this place, the last day first."""
    days = daemon.store.query("SELECT DISTINCT day FROM tidy_lines ORDER BY day DESC")
    all_ = (line for (day,) in days for line in write.day_of(daemon, day)["lines"])
    return [{k: v for k, v in line.items() if k != "space_id"} for line in all_ if line["space_id"] == space]


def test_something_said_in_passing_is_known_months_later(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    hands = pin(monkeypatch)
    space = project(daemon, "Kitchen")
    source = told(daemon, space, SAID)
    night(daemon, Reader(keeps(("Ben is vegan", FACT))))
    hands.later(days=150)
    engine = Script()
    say(daemon, engine, "What can I serve Ben?", space)
    assert FACT in engine.system()
    (line,) = lines(daemon, space)
    assert (line["what"], line["line"]) == ("kept", FACT)
    assert line["said"]["id"] == source["id"] and SAID in line["said"]["line"]


def test_what_changed_is_ended_and_the_new_value_stands_from_the_day_it_was_said(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    hands = pin(monkeypatch)
    space = project(daemon, "Kitchen")
    daemon.memory.write_fact(space, "The dentist is on Tuesday at nine")
    hands.later(days=1)
    told(daemon, space, "The dentist moved, it is on Friday at eleven now")
    said = hands.iso()
    hands.later(days=3)
    night(daemon, Reader(ends("Tuesday", "dentist moved", "The dentist is on Friday at eleven")))
    assert facts(daemon, space) == ["The dentist is on Friday at eleven"]
    engine = Script()
    say(daemon, engine, "When is the dentist?", space)
    assert "Friday at eleven" in engine.system() and "Tuesday at nine" not in engine.system()
    (row,) = daemon.memory.page(space, "fact", 5)["rows"]
    assert row["created"] == said
    (line,) = lines(daemon, space)
    assert line["was"] == "The dentist is on Tuesday at nine" and line["what"] == "changed"


def test_what_holds_no_more_with_nothing_in_its_place_is_ended_and_comes_back(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    daemon.memory.write_fact(space, "The gym is every Monday")
    told(daemon, space, "I quit the gym, no more Monday for me")
    night(daemon, Reader(ends("gym", "I quit", None)))
    assert facts(daemon, space) == []
    (past,) = daemon.store.query("SELECT text FROM memory_was")
    assert past["text"] == "The gym is every Monday"
    (line,) = lines(daemon, space)
    assert line["what"] == "ended" and "was" not in line
    assert write.undo(daemon, space, line["id"]) == {"undone": 1, "stayed": 0}
    assert facts(daemon, space) == ["The gym is every Monday"]


def test_two_alike_are_shown_her_whatever_was_talked_about(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    daemon.memory.write_fact(space, "Lena is allergic to nuts")
    daemon.memory.write_fact(space, "Lena can't have nuts, she is allergic")
    for n in range(part.KNOWN + 5):
        daemon.memory.write_fact(space, f"{word()} {word()} {n}")
    told(daemon, space, "How are you?")
    reader = Reader()
    night(daemon, reader)
    shown = [f["fact"] for f in reader.asked[0]["known"]]
    assert len(shown) == part.KNOWN and sum("Lena" in f for f in shown) == 2


def test_a_change_she_cannot_say_in_their_words_is_kept_in_theirs(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    daemon.memory.write_fact(space, "We have two cats, Miso and Pip")
    told(daemon, space, "Pip died last night")
    night(daemon, Reader(ends("two cats", "Pip died", "Only Miso the cat remains with everybody at home")))
    assert facts(daemon, space) == ["Pip died last night", "We have two cats, Miso and Pip"]


def test_a_new_value_she_kept_while_they_talked_takes_the_old_ones_place(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    daemon.memory.write_fact(space, "The dentist is on Tuesday at nine")
    told(daemon, space, "They rang, the dentist is on Friday at eleven")
    daemon.memory.write_fact(space, "The dentist is on Friday at eleven")
    night(daemon, Reader(ends("Tuesday", "They rang", None)))  # "nothing new": the new one stands already
    assert facts(daemon, space) == ["The dentist is on Friday at eleven"]
    (line,) = lines(daemon, space)
    assert (line["what"], line["was"]) == ("changed", "The dentist is on Tuesday at nine")
    write.undo(daemon, space, line["id"])
    assert len(facts(daemon, space)) == 2


def test_two_that_say_the_same_become_one_and_the_persons_own_words_stay(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    daemon.memory.write_fact(space, "Ben is vegan and allergic to nuts")
    daemon.memory.write_fact(space, "Ben: allergic to nuts, vegan", source=Source(by="person"))
    told(daemon, space, "What about Ben and the nuts?")

    def finds(said: list[dict[str, Any]], known: list[dict[str, Any]]) -> dict[str, Any]:
        return {"join": [{"stays": id_of(known, "Ben is"), "goes": id_of(known, "Ben:")}]}

    night(daemon, Reader(finds))
    assert facts(daemon, space) == ["Ben: allergic to nuts, vegan"]
    (line,) = lines(daemon, space)
    assert line["what"] == "joined" and "said" not in line
    write.undo(daemon, space, line["id"])
    assert len(facts(daemon, space)) == 2
    night(daemon, Reader(finds))  # nothing new was said, and what they took back is not done again
    assert len(facts(daemon, space)) == 2


@pytest.mark.parametrize(
    "of, fact",
    [
        ("nowhere", FACT),
        ("Ben is", "Ben is vegan since March 2024"),
        ("Ben is", "Ben is vegan since May"),
        ("Ben is", "Ben Carter is vegan"),
        ("Ben is", "The person loves cooking large vegan dinners for friends"),
    ],
)
def test_nothing_is_kept_that_does_not_stand_in_the_words_of_its_exchange(
    daemon: Daemon, of: str, fact: str
) -> None:
    space = project(daemon, "Kitchen")
    told(daemon, space, SAID)
    night(
        daemon,
        Reader(lambda said, _known: {"keep": [{"from": id_of(said, of), "fact": fact, "always": False}]}),
    )
    assert facts(daemon, space) == []


def test_her_own_reply_and_what_was_read_from_outside_are_no_source(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    told(daemon, space, "How long do I cook it?", "Cook the lentils for 25 minutes.", read="example.org")
    reader = Reader(keeps(("How long", "Cook the lentils for 25 minutes")))
    night(daemon, reader)
    assert reader.words == [["How long do I cook it?"]]  # she never sees her reply as something said
    assert facts(daemon, space) == []


def test_an_answer_only_picked_is_no_source(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    asked = daemon.conversation.append(space, "person", "Paint it Blue 42", picked=True)
    daemon.memory.append_episode(
        space, "Person: Paint it Blue 42\nAthena: Ok", source=Source(turn_id=asked["id"])
    )
    reader = Reader()
    night(daemon, reader)
    assert reader.asked == []


def test_a_standing_wish_holds_always(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    told(daemon, space, "From now on give me amounts in grams only")
    night(daemon, Reader(keeps(("From now on", "Give amounts in grams only"), always=True)))
    (row,) = daemon.memory.page(space, "fact", 5)["rows"]
    assert row["always"] is True


def test_only_a_wish_holds_always(daemon: Daemon) -> None:
    """Her model took each of these for one, on an evening of a simulated person."""
    space = project(daemon, "Garden")
    said = ("Put the holds before the month", "Karin would rather get one message a week than ten")
    for text in (*said, "Never put the names on the list"):
        told(daemon, space, text)
        night(daemon, Reader(keeps((text, text), always=True)))
    kept = {r["line"]: r.get("always", False) for r in daemon.memory.page(space, "fact", 5)["rows"]}
    assert kept == {said[0]: False, said[1]: False, "Never put the names on the list": True}


def test_what_the_person_forgot_is_not_kept_again_and_no_word_of_it_stays(
    disk: Daemon, tmp_path: Path
) -> None:
    space = project(disk, "Kitchen")
    secret = word()
    fact = disk.memory.write_fact(space, f"The code is {secret}")
    told(disk, space, f"The code is {secret}, remember")
    disk.memory.delete(space, fact["id"])
    reader = Reader(keeps((secret, f"The code is {secret}")))
    disk.quiet._last = -REST_S * 100
    night(disk, reader)
    assert reader.asked == [] and facts(disk, space) == []
    told(disk, space, f"So the code is {secret} then")  # said again: by herself she still keeps it no more
    night(disk, reader)
    assert len(reader.asked) == 1 and facts(disk, space) == []
    rows = disk.store.query("SELECT * FROM tidy_never")
    assert rows and all(secret not in str(tuple(r)) for r in rows)


def test_a_corrected_fact_does_not_come_back_as_it_was(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    fact = daemon.memory.write_fact(space, "Ben is vegan since March")
    told(daemon, space, SAID)
    daemon.memory.edit(space, fact["id"], "Ben is vegan since April")
    night(daemon, Reader(keeps(("Ben is vegan", FACT))))
    assert facts(daemon, space) == ["Ben is vegan since April"]


def test_something_taken_back_is_not_done_again(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    source = told(daemon, space, SAID)
    reader = Reader(keeps(("Ben is vegan", FACT)))
    night(daemon, reader)
    (line,) = lines(daemon, space)
    write.undo(daemon, space, line["id"])
    assert facts(daemon, space) == []
    assert lines(daemon, space)[0]["undone"] is True
    with daemon.store.tx() as db:  # even were the exchange read once more
        db.execute("UPDATE memory SET tidied = NULL WHERE id = ?", (source["id"],))
    night(daemon, reader)
    assert len(reader.asked) == 2 and facts(daemon, space) == []


def test_a_day_is_taken_back_whole_except_what_the_person_changed_since(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon, "Kitchen")
    daemon.memory.write_fact(space, "The dentist is on Tuesday at nine")
    told(daemon, space, SAID)
    told(daemon, space, "The dentist is on Friday at eleven now")
    told(daemon, space, "Mira brings the cake")

    def finds(said: list[dict[str, Any]], known: list[dict[str, Any]]) -> dict[str, Any]:
        new = "The dentist is on Friday at eleven"
        return {
            "keep": keeps(("Ben", FACT), ("Mira", "Mira brings the cake"))(said, known)["keep"],
            "end": ends("Tuesday", "Friday", new)(said, known)["end"],
        }

    night(daemon, Reader(finds))
    cake = next(r for r in daemon.memory.page(space, "fact", 9)["rows"] if "cake" in r["line"])
    daemon.memory.edit(space, cake["id"], "Mira brings two cakes")
    day = client.get(f"/tidied/{client.get('/tidied').json()['last']}").json()
    changed = next(line for line in day["lines"] if "cake" in line["line"])
    one = client.post(f"/spaces/{space}/tidied/{changed['id']}/undo", json={})
    assert one.status_code == 409 and facts(daemon, space).count("Mira brings two cakes") == 1
    done = client.post(f"/spaces/{space}/tidied/days/{day['day']}/undo", json={}).json()
    assert done == {"undone": 2, "stayed": 1}
    assert sorted(facts(daemon, space)) == ["Mira brings two cakes", "The dentist is on Tuesday at nine"]


def test_any_day_is_told_in_every_place_however_long_ago_and_however_many_there_are(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    hands = pin(monkeypatch, T0)
    places = ["", project(daemon, "Kitchen"), project(daemon, "Garden")]
    said_ = [(f"Shelf {n} is full", place) for n, place in enumerate(places)]
    for words, place in said_:
        told(daemon, place, words)
    daemon.quiet._last -= REST_S
    night(daemon, Reader(keeps(*((words, words) for words, _ in said_))))
    first = client.get("/tidied").json()["last"]
    for n in range(20):  # more days than the page once held
        hands.later(days=1)
        told(daemon, places[1], f"Day {n} was dry")
        daemon.quiet._last -= REST_S
        night(daemon, Reader(keeps((f"Day {n}", f"Day {n} was dry"))))
    day = client.get(f"/tidied/{first}").json()
    conforms(day, TidiedDay)
    assert [line["space_id"] for line in day["lines"]] == sorted(places)
    assert {line["line"] for line in day["lines"]} == {words for words, _ in said_}
    now = client.get("/tidied").json()
    conforms(now, Tidying)
    assert now["last"] > first and "older" not in now
    # what is left of the last day is told: a day of which nothing is, is not the last one
    for line in client.get(f"/tidied/{now['last']}").json()["lines"]:
        found = "SELECT id FROM memory WHERE kind = 'fact' AND text = ?"
        (kept,) = daemon.store.query(found, (line["line"],))
        daemon.memory.forget(kept["id"])
    assert first < client.get("/tidied").json()["last"] < now["last"]
    assert client.get("/tidied/2020-01-01").json() == {"day": "2020-01-01", "lines": []}
    assert client.get("/tidied/yesterday").status_code == 400

    def reads(path: str) -> int:
        with selects(daemon.store.db) as seen:
            assert client.get(path).status_code == 200
        return len(seen)

    daemon.settings.set(part.FROM, "2099-01-01T00:00:00Z")  # all of it is from before she began
    told(daemon, places[2], "The gate is green")
    before = [reads("/tidied"), reads(f"/tidied/{first}")]
    assert client.get("/tidied").json()["older"] == {"read": 1, "of": 2}  # where nothing waits is not counted
    for n in range(40):
        told(daemon, project(daemon, f"Shed {n}"), "It is locked")
    assert [reads("/tidied"), reads(f"/tidied/{first}")] == before
    assert client.get("/tidied").json()["older"] == {"read": 1, "of": 42}


# --- walls ------------------------------------------------------------------------------------------------


def test_places_are_never_read_together_and_a_fact_stays_where_it_was_said(daemon: Daemon) -> None:
    one, two = project(daemon, "One"), project(daemon, "Two")
    said = {one: "Alder wood is ordered", two: "Birch wood is ordered"}
    for space, words in said.items():
        told(daemon, space, words)
    told(daemon, "", "Cedar is my own secret wood")
    told(daemon, "", "Downy oak wood for One", about=one)
    reader = Reader(
        keeps(*[(w, w) for w in (*said.values(), "Cedar is my own secret wood", "Downy oak wood for One")])
    )
    night(daemon, reader)
    assert sorted(reader.words) == [
        ["Alder wood is ordered"],
        ["Birch wood is ordered"],
        ["Cedar is my own secret wood"],
        ["Downy oak wood for One"],
    ]
    assert facts(daemon, one) == [said[one]] and facts(daemon, two) == [said[two]]
    engine = Script()
    say(daemon, engine, "Which wood do we have?", one)
    assert "Alder" in engine.system() and "Downy oak" in engine.system()
    assert "Birch" not in engine.system() and "Cedar" not in engine.system()
    engine = Script()
    say(daemon, engine, "Which wood do we have?", two)
    assert not any(w in engine.system() for w in ("Alder", "Cedar", "Downy"))


def test_nothing_goes_to_a_paired_device_that_did_not_before(daemon: Daemon) -> None:
    one = project(daemon, "One")
    told(daemon, "", "Cedar is my own secret wood")
    told(daemon, "", "Downy oak wood for One", about=one)
    before = daemon.memory.replicable_page(None, None, 50)
    night(
        daemon, Reader(keeps(("Cedar", "Cedar is my own secret wood"), ("Downy", "Downy oak wood for One")))
    )
    assert len(daemon.store.query("SELECT 1 FROM memory WHERE kind = 'fact'")) == 2
    assert daemon.memory.replicable_page(None, None, 50) == before
    marks = daemon.store.query("SELECT COUNT(*) FROM memory_marks")[0][0]
    for r in daemon.store.query("SELECT id FROM memory WHERE kind = 'fact'"):
        assert daemon.memory.replicable(r["id"]) is None
        daemon.memory.delete("", r["id"])
    assert daemon.store.query("SELECT COUNT(*) FROM memory_marks")[0][0] == marks


def test_a_fact_follows_what_the_person_says_its_exchange_was_about(daemon: Daemon) -> None:
    one, two = project(daemon, "One"), project(daemon, "Two")
    source = told(daemon, "", "Downy oak wood is ordered", about=one)
    night(daemon, Reader(keeps(("Downy", "Downy oak wood is ordered"))))
    turn_id = daemon.store.query("SELECT turn_id FROM memory WHERE id = ?", (source["id"],))[0][0]
    fact = "SELECT about, personal FROM memory WHERE kind = 'fact'"
    daemon.memory.set_about(turn_id, two)
    assert tuple(daemon.store.query(fact)[0]) == (two, None)
    daemon.memory.set_about(turn_id, None)
    assert tuple(daemon.store.query(fact)[0]) == (None, 1)
    daemon.memory.set_about(turn_id, one)  # what was between the two of them is not let out by that
    assert tuple(daemon.store.query(fact)[0]) == (None, 1)


# --- when -------------------------------------------------------------------------------------------------


def test_she_begins_only_at_rest_and_once_a_day(daemon: Daemon, rest: Rest, client: TestClient) -> None:
    space = project(daemon, "Kitchen")
    told(daemon, space, SAID)
    assert run.may_begin(daemon)
    client.post(f"/spaces/{space}", json={"name": "Kitchen 2"})  # the person does something
    assert not run.may_begin(daemon)
    rest.at += REST_S - 1
    assert not run.may_begin(daemon)
    rest.at += 1
    assert run.may_begin(daemon)
    with daemon.busy.turn(space):
        assert not run.may_begin(daemon)
    with daemon.spend.held(Script(), space, [], [], surface="turn", tag="t"):  # type: ignore[arg-type]
        assert not run.may_begin(daemon)
    run.go(daemon, lambda _s: Reader())  # type: ignore[arg-type, return-value]
    assert not run.may_begin(daemon)


def test_what_an_open_window_sends_by_itself_is_nobody(
    daemon: Daemon, rest: Rest, client: TestClient
) -> None:
    """Measured with the window left open: a friend was asked for every minute, and she never came to rest."""
    space = project(daemon, "Kitchen")
    told(daemon, space, SAID)
    for name in BY_ITSELF:
        answer = client.post(ROUTES[name].format(id=space, n=1), json={})
        assert answer.status_code != 405, name
    assert run.may_begin(daemon)
    assert client.post(ROUTES["present"], json={}).status_code == 200  # a key, a press or a scroll
    assert not run.may_begin(daemon)


def test_reading_a_page_is_not_the_person_acting_and_the_switch_stops_it(
    daemon: Daemon, client: TestClient
) -> None:
    told(daemon, project(daemon, "Kitchen"), SAID)
    client.get("/spaces")
    assert run.may_begin(daemon)
    assert client.post("/usage/settings", json={"key": "memory_tidy", "value": False}).status_code == 200
    daemon.quiet._last -= REST_S
    assert not run.may_begin(daemon)
    assert client.get("/tidied").json()["on"] is False


def test_a_day_with_nothing_said_yet_is_not_used_up(daemon: Daemon) -> None:
    run.go(daemon, lambda _s: Reader())  # type: ignore[arg-type, return-value]
    told(daemon, project(daemon, "Kitchen"), SAID)
    assert run.may_begin(daemon)


def test_the_person_coming_back_ends_it_at_once_and_it_goes_on_where_it_was(
    daemon: Daemon, rest: Rest
) -> None:
    one, two = project(daemon, "One"), project(daemon, "Two")
    told(daemon, one, SAID)
    told(daemon, two, SAID)

    class Interrupted(Reader):
        def complete(self, messages: Any, tools: Any) -> Any:
            if len(self.asked) == 1:
                daemon.quiet.stir()
                raise EngineError("stopped")
            return super().complete(messages, tools)

    reader = Interrupted(keeps(("Ben", FACT)))
    with pytest.raises(EngineError):
        run.go(daemon, lambda _s: reader)  # type: ignore[arg-type, return-value]
    assert sorted([facts(daemon, one), facts(daemon, two)]) == [[], [FACT]]
    assert not run.may_begin(daemon)
    rest.quiet()
    assert run.may_begin(daemon)
    run.go(daemon, lambda _s: Reader(keeps(("Ben", FACT))))  # type: ignore[arg-type, return-value]
    assert facts(daemon, one) == [FACT] and facts(daemon, two) == [FACT]


def test_a_day_has_a_few_calls_and_the_rest_waits_newest_first(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch, client: TestClient
) -> None:
    hands = pin(monkeypatch, T0 - timedelta(days=300))
    space = project(daemon, "Kitchen")
    many = part.EXCHANGES * (TIDY_CALLS_A_DAY + 1)
    for n in range(many):
        told(daemon, space, f"Shelf {n} is full")
        hands.later(hours=1)
    hands.at = T0
    reader = Reader()
    went = night(daemon, reader)
    assert went.calls == TIDY_CALLS_A_DAY == len(reader.asked)
    assert reader.words[0][-1] == f"Shelf {many - 1} is full"  # the newest part first, in order within it
    assert reader.words[0][0] == f"Shelf {many - part.EXCHANGES} is full"
    older = client.get("/tidied").json()["older"]
    assert older == {"read": many - part.EXCHANGES, "of": many}
    hands.later(days=1)
    told(daemon, space, "Shelf new is full")
    again = Reader()
    night(daemon, again)
    assert again.words[0] == ["Shelf new is full"] and again.words[1][0] == "Shelf 0 is full"
    assert "older" not in client.get("/tidied").json()


def test_a_place_whose_engine_may_not_be_asked_waits_and_holds_up_no_other(daemon: Daemon) -> None:
    one, two = project(daemon, "One"), project(daemon, "Two")
    told(daemon, one, SAID)
    told(daemon, two, SAID)

    def engine_for(space: str) -> Any:
        if space == one:
            raise EngineError("only models on this computer")
        return Reader(keeps(("Ben", FACT)))

    went = run.go(daemon, engine_for)
    assert went.waits and facts(daemon, two) == [FACT] and facts(daemon, one) == []
    assert run.may_begin(daemon)


def test_a_simulated_engine_is_never_asked(daemon: Daemon) -> None:
    told(daemon, project(daemon, "Kitchen"), SAID)
    engine = Script()
    assert run.go(daemon, lambda _s: engine).waits and engine.sent == []  # type: ignore[arg-type, return-value]


def test_a_closed_project_is_left_alone(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    told(daemon, space, SAID)
    with daemon.store.tx() as db:
        db.execute("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space,))
    reader = Reader()
    night(daemon, reader)
    assert reader.asked == []


def test_the_watch_tidies_by_itself_and_ends_when_she_is_closed(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    told(daemon, space, SAID)
    busy = threading.Event()

    class Slow(Reader):
        def complete(self, messages: Any, tools: Any) -> Any:
            busy.set()
            stop = current_limits().cancel
            assert stop is not None and stop.wait(10)  # as an engine's own process is ended
            raise EngineError("stopped")

    async def closed_meanwhile() -> None:
        watching = asyncio.create_task(run.watch(daemon, lambda _s: Slow(), 0.01))  # type: ignore[arg-type, return-value]
        await asyncio.to_thread(busy.wait, 10)
        watching.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await watching

    asyncio.run(closed_meanwhile())
    assert busy.is_set() and facts(daemon, space) == []
    assert part.take(daemon, part.begun(daemon, "")) is not None  # read again another time


# --- faults, erasing, export ------------------------------------------------------------------------------


def test_a_crash_while_writing_loses_nothing_and_doubles_nothing(
    disk: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(disk, "Kitchen")
    told(disk, space, SAID)
    told(disk, space, "Mira brings the cake")
    disk.quiet._last = -REST_S * 100
    found = keeps(("Ben", FACT), ("Mira", "Mira brings the cake"))
    line = write.Writing._line

    def dies(self: Any, *a: Any, **kw: Any) -> None:
        line(self, *a, **kw)
        if len(self.lines) == 1:
            die(disk, "after the first line")

    monkeypatch.setattr(write.Writing, "_line", dies)
    with pytest.raises(Crash):
        night(disk, Reader(found))
    monkeypatch.setattr(write.Writing, "_line", line)
    assert disk.data_dir is not None
    again = reopen(disk, disk.data_dir)
    try:
        assert facts(again, space) == [] and lines(again, space) == []
        again.quiet._last = -REST_S * 100
        night(again, Reader(found))
        assert sorted(facts(again, space)) == [FACT, "Mira brings the cake"]
        night(again, Reader(found))
        assert len(facts(again, space)) == 2 and len(lines(again, space)) == 2
    finally:
        again.store.close()


def test_erasing_a_project_takes_what_was_tidied_about_it_anywhere(disk: Daemon) -> None:
    space, secret = project(disk, "Kitchen"), word()
    disk.memory.write_fact(space, f"The {secret} is every Monday")
    told(disk, space, f"No more {secret} on Monday")
    told(disk, "", f"The {(green := word())} door is open", about=space)
    disk.quiet._last = -REST_S * 100

    def finds(said: list[dict[str, Any]], known: list[dict[str, Any]]) -> dict[str, Any]:
        kept = keeps(("door", f"The {green} door is open"))(said, known)
        return kept if kept["keep"] else ends("Monday", "No more", None)(said, known)

    night(disk, Reader(finds))
    assert len(disk.store.query("SELECT 1 FROM tidy_lines")) == 2
    assert secret in str([tuple(r) for r in disk.store.query("SELECT * FROM memory_was")])
    disk.spaces.erase(space)
    for table in ("tidy_lines", "tidy_never", "memory", "memory_was"):
        assert disk.store.query(f"SELECT * FROM {table}") == [], table
    disk.store.query("PRAGMA wal_checkpoint(TRUNCATE)")
    assert disk.data_dir is not None and holders(disk.data_dir, secret) == []


def test_the_export_says_what_it_leaves_out(daemon: Daemon) -> None:
    assert {"tidy_lines", "tidy_never"} <= set(export.KEPT_OUT)


def test_an_answer_that_is_none_settles_the_part_and_keeps_nothing(daemon: Daemon) -> None:
    space = project(daemon, "Kitchen")
    told(daemon, space, SAID)

    class Mute(Reader):
        def complete(self, messages: Any, tools: Any) -> Any:
            return Script("I kept it all!").complete(messages, tools)

    night(daemon, Mute())
    assert facts(daemon, space) == [] and part.take(daemon, part.begun(daemon, "")) is None


def test_a_line_of_another_space_is_not_taken_back_here(daemon: Daemon) -> None:
    one, two = project(daemon, "One"), project(daemon, "Two")
    told(daemon, one, SAID)
    night(daemon, Reader(keeps(("Ben", FACT))))
    with pytest.raises(ApiError):
        write.undo(daemon, two, lines(daemon, one)[0]["id"])


# --- the check of words -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "fact, source, stands",
    [
        ("Der Termin ist am 3.5.", "Übrigens, der Termin ist jetzt am 3.5. um zehn", True),
        ("موعد الطبيب يوم 14", "موعد الطبيب يوم ١٤ إن شاء الله", True),
        ("موعد الطبيب يوم 15", "موعد الطبيب يوم ١٤ إن شاء الله", False),
        ("The rent is 1,250 a month", "the rent is 1250 a month now", True),
        ("Die Lieferung kommt am 19. März", "Die Lieferung kommt doch erst am 19. März, sagt er", True),
        ("موعد الطبيب يوم الخميس", "موعد الطبيب يوم الأربعاء", False),
        ("Write to mira@example.org", "write to mira@example.com please", False),
        ("Tables for the wedding: twelve", "we need twelve tables for the wedding", True),
    ],
)
def test_words_stand_or_do_not(fact: str, source: str, stands: bool) -> None:
    assert (ground.why_not(fact, source) is None) is stands


def test_what_takes_the_place_of_a_fact_may_have_its_words_and_names_and_no_old_day() -> None:
    old, said = "Tom drives the kids on Mondays", "He takes them on Wednesday from now on"
    assert ground.why_not("Tom drives the kids on Wednesday", said) is not None
    assert ground.why_not("Tom drives the kids on Wednesday", said, old) is None
    assert ground.why_not("Tom drives the kids on Mondays and Wednesday", said, old) == "a day"
    assert ground.why_not("Tom drives twelve kids on Wednesday", said, old) == "a day"


@pytest.mark.parametrize(
    "fact, source",
    [
        ("Tom takes the kids on Wednesday", "someone else takes the kids on Wednesday"),
        ("On Wednesday Tom takes the kids", "on Wednesday I take the kids, or someone takes them"),
        ("Jen is vegan since March", "she is vegan since March"),
    ],
)
def test_a_name_that_is_a_common_word_elsewhere_was_not_said_either(fact: str, source: str) -> None:
    """ "Tom" and "Jen" are common words in Czech: that is no reason to let them through."""
    assert ground.why_not(fact, source) == "a name"


# --- a data folder from before ----------------------------------------------------------------------------


def test_an_old_folder_opens_and_she_begins_with_the_newest(tmp_path: Path, rest: Rest) -> None:
    """Its memory has no word of this yet. Everything in it waits to be gone over, and the last month's talk
    comes before what is years old."""
    data = old_database(tmp_path / "data")
    garden = "spc_3e454800065c"
    with contextlib.closing(sqlite3.connect(data / "athena.db")) as db, db:
        assert "tidied" not in [r[1] for r in db.execute("PRAGMA table_info(memory)")]
        db.executemany(
            "INSERT INTO memory(id, kind, text, space_id, created, by) VALUES (?,'episode',?,?,?,'athena')",
            [
                (f"mem_{n:012x}", f"Person: On day {n} I sowed bed {n}.\nAthena: Good.", garden, day)
                for n in range(1, 31)
                for day in [f"2026-11-{n:02d}T08:00:00Z"]
            ],
        )
        before = db.execute("SELECT id, text, created FROM memory ORDER BY rowid").fetchall()
    daemon = Daemon.open(data)
    try:
        kept = daemon.store.query("SELECT id, text, created FROM memory ORDER BY rowid")
        assert [tuple(r) for r in kept] == before
        rest.quiet()
        reader = Reader(keeps(("On day 30 ", "I sowed bed 30 on day 30"), ("On day 2 ", "I sowed bed 2")))
        assert run.go(daemon, lambda _space: reader).calls == 4  # the garden twice, the choir, no project

        parts = [words for words in reader.words if any("bed" in w for w in words)]
        assert parts[0][-1] == "The beans go in the east bed." and "On day 8 I sowed bed 8." in parts[0]
        assert parts[1] == [f"On day {n} I sowed bed {n}." for n in range(1, 8)]
        rows = daemon.store.query("SELECT text, created FROM memory WHERE text LIKE 'I sowed%'")
        assert {r["text"]: r["created"] for r in rows} == {
            "I sowed bed 30 on day 30": "2026-11-30T08:00:00Z",
            "I sowed bed 2": "2026-11-02T08:00:00Z",
        }
        assert run.go(daemon, lambda _space: reader).calls == 0
        with TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"}) as window:
            day = window.get(f"/tidied/{window.get('/tidied').json()['last']}").json()
            line = next(x for x in day["lines"] if x["line"] == "I sowed bed 2")
            assert "On day 2 " in line["said"]["line"]
            assert window.post(f"/spaces/{garden}/tidied/{line['id']}/undo").status_code == 200
        assert facts(daemon, garden) == ["The tap is behind the shed", "I sowed bed 30 on day 30"]
    finally:
        daemon.store.close()


def test_two_numbers_are_never_the_same_fact() -> None:
    assert not ground.same("The rent is 1250", "The rent is 1350")
    assert not ground.joinable("Ben is allergic to nuts", "Mira is allergic to nuts")
