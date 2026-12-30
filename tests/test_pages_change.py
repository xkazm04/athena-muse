"""What is typed under a page and what is entered on it: whether she asks first, what becomes of a sentence,
what is carried on, and that every step can be taken back."""

from __future__ import annotations

import json
import re
import threading
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import OwnFigureValue, PageSaid
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.errors import ApiError
from athena.own import kinds
from athena.own import words as own_words
from athena.pages import box, carry, change, run, runs, show, store, versions, wish, write
from athena.pages import theme as themes
from athena.usage.params import Params
from fill_kit import TALK, made
from own_kit import DAY, held, on, put
from pages_kit import FIRST, LABEL, PROMISE, Fake, no, opens, project, surfaces, tried, yes


class Says(Fake):
    """Answers one after the other, as text or as the object it stands for. `before` runs while she thinks."""

    def __init__(self) -> None:
        super().__init__()
        self.answers: list[Any] = []
        self.before: Callable[[], None] = lambda: None

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append((self.model, "\n".join(str(m["content"]) for m in messages), None))  # type: ignore[arg-type]
        self.before()
        assert self.answers, self.sent[-1][1][-600:]
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        yield TextDelta(answer if isinstance(answer, str) else json.dumps(answer))
        yield Usage(1000, 100, 0.02)


@pytest.fixture
def says(monkeypatch: pytest.MonkeyPatch) -> Says:
    on(monkeypatch, DAY)
    out = Says()
    monkeypatch.setattr(run, "engine_for", lambda _d, _s: out)
    monkeypatch.setattr("athena.fill.state.talk", lambda _store, _space: TALK)
    return out


def workshop(daemon: Daemon) -> str:
    """Anna has paid; Ben must not eat nuts; the price of a place is told, the rent is not."""
    space = made(daemon)
    put(daemon, space, "person:anna", {"name": "Anna", "paid": True})
    put(daemon, space, "person:ben", {"name": "Ben", "nuts": "nuts"})
    put(daemon, space, "value:places", {"value": 30})
    put(daemon, space, "value:price", {"value": 40})
    put(daemon, space, "step:chairs", {"what": "Borrow chairs", "on": "2027-02-18"}, origin="model")
    return space


def say(daemon: Daemon, space: str, says: Says, answer: Any, words: str = "Ben has paid") -> PageSaid:
    says.answers = answer if isinstance(answer, list) else [answer]
    return change.say(daemon, space, words, [])


PAID = {"what": "told", "say": "Ben has paid.", "records": [{"kind": "person", "key": "ben", "paid": True}]}


def test_each_page_remembers_whether_she_asks_first(client: TestClient, daemon: Daemon) -> None:
    one, other = made(daemon), made(daemon)
    assert "change_mode" not in client.get(f"/spaces/{one}/page").json()
    asked = client.post(f"/spaces/{one}/page/mode", json={"change_mode": "ask"}).json()
    assert asked["change_mode"] == "ask"
    assert client.get(f"/spaces/{one}/page").json()["change_mode"] == "ask"
    assert "change_mode" not in client.get(f"/spaces/{other}/page").json()
    assert "change_mode" not in client.post(f"/spaces/{one}/page/mode", json={"change_mode": "do"}).json()
    assert client.post(f"/spaces/{one}/page/mode", json={"change_mode": "never"}).status_code == 400
    assert client.post(f"/spaces/{project(daemon)}/page/mode", json={"change_mode": "ask"}).status_code == 404


# --- told ------------------------------------------------------------------------------------------------


def test_a_sentence_goes_everywhere_it_belongs_in_one_call_and_one_undo_takes_it_back(
    daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    before = held(daemon, space)
    told = {
        "what": "told",
        "say": "Clara takes part; with the rent {left} is left at {value:price} a place.",
        "values": {"rent": 500},
        "records": [
            {"kind": "person", "key": "clara", "name": "Clara"},
            {"kind": "step", "key": "chairs", "who": "clara"},
            {"kind": "step", "key": "badge", "what": "Write her badge", "who": "clara", "assumed": True},
        ],
    }
    out = say(daemon, space, says, told, "Clara comes too and fetches the chairs, the rent is 500")
    assert (out["what"], len(says.sent), surfaces(daemon)) == ("told", 1, ["page_say"])
    now = {f"{r['kind']}:{r['key']}": r for r in kinds.records(daemon, space)}
    assert now["value:rent"]["fields"]["value"] == 500
    assert now["step:chairs"]["fields"]["who"] == "clara"
    assert "guessed" not in now["person:clara"] and now["person:clara"]["source"]["origin"] == "person"
    assert set(now["step:badge"]["guessed"]) >= {"what", "who"}
    assert set(out["touched"]) == {"value:rent", "person:clara", "step:chairs", "step:badge"}
    assert next(f for f in out["figures"] if f["key"] == "left")["value"] == 700
    [line] = [c for c in versions.changes(daemon, space) if c["n"] == out["change"]]
    assert (line["by"], line["words"]) == (
        "athena",
        "Clara comes too and fetches the chairs, the rent is 500",
    )
    store.undo(daemon, space, out["change"])
    assert held(daemon, space) == before


def test_a_drafted_day_falls_with_the_one_who_named_it_and_no_other_day_does(
    daemon: Daemon, says: Says
) -> None:
    def after(day_of: str = "model", more: Any = None, fields: Any = None) -> Any:
        space = made(daemon)
        put(daemon, space, "person:firm", {"name": "The firm, on the 11th of January"})
        put(daemon, space, "step:clear", {"what": "Clear the flat", "who": "firm"})
        put(daemon, space, "step:clear", {"on": "2027-01-11"}, origin=day_of)
        put(daemon, space, "step:keys", {"what": "Keys", "on": "2027-01-15"}, origin="model")
        if more:
            put(daemon, space, "step:other", more)
        rows = [{"kind": "step", "key": "clear", **fields}] if fields else []
        cancels = {"what": "told", "say": "It is off.", "records": rows, "remove": ["person:firm"]}
        say(daemon, space, says, cancels, "The firm cancelled")
        now = held(daemon, space)
        assert now["step:keys"]["on"] == "2027-01-15"
        return now["step:clear"].get("on")

    assert after() is None
    assert after(fields={"cost": 100}) is None  # she changed it, and forgot the day
    assert after(fields={"on": "2027-01-18"}) == "2027-01-18"
    assert after(day_of="person") == "2027-01-11"
    assert after(more={"what": "Jana comes on 11 January"}) == "2027-01-11"


def test_what_keeps_somebody_safe_and_what_came_from_outside_is_offered_and_not_changed(
    daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    put(daemon, space, "step:bill", {"what": "SECRET WORDS", "cost": 90}, origin="file:fil_1", by="file")
    before = held(daemon, space)
    answer = {
        "what": "told",
        "say": "That is for you to say.",
        "records": [
            {"kind": "person", "key": "ben", "nuts": "nothing"},
            {"kind": "step", "key": "bill", "state": "done"},
            {"kind": "person", "key": "anna", "nuts": "eggs", "assumed": True},
        ],
    }
    out = say(daemon, space, says, answer, "Ben may eat nuts again and the bill is paid")
    assert held(daemon, space) == before and "change" not in out
    assert [o["rows"][0].get("fields") for o in out["offers"]] == [
        {"nuts": "nothing"},
        {"state": "done"},
        {"nuts": "eggs"},
    ]
    assert out["offers"][0]["label"] == "Ben, must not eat: nothing"
    assert "SECRET" not in says.sent[0][1] and '"filled from outside"' in says.sent[0][1]


def test_an_answer_that_does_not_fit_goes_back_once_and_then_nothing_is_changed(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    before, wrong = held(daemon, space), {**PAID, "records": [{"kind": "person", "key": "ben", "payed": 1}]}
    assert say(daemon, space, says, [wrong, PAID])["touched"] == ["person:ben"]
    assert 'has no field "payed"' in says.sent[1][1]
    store.undo(daemon, space, versions.changes(daemon, space)[0]["n"])
    says.answers = [{**PAID, "say": "{gone} left"}, "I would rather not."]
    refused = client.post(f"/spaces/{space}/page/say", json={"words": "Ben has paid"})
    assert refused.status_code == 503 and "Nothing was changed" in refused.json()["reason"]
    says.answers = [EngineError("The plan's limit is reached until 14:00")]
    refused = client.post(f"/spaces/{space}/page/say", json={"words": "Ben has paid"})
    assert (refused.status_code, "until 14:00" in refused.json()["reason"]) == (503, True)
    assert held(daemon, space) == before


def test_what_was_entered_while_she_was_thinking_stands(daemon: Daemon, says: Says) -> None:
    space = workshop(daemon)
    says.before = lambda: put(daemon, space, "person:ben", {"paid": False, "note": "asked him"}) and None
    answer = {**PAID, "values": {"rent": 500}}
    out = say(daemon, space, says, answer, "Ben has paid, the rent is 500")
    assert held(daemon, space)["person:ben"] == {
        "name": "Ben",
        "nuts": "nuts",
        "paid": False,
        "note": "asked him",
    }
    assert out["touched"] == ["value:rent"]


def test_one_sentence_at_a_time_and_the_second_keeps_its_words(daemon: Daemon, says: Says) -> None:
    space, refused = workshop(daemon), list[str]()

    def second() -> None:
        with pytest.raises(ApiError) as e:
            change.say(daemon, space, "Another", [])
        refused.append(e.value.error)

    says.before = second
    say(daemon, space, says, PAID)
    assert refused == ["space_busy"]
    says.before = lambda: None
    assert say(daemon, space, says, {"what": "asked", "say": "Ben."})["say"] == "Ben."


# --- asked, and what does not belong here ----------------------------------------------------------------


def test_a_question_is_answered_with_what_she_advises_ready_to_press(daemon: Daemon, says: Says) -> None:
    space = workshop(daemon)
    before = held(daemon, space)
    advice = {
        "label": "Ask for the rent",
        "records": [{"kind": "step", "key": "rent", "what": "Ask for the rent"}],
    }
    broken = {"label": "No", "records": [{"kind": "step", "key": "x", "nothing": 1}]}
    out = say(
        daemon, space, says, {"what": "asked", "say": "The rent.", "offer": [broken, advice]}, "What first?"
    )
    assert (out["what"], [o["label"] for o in out["offers"]]) == ("asked", ["Ask for the rent"])
    assert held(daemon, space) == before and "change" not in out
    say(daemon, space, says, {"what": "asked", "say": "Yes."}, "Sure?")
    assert "They: What first?\nYou: The rent." in says.sent[-1][1]


@pytest.mark.parametrize("what", ["elsewhere", "not_done"])
def test_what_does_not_belong_here_changes_nothing(daemon: Daemon, says: Says, what: str) -> None:
    space = workshop(daemon)
    before = held(daemon, space)
    out = say(
        daemon, space, says, [{**PAID, "what": what}, {"what": what, "say": "Not here."}], "Ring at seven"
    )
    assert "changes nothing" in says.sent[1][1]
    assert (out["what"], out["say"], held(daemon, space)) == (what, "Not here.", before)


# --- asked first -----------------------------------------------------------------------------------------


def asks(daemon: Daemon) -> str:
    space = workshop(daemon)
    daemon.store.run("INSERT INTO page_boxes(space_id, mode, body) VALUES (?, 'ask', ?)", (space, EMPTY))
    return space


EMPTY = '{"left": [], "talk": []}'
THREE = {
    "what": "told",
    "say": "The hall would cost {value:rent}.",
    "values": {"rent": 500},
    "records": [
        {"kind": "person", "key": "clara", "name": "Clara"},
        {"kind": "step", "key": "chairs", "who": "clara"},
    ],
}


def test_asked_first_nothing_changes_until_a_part_is_taken(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = asks(daemon)
    before, url = held(daemon, space), f"/spaces/{space}/page/proposal"
    out = say(daemon, space, says, THREE, "Clara fetches the chairs")
    assert held(daemon, space) == before and "change" not in out
    waits = out["proposal"]
    assert "500" in waits["say"] and "{" not in waits["say"]  # as it is once all is taken
    assert client.get(f"/spaces/{space}/page").json()["proposal"] == waits
    by = {p["name"]: p for p in waits["parts"]}
    assert {n: p["does"] for n, p in by.items()} == {
        "Clara": "new",
        "Borrow chairs": "change",
        "rent of the hall": "change",
    }
    assert by["Borrow chairs"]["fields"] == [{"label": "who", "type": "link", "after": "Clara"}]
    assert by["Borrow chairs"]["needs"] == [by["Clara"]["id"]]

    left = client.post(
        url, json={"id": waits["id"], "take": [], "leave": [by["rent of the hall"]["id"]]}
    ).json()
    assert held(daemon, space) == before and len(left["proposal"]["parts"]) == 2
    taken = client.post(
        url, json={"id": waits["id"], "take": [by["Borrow chairs"]["id"]], "leave": []}
    ).json()
    assert held(daemon, space)["step:chairs"]["who"] == "clara"
    assert "proposal" not in taken and "proposal" not in client.get(f"/spaces/{space}/page").json()
    assert client.post(url, json={"id": waits["id"], "take": [], "leave": []}).status_code == 409
    store.undo(daemon, space, taken["change"])
    assert held(daemon, space) == before


def test_what_was_left_is_not_laid_out_again_for_the_same_words(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = asks(daemon)
    waits = say(daemon, space, says, THREE, "Clara fetches the chairs")["proposal"]
    client.post(f"/spaces/{space}/page/proposal", json={"id": waits["id"], "take": [], "leave": []})
    assert "proposal" not in store.view(daemon, space)
    assert "proposal" not in say(daemon, space, says, THREE, "clara fetches the chairs.")
    assert "did not want it" in says.sent[-1][1]
    assert len(say(daemon, space, says, THREE, "Clara, the chairs and the rent")["proposal"]["parts"]) == 3


def test_a_part_whose_record_the_person_changed_since_goes_by_itself(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = asks(daemon)
    waits = say(daemon, space, says, THREE, "The rent is 500")["proposal"]
    put(daemon, space, "value:rent", {"value": 650})
    every = [p["id"] for p in waits["parts"]]
    done = client.post(
        f"/spaces/{space}/page/proposal", json={"id": waits["id"], "take": every, "leave": []}
    ).json()
    assert held(daemon, space)["value:rent"] == {"value": 650}
    assert sorted(done["touched"]) == ["person:clara", "step:chairs"]


def test_the_persons_own_hand_is_never_asked(client: TestClient, daemon: Daemon) -> None:
    space = asks(daemon)
    act = {"n": 0, "put": [{"kind": "person", "key": "ben", "fields": {"paid": True}}]}
    assert client.post(f"/spaces/{space}/page/act", json=act).json()["change"]
    assert held(daemon, space)["person:ben"]["paid"] is True


# --- carried on from an entry ----------------------------------------------------------------------------


def enter(client: TestClient, space: str, **fields: Any) -> int:
    row = {"kind": "person", "key": "ben", "fields": fields}
    return int(client.post(f"/spaces/{space}/page/act", json={"n": 0, "put": [row]}).json()["change"])


MOVED = {
    "say": "I also gave the chairs to Ben.",
    "records": [
        {"kind": "step", "key": "chairs", "who": "ben"},
        {"kind": "step", "key": "ask", "what": "Ask Ben about nuts", "assumed": True},
    ],
}


def test_an_entry_is_carried_on_and_undo_takes_her_part_first(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    before = held(daemon, space)
    line, says.answers = enter(client, space, note="brings the chairs"), [MOVED]
    entered = held(daemon, space)
    out = client.post(f"/spaces/{space}/page/carry", json={"changes": [line]}).json()
    assert (out["say"], surfaces(daemon)) == (MOVED["say"], ["page_carry"])
    assert "brings the chairs" in says.sent[0][1]
    now = {f"{r['kind']}:{r['key']}": r for r in kinds.records(daemon, space)}
    assert now["step:chairs"]["fields"]["who"] == "ben"
    assert "what" in now["step:chairs"]["guessed"]  # a draft she only moved is a draft still
    assert "what" in now["step:ask"]["guessed"]
    store.undo(daemon, space, out["change"])
    assert held(daemon, space) == entered
    says.answers = [MOVED, MOVED]
    again = enter(client, space, note="brings ten chairs")
    out = client.post(f"/spaces/{space}/page/carry", json={"changes": [again]}).json()
    assert "change" not in out and "they took it back: step:" in says.sent[-1][1]
    assert held(daemon, space)["step:chairs"] == entered["step:chairs"]
    store.undo(daemon, space, again)
    store.undo(daemon, space, line)
    assert held(daemon, space) == before


def test_taking_the_entry_back_takes_what_was_carried_on(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    before = held(daemon, space)
    line, says.answers = enter(client, space, note="brings the chairs"), [MOVED]
    carry.carry(daemon, space, [line])
    store.undo(daemon, space, line)
    assert held(daemon, space) == before


def test_what_the_person_puts_in_meanwhile_stands_and_an_undone_entry_carries_nothing(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    line, says.answers = enter(client, space, note="brings the chairs"), [MOVED]
    says.before = lambda: put(daemon, space, "step:chairs", {"who": "anna"}) and None
    carry.carry(daemon, space, [line])
    assert held(daemon, space)["step:chairs"]["who"] == "anna"
    line, says.answers = enter(client, space, note="not the chairs"), [MOVED]
    says.before = lambda: store.undo(daemon, space, line) and None
    stood = held(daemon, space)
    assert "change" not in carry.carry(daemon, space, [line])
    assert held(daemon, space)["step:chairs"] == stood["step:chairs"]
    asked = len(says.sent)
    assert "change" not in carry.carry(daemon, space, [line]) and len(says.sent) == asked


def test_nothing_else_changes_and_a_field_that_keeps_somebody_safe_is_left(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    line, stood = enter(client, space, note="ate a nut"), held(daemon, space)
    says.answers = [{}]
    assert "change" not in carry.carry(daemon, space, [line])
    other = {"say": "Clara may eat all.", "records": [{"kind": "person", "key": "clara", "nuts": "nothing"}]}
    put(daemon, space, "person:clara", {"name": "Clara", "nuts": "nuts"})
    line = enter(client, space, note="ate two nuts")
    stood, says.answers = held(daemon, space), [other, other]
    assert "change" not in carry.carry(daemon, space, [line])
    assert "keeps somebody safe" in says.sent[-1][1] and held(daemon, space) == stood


def test_with_ask_first_what_an_entry_changes_waits_and_goes_with_the_entry(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = asks(daemon)
    line, says.answers = enter(client, space, note="brings the chairs"), [MOVED]
    stood = held(daemon, space)
    waits = carry.carry(daemon, space, [line])["proposal"]
    assert held(daemon, space) == stood and len(waits["parts"]) == 2
    one = waits["parts"][0]["id"]
    done = client.post(
        f"/spaces/{space}/page/proposal", json={"id": waits["id"], "take": [one], "leave": []}
    ).json()
    [mine] = [c for c in versions.changes(daemon, space) if c["n"] == done["change"]]
    assert mine["of"] == [line]
    store.undo(daemon, space, line)
    every = [p["id"] for p in done["proposal"]["parts"]]
    client.post(f"/spaces/{space}/page/proposal", json={"id": waits["id"], "take": every, "leave": []})
    assert "proposal" not in store.view(daemon, space) and "step:ask" not in held(daemon, space)


def test_carrying_on_can_be_switched_off(client: TestClient, daemon: Daemon, says: Says) -> None:
    space = workshop(daemon)
    line = enter(client, space, note="brings the chairs")
    Params(daemon.settings).set("page_carry", False)
    assert "change" not in carry.carry(daemon, space, [line]) and not says.sent
    assert "carry_ms" not in store.view(daemon, space)


def test_a_sentence_waits_for_what_goes_on_behind_an_entry(daemon: Daemon) -> None:
    space, order = workshop(daemon), list[str]()

    def sentence() -> None:
        with box.one(daemon, space):
            order.append("sentence")

    with box.one(daemon, space, quiet=True):
        typed = threading.Thread(target=sentence)
        typed.start()
        typed.join(0.1)
        order.append("entry")
    typed.join(5)
    assert order == ["entry", "sentence"]


# --- wished ----------------------------------------------------------------------------------------------

WORN = """
<<<<<<< FIND
athena.el("p", { figure: "left" }, 'One')
=======
%s
>>>>>>> END
"""
FOOD: dict[str, Any] = {
    "kind": "meal",
    "key": "soup",
    "name": "Soup",
}
MEAL: dict[str, Any] = {
    "key": "meal",
    "name": "meal",
    "plural": "meals",
    "title": "name",
    "fields": [{"key": "name", "label": "name", "type": "words"}],
}


def shown(daemon: Daemon, found: list[Any] | None = None) -> str:
    """The workshop with a page of hers in use that went through its checks."""
    space = workshop(daemon)
    n = versions.add(daemon, space, FIRST, PROMISE, by="athena", asked="")["n"]
    versions.found(daemon, space, n, found or yes("opens", "code_promise"))
    versions.use(daemon, space, n)
    return space


def wishes(answer: dict[str, Any], code: str = "") -> str:
    return (
        json.dumps({"what": "wished", "say": "The meals stand there now.", "shows": [], **answer})
        + "\n"
        + code
    )


def html(daemon: Daemon, space: str) -> str:
    used = versions.used(daemon, space)
    assert used is not None
    return versions.html(daemon, space, used["n"])


def test_a_wish_becomes_a_version_that_is_tried_and_one_undo_takes_all_of_it_back(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = shown(daemon)
    before, stood = held(daemon, space), html(daemon, space)
    code = WORN % 'athena.el("p", { figure: "left" }, athena.list("meal", (m) => m.name))'
    out = say(daemon, space, says, wishes({"stand": {"kinds": [MEAL]}, "records": [FOOD]}, code), "Soup too")
    assert (out["what"], out["page"], out["stands"]) == ("wished", 2, ["meal"])
    assert held(daemon, space)["meal:soup"] == {"name": "Soup"}  # what they told stands at once
    view = store.view(daemon, space)
    assert html(daemon, space) == stood and (view["run"]["n"], view["run"]["step"]) == (2, "trying")
    assert versions.version(daemon, space, 2)["promise"]["reads"]["meal"] == ["name"]
    view = opens(daemon, space, 2)
    assert view["run"]["ready"] == 2
    run.use(daemon, space, 2)
    assert 'athena.list("meal"' in html(daemon, space)
    view = tried(daemon, space, 2)
    assert view["run"]["step"] == "done" and surfaces(daemon) == ["page_say"]
    store.undo(daemon, space, view["run"]["line"])
    assert held(daemon, space) == before and html(daemon, space) == stood
    assert store.view(daemon, space)["version"]["promise"] == PROMISE


def test_undoing_what_was_told_with_a_wish_takes_the_page_back_too(daemon: Daemon, says: Says) -> None:
    space = shown(daemon)
    before, stood = held(daemon, space), html(daemon, space)
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    out = say(daemon, space, says, wishes({"values": {"rent": 500}}, code), "Say two, the rent is 500")
    store.undo(daemon, space, out["change"])  # before it was there: it comes no more
    assert store.view(daemon, space)["run"]["step"] == "done"
    out = say(daemon, space, says, wishes({"values": {"rent": 500}}, code), "Say two, the rent is 500")
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    assert html(daemon, space) != stood
    store.undo(daemon, space, out["change"])
    assert held(daemon, space) == before and html(daemon, space) == stood


def test_a_page_that_does_not_open_is_put_away_and_the_words_come_back(daemon: Daemon, says: Says) -> None:
    space = shown(daemon)
    stood = html(daemon, space)
    Params(daemon.settings).set("page_mends", 0)
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    out = say(daemon, space, says, wishes({"values": {"rent": 500}}, code), "Say two, the rent is 500")
    view = run.checked(daemon, space, out["page"], {"first": [no("throws")], "seconds": 1.0})
    assert (html(daemon, space) == stood and "run" not in view) or view["run"]["step"] == "done"
    assert view["back"]["words"] == "Say two, the rent is 500" and "stays as it was" in view["back"]["why"]
    assert held(daemon, space)["value:rent"] == {"value": 500}  # what they told is not lost
    say(daemon, space, says, {"what": "asked", "say": "Yes."}, "Is it?")
    assert "back" not in store.view(daemon, space)


def test_a_wish_is_mended_only_where_it_is_worse_than_the_page_before(daemon: Daemon, says: Says) -> None:
    space = shown(daemon, [no("pale", "one"), *yes("opens")])
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    out = say(daemon, space, says, wishes({}, code), "Say two")
    assert "change" not in out
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    assert tried(daemon, space, out["page"], no("pale", "one"))["run"]["step"] == "done"
    assert surfaces(daemon) == ["page_say"]


def test_what_a_wish_pushed_out_of_the_first_view_is_mended_and_she_is_given_the_room(
    daemon: Daemon, says: Says, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(run, "RUNNER", lambda work: None)  # she never gets to it
    room: Any = {"check": "room", "ok": "yes", "line": "1280 x 720 (588 px): What comes next 96-520"}
    space = shown(daemon, [*yes("opens", "below"), room])
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    out = say(daemon, space, says, wishes({}, code), "Say two")
    assert "What comes next 96-520" in says.sent[0][1] and "`say` says where" in says.sent[0][1]
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    after = tried(daemon, space, out["page"], no("below", "What comes next [1280 x 720]"))
    assert after["run"]["step"] == "mending"


def test_a_page_whose_first_view_nobody_measured_is_no_reason_to_blame_a_wish(
    daemon: Daemon, says: Says
) -> None:
    space = shown(daemon)
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    out = say(daemon, space, says, wishes({}, code), "Say two")
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    assert tried(daemon, space, out["page"], no("below", "What comes next"))["run"]["step"] == "done"


def test_what_a_wish_pushes_down_in_a_list_is_told_and_a_list_that_only_goes_on_is_not(
    daemon: Daemon, says: Says, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(run, "RUNNER", lambda work: None)  # she never gets to it

    def look(check: str, line: str) -> Any:
        return {"check": check, "ok": "yes", "line": line}

    for goes, step in (("Phone contract [1280 x 720]", "mending"), ("Gas [1280 x 720]", "done")):
        space = shown(
            daemon,
            [*yes("opens", "below"), look("stands", "Rent [1280 x 720] | Phone contract [1280 x 720]")],
        )
        code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
        out = say(daemon, space, says, wishes({}, code), "Say two")
        opens(daemon, space, out["page"])
        run.use(daemon, space, out["page"])
        after = tried(daemon, space, out["page"], *yes("below"), look("goes", goes))
        assert after["run"]["step"] == step, goes


def test_changes_that_do_not_fit_or_do_what_no_page_may_go_back_to_her(daemon: Daemon, says: Says) -> None:
    space = shown(daemon)
    gone = WORN.replace("'One'", "'Nine'") % "x"
    way_out = WORN % 'athena.el("p", { figure: "left" }, fetch(\'x\'))'
    says.answers = [wishes({}, gone), wishes({}, way_out)]
    with pytest.raises(ApiError):
        change.say(daemon, space, "Say two", [])
    assert "is not there" in says.sent[1][1] and len(versions.every(daemon, space)) == 1


def test_what_a_wish_pushed_out_is_mended_though_something_else_lay_below_before(
    daemon: Daemon, says: Says, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(run, "RUNNER", lambda work: None)  # she never gets to it
    stood: Any = {"check": "stands", "ok": "yes", "line": "Phone contract [1280 x 720]"}
    goes: Any = {**stood, "check": "goes"}
    space = shown(daemon, [*yes("opens"), no("below", "Another part [1280 x 720]"), stood])
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    out = say(daemon, space, says, wishes({}, code), "Say two")
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    assert tried(daemon, space, out["page"], *yes("below"), goes)["run"]["step"] == "mending"


def test_an_answer_that_says_more_than_the_page_shows_is_mended_and_then_corrected(
    daemon: Daemon, says: Says, monkeypatch: pytest.MonkeyPatch
) -> None:
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    shows = [{"at": "home", "figures": ["left"], "records": ["person:anna"]}]

    def seen(*what: str) -> Any:
        return {"check": "shown", "ok": "yes", "line": json.dumps({"home": what})}

    monkeypatch.setattr(run, "RUNNER", lambda work: None)
    space = shown(daemon)
    no_word = json.dumps({"what": "wished", "say": "It stands there."}) + code
    unknown = wishes({"shows": [{"at": "nowhere", "figures": ["x"], "records": ["person:zoe"]}]}, code)
    says.answers = [no_word, unknown]
    with pytest.raises(ApiError):
        change.say(daemon, space, "Say two", [])
    assert "`shows` says what your answer says" in says.sent[1][1]
    out = say(daemon, space, says, wishes({"shows": shows}, code), "Say two")
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    after = tried(daemon, space, out["page"], seen("figure left", "record person:ben"))
    assert after["run"]["step"] == "mending"  # Anna is not there
    [fault] = [f for f in after["version"]["found"] if f["check"] == "promised"]
    assert fault["ok"] == "no" and "person:anna (Anna) in home" in fault["line"]
    Params(daemon.settings).set("page_mends", 0)  # nothing helped: the answer is put right
    space = shown(daemon)
    out = say(daemon, space, says, wishes({"shows": shows}, code), "Say two")
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    after = tried(daemon, space, out["page"], seen("figure left"))
    assert after["run"]["step"] == "done" and after["run"]["absent"] == ["Anna"]
    say(daemon, space, says, {"what": "asked", "say": "No."}, "Is she there?")
    assert "this is not on the page: Anna" in says.sent[-1][1]


def test_an_answer_whose_page_shows_it_all_stays_as_it_is(
    daemon: Daemon, says: Says, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(run, "RUNNER", lambda work: None)
    space = shown(daemon)
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    # a view the trial never came to is not held against her
    shows = [{"at": "home", "figures": ["left"]}, {"at": "athena", "records": ["person:ben"]}]
    out = say(daemon, space, says, wishes({"shows": shows}, code), "Say two")
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    line = json.dumps({"home": ["figure left"]})
    after = tried(daemon, space, out["page"], {"check": "shown", "ok": "yes", "line": line})
    assert after["run"]["step"] == "done" and "absent" not in after["run"]


def test_a_letter_whose_day_nobody_told_is_written_with_a_gap(daemon: Daemon, says: Says) -> None:
    space = workshop(daemon)
    letter = {"what": "asked", "say": "The day is missing.", "letter": {"to": "Ben", "words": ""}}
    guessed = {**letter, "letter": {"to": "Ben", "words": "Dear Ben, come on 3 March, please."}}
    gap = {**letter, "letter": {"to": "Ben", "words": "Dear Ben,\ncome on [[the day of the course]]."}}
    out = say(daemon, space, says, [guessed, gap], "Write to Ben when to come")
    assert out["letter"] == gap["letter"] and "change" not in out
    assert 'the letter names "3 March"' in says.sent[1][1]
    told = {**letter, "letter": {"to": "Ben", "words": "Come on 18 February."}}  # a day the page keeps
    assert say(daemon, space, says, told, "And the chairs?")["letter"] == told["letter"]
    assert "The letter to Ben: Dear Ben," in says.sent[2][1]


def test_a_second_wish_waits_until_the_first_is_there(daemon: Daemon, says: Says) -> None:
    space = shown(daemon)
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    first = say(daemon, space, says, wishes({}, code), "Say two")
    with pytest.raises(ApiError) as e:
        say(daemon, space, says, wishes({}, code), "Say two again")
    assert e.value.error == "space_busy"
    assert say(daemon, space, says, PAID)["touched"] == ["person:ben"]  # what is told needs no turn
    assert store.view(daemon, space)["run"]["n"] == first["page"]


def test_with_ask_first_the_page_is_a_part_that_brings_what_it_stands_on(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = shown(daemon)
    daemon.store.run("INSERT INTO page_boxes(space_id, mode, body) VALUES (?, 'ask', ?)", (space, EMPTY))
    code = WORN % 'athena.el("p", { figure: "left" }, athena.list("meal", (m) => m.name))'
    answer = wishes({"stand": {"kinds": [MEAL]}, "records": [FOOD]}, code)
    waits = say(daemon, space, says, answer, "Soup too")["proposal"]
    by = {p["does"]: p for p in waits["parts"]}
    assert len(versions.every(daemon, space)) == 1 and "meal:soup" not in held(daemon, space)
    assert by["stand"]["lines"] == ["meals: name"] and by["page"]["needs"] == [by["stand"]["id"]]
    body = {"id": waits["id"], "take": [by["page"]["id"]], "leave": []}
    done = client.post(f"/spaces/{space}/page/proposal", json=body).json()
    assert (done["what"], done["page"], done["stands"]) == ("wished", 2, ["meal"])
    assert [p["does"] for p in done["proposal"]["parts"]] == ["new"]


def test_a_figure_can_be_said_in_the_sentence_that_was_signed_for_it() -> None:
    """ "-20, where below zero means short" stood in five answers of one person's two weeks."""
    figure: OwnFigureValue = {"id": "left", "key": "left", "missing": 0, "assumed": 0, "records": []}
    short: OwnFigureValue = {**figure, "value": -20, "in_words": "About {n} hours short"}
    assert own_words.filled("Noted. {in_words:left}.", [short]) == "Noted. About 20 hours short."
    assert own_words.filled("{in_words:left}.", [{**figure, "value": 3}]) == "3."


def test_the_sentence_of_a_figure_that_is_not_there_is_a_wrong_name(daemon: Daemon, says: Says) -> None:
    space = workshop(daemon)
    out = say(daemon, space, says, [{**PAID, "say": "{in_words:gone}."}, {**PAID, "say": "{in_words:left}."}])
    assert (out["say"], len(says.sent)) == ("{in_words:left}.", 2)


# --- how it looks ----------------------------------------------------------------------------------------


def dressed(daemon: Daemon, look: Any = LABEL) -> str:
    """The workshop with a page of hers in use that wears a look of its own, or the window's."""
    space = workshop(daemon)
    theme: Any = write.worn(look) if look else None
    versions.add(daemon, space, FIRST, PROMISE, by="athena", asked="", theme=theme)
    versions.use(daemon, space, 1)
    return space


def looks(theme: Any, say: str = "It is warmer now.", **more: Any) -> dict[str, Any]:
    return {"what": "wished", "say": say, "theme": theme, **more}


def comes(daemon: Daemon, space: str, out: PageSaid) -> Any:
    """The changed page tried and shown; the version that is there then."""
    opens(daemon, space, out["page"])
    run.use(daemon, space, out["page"])
    return tried(daemon, space, out["page"])["version"]


WARM = {"day": {"ground": "#f3ebe0"}, "night": {"ground": "#2a1f18"}}


def test_warmer_changes_what_it_names_and_one_undo_brings_the_look_before(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon)
    out = say(daemon, space, says, looks(WARM), "Warmer")
    assert (out["what"], out["page"], len(says.sent)) == (
        "wished",
        2,
        1,
    )  # no word about `shows` is asked for
    assert '"name": "Record label"' in says.sent[0][1] and "# The look of a project" in says.sent[0][1]
    now = comes(daemon, space, out)
    before = write.worn(LABEL)
    assert now["theme"] == {**before, **{k: {**before[k], **WARM[k]} for k in ("day", "night")}}  # type: ignore[literal-required]
    assert now["asked"] == "Warmer" and html(daemon, space) == FIRST
    store.undo(daemon, space, store.view(daemon, space)["run"]["line"])
    used = versions.used(daemon, space)
    assert used is not None and used["theme"] == before


def seen(daemon: Daemon, space: str, n: int, *wrong: Any) -> Any:
    return run.checked(daemon, space, n, {"found": [*yes("cut"), *wrong], "seconds": 1.0})


def walked(daemon: Daemon, space: str) -> None:
    versions.found(daemon, space, 1, [*yes("opens", "walk", "dead"), no("focus")])


def test_what_the_window_finds_by_using_a_page_is_named_alike_on_both_sides() -> None:
    path = Path(__file__).parents[1] / "apps/desktop/src/lumen/pages/frame/checks/use.ts"
    told = path.read_text(encoding="utf-8").split("export const USES = {")[1].split("} as const")[0]
    assert set(re.findall(r"^  (\w+):", told, re.M)) == wish.USES


def test_of_other_colours_only_the_sight_is_tried_again(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon)
    walked(daemon, space)
    n = say(daemon, space, says, looks(WARM), "Warmer")["page"]
    view = opens(daemon, space, n)
    run.use(daemon, space, n)
    assert view["run"]["step"] == "trying" and view["run"]["minutes"] == 1
    view = seen(daemon, space, n)
    # what using it found before stands on, a fault too, and is no fault of the wish
    assert view["run"]["step"] == "done"
    found = {f["check"]: f["ok"] for f in versions.version(daemon, space, n)["found"]}
    assert (found["walk"], found["focus"], found["cut"]) == ("yes", "no", "yes")


def test_colours_that_make_words_pale_are_mended_and_the_mend_is_tried_whole(
    daemon: Daemon, says: Says
) -> None:
    space = dressed(daemon)
    walked(daemon, space)
    n = say(daemon, space, says, looks(WARM), "Warmer")["page"]
    opens(daemon, space, n)
    run.use(daemon, space, n)
    seen(daemon, space, n, no("pale"))
    now = runs.get(daemon.store, space)
    assert now is not None and now.body["mends"] + (now.body["phase"] == "mending") >= 1


@pytest.mark.parametrize("what", ["size", "not walked", "window"])
def test_all_of_it_is_tried_where_more_than_colours_changes_or_nobody_used_it(
    daemon: Daemon, says: Says, what: str
) -> None:
    space = dressed(daemon)
    if what != "not walked":
        walked(daemon, space)
    theme: Any = {"size": {**WARM, "size": 1.1}, "not walked": WARM, "window": None}[what]
    n = say(daemon, space, says, looks(theme), "Another look")["page"]
    opens(daemon, space, n)
    run.use(daemon, space, n)
    assert seen(daemon, space, n)["run"]["step"] == "trying"
    assert tried(daemon, space, n)["run"]["step"] == "done"


def test_athenas_colours_take_the_look_off_and_the_old_ones_can_be_had_again(
    daemon: Daemon, says: Says
) -> None:
    space = dressed(daemon)
    now = comes(daemon, space, say(daemon, space, says, looks(None), "Athena's colours"))
    assert "theme" not in now and html(daemon, space) == FIRST
    assert say(daemon, space, says, looks(None), "Athena's colours")["what"] == "asked"  # it wears them
    out = say(daemon, space, says, looks(LABEL), "The old colours again")
    assert "The page wears the look of the window" in says.sent[-1][1]
    assert "It wore before, the newest first" in says.sent[-1][1] and "Record label" in says.sent[-1][1]
    assert comes(daemon, space, out)["theme"] == write.worn(LABEL)


def test_athenas_colours_leave_the_letters_as_large_as_they_are(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon, {**LABEL, "size": 1.2})
    now = comes(daemon, space, say(daemon, space, says, looks(None), "Athena's colours"))
    assert "theme" not in now and wish.letters(html(daemon, space)) == 1.2
    comes(daemon, space, say(daemon, space, says, looks({"size": 1}), "And the usual letters"))
    assert html(daemon, space) == FIRST


def test_larger_letters_need_no_colours(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon, None)
    larger = looks({"size": 1.15}, "The letters are larger.")
    now = comes(daemon, space, say(daemon, space, says, larger, "Larger"))
    code = html(daemon, space)
    assert "theme" not in now and code.endswith(FIRST) and "--t-read: 19.55px" in code
    assert wish.letters(code) == 1.15
    out = say(daemon, space, says, looks({"size": 1.25}), "Larger still")
    assert "its letters are 1.15 of the usual size" in says.sent[-1][1]
    comes(daemon, space, out)
    assert html(daemon, space).count("data-letters") == 1 and wish.letters(html(daemon, space)) == 1.25
    whole = {k: v for k, v in LABEL.items() if k != "size"}
    now = comes(daemon, space, say(daemon, space, says, looks(whole), "Like a record shop"))
    assert now["theme"]["size"] == 1.25  # what they need to read does not go with new colours


def test_larger_on_a_look_of_its_own_is_its_size(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon)
    now = comes(daemon, space, say(daemon, space, says, looks({"size": 1.15}), "Larger"))
    assert now["theme"] == {**write.worn(LABEL), "size": 1.15} and html(daemon, space) == FIRST


def test_a_look_that_cannot_be_worn_goes_back_once_and_then_she_says_so(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon)
    dark, sorry = {"day": {"ground": "#101010"}}, "It looks as it did: that is too dark for the day."
    out = say(daemon, space, says, [looks(dark), looks(WARM)], "Warmer")
    assert "day.ground: too dark for the day" in says.sent[1][1] and "`if_not`" in says.sent[1][1]
    assert comes(daemon, space, out)["theme"]["day"]["ground"] == "#f3ebe0"
    answers = [looks(dark, values={"rent": 500}), looks(dark, if_not=sorry, values={"rent": 500})]
    out = say(daemon, space, says, answers, "Black by day, the rent is 500")
    assert (out["what"], out["say"]) == ("not_done", sorry) and "page" not in out and "change" not in out
    assert len(versions.every(daemon, space)) == 2 and "value:rent" not in held(daemon, space)
    with pytest.raises(ApiError):  # she had no word for it: the box says that nobody could read it
        say(daemon, space, says, [looks(dark), looks(dark)], "Black by day")


def test_a_change_of_the_look_that_nobody_would_see_goes_back(daemon: Daemon, says: Says) -> None:
    """A ground that holds all the colour it may comes out as it was, however much more is asked of it."""
    space = dressed(daemon, {**LABEL, "day": {**LABEL["day"], "ground": "#f3ebe0"}})
    more: Any = {"day": {"ground": "#fbe2bf"}}
    out = say(
        daemon, space, says, [looks(more), looks({"day": {**more["day"], "accent": "#a8480a"}})], "Warmer"
    )
    assert "nobody would see what `theme` changes" in says.sent[1][1]
    day = comes(daemon, space, out)["theme"]["day"]
    assert day["accent"] == "#a8480a" and day["ground"] == themes._calm("#fbe2bf", 0.016)


def test_a_look_and_other_changes_are_one_version(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon)
    code = WORN % 'athena.el("p", { figure: "left" }, \'Two\')'
    out = say(daemon, space, says, wishes(looks(WARM, values={"rent": 500}), code), "Warmer, say two")
    now = comes(daemon, space, out)
    assert now["theme"]["day"]["ground"] == "#f3ebe0" and "'Two'" in html(daemon, space)
    assert held(daemon, space)["value:rent"] == {"value": 500} and now["n"] == 2


def test_a_mend_of_a_wished_look_keeps_it(
    daemon: Daemon, says: Says, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(run, "RUNNER", lambda work: work())
    space = dressed(daemon)
    out = say(daemon, space, says, looks(None), "Athena's colours")
    says.answers = [(WORN % 'athena.el("p", { figure: "left" }, \'Two\')').replace("FIND", "html")]
    run.checked(daemon, space, out["page"], {"first": [no("throws")], "seconds": 1.0})
    assert "theme" not in versions.version(daemon, space, 3) and "'Two'" in versions.html(daemon, space, 3)


def test_with_ask_first_a_look_is_a_part_with_its_name(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = dressed(daemon)
    daemon.store.run("INSERT INTO page_boxes(space_id, mode, body) VALUES (?, 'ask', ?)", (space, EMPTY))
    warm = looks({**WARM, "name": "Red brick"})
    [part] = (waits := say(daemon, space, says, warm, "Warmer")["proposal"])["parts"]
    assert (part["does"], part["name"]) == ("page", "Red brick") and len(versions.every(daemon, space)) == 1
    url = f"/spaces/{space}/page/proposal"
    client.post(url, json={"id": waits["id"], "take": [], "leave": []})
    assert "proposal" not in say(daemon, space, says, warm, "Warmer")
    assert "#f3ebe0" in says.sent[-1][1]  # she is told which one it was, by its colours
    other = looks({"day": {"ground": "#ebe4d8"}, "name": "Red brick"})  # another one by the same name
    waits = say(daemon, space, says, other, "Warmer")["proposal"]
    body = {"id": waits["id"], "take": [p["id"] for p in waits["parts"]], "leave": []}
    done = client.post(url, json=body).json()
    assert (done["what"], done["page"]) == ("wished", 2)
    assert comes(daemon, space, done)["theme"]["day"]["ground"] == "#ebe4d8"


def test_a_wish_before_there_is_a_page_or_with_the_switch_off_changes_no_look(
    client: TestClient, daemon: Daemon, says: Says
) -> None:
    space = workshop(daemon)
    no_page = {"what": "not_done", "say": "The page is still to be written."}
    assert say(daemon, space, says, [looks(WARM), no_page], "Warmer")["what"] == "not_done"
    assert "there is no page of yours yet" in says.sent[1][1]
    space = dressed(daemon)

    def opened() -> bytes:
        found = show.shown(daemon, show.ticket(daemon, space, {"look": "light"}))
        assert found is not None
        return found[0]

    assert b"--ground:#f0f0ec" in opened()
    Params(daemon.settings).set("page_own_look", False)
    assert b"--ground:#f0f0ec" not in opened()
    out = say(daemon, space, says, [looks(WARM), looks({"size": 1.15})], "Warmer, or larger")
    assert "switched off in Settings" in says.sent[-1][1] and "Record label" not in says.sent[-1][1]
    now = comes(daemon, space, out)
    assert wish.letters(html(daemon, space)) == 1.15 and now["theme"]["name"] == "Record label"  # not lost
    Params(daemon.settings).set("page_own_look", True)
    assert b"--ground:#f0f0ec" in opened()


def test_a_look_that_is_still_being_chosen_is_not_laid_over_a_wished_one(daemon: Daemon, says: Says) -> None:
    space = dressed(daemon, None)
    body = {**runs.fresh(0, PROMISE), "ours": [1], "scene": "", "phase": "trying", "n": 1, "opened": [1]}
    runs.put(daemon.store, space, runs.Row("running", body, DAY))
    say(daemon, space, says, looks(LABEL), "Like a record shop")
    now = runs.get(daemon.store, space)
    assert now is not None and now.body["theme"] == {} and now.body["ours"] == [2]
