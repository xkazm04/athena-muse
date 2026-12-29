"""The talk a project begins with (ADR 0138): words that choose nothing are kept and the talk goes on,
bare facts are asked for and never made up, the page has a place from the first sentence on, and what is done
behind the talk reaches the paper."""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from datetime import timedelta
from typing import Any, cast

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.buildup import behind, golden, reading, session, trade
from athena.buildup import plan as plans
from athena.buildup.mend import mend
from athena.buildup.store import brief_of
from athena.contracts import BuildUp, PageRow
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.fill import talk as talks
from athena.fill.run import Filled
from athena.needs import lifecycle
from athena.own import kinds
from athena.pages import kept, stand
from buildup_kit import Live, draft, events, put, started
from buildup_kit import written as written
from fill_kit import line_of, workshop

#: What somebody said when they were asked when a lesson is owed after a cancellation.
CONCERT = (
    "The pupils' concert is on 5 February. I do the money on Friday afternoons, never on another day. "
    "I have 19 pupils at the moment."
)
MISSING: list[trade.Missing] = [
    {
        "what": "Court fee",
        "changes": "The sum you ask for is too low",
        "then": "ask",
        "ask": "What did the court ask you to pay?",
        "options": ["Nothing yet", "I do not know"],
    },
    {
        "what": "Interest on a deposit",
        "changes": "A few euros a year",
        "then": "guess",
        "guess": "4 % a year",
        "usual": "rented flats, Czechia",
    },
    {"what": "The landlord's answer", "changes": "It may be settled without a claim", "then": "say"},
]


def facts(qid: str = "sums", module: str = "evidence", **more: Any) -> dict[str, Any]:
    return {
        "id": qid,
        "module": module,
        "kind": "words",
        "ask": "How much was the deposit, and on which day did you move out?",
        "short": "The figures",
        "why": "Every sum in the letter comes from it.",
        **more,
    }


def with_facts(*asked: dict[str, Any], **over: Any) -> dict[str, Any]:
    plan = draft(**over)
    plan["questions"] += list(asked)
    return plan


def say(client: TestClient, b: BuildUp, question: str, text: str) -> BuildUp:
    said = events(client.post(f"/buildups/{b['id']}/say", json={"question": question, "text": text}))
    assert "error" not in [e["type"] for e in said], said
    out: BuildUp = said[-2]["buildup"]
    return out


def answer(b: BuildUp, question: str) -> dict[str, Any]:
    return next(dict(a) for a in b["answers"] if a["question"] == question)


def look(client: TestClient, b: BuildUp) -> BuildUp:
    out: BuildUp = client.get(f"/buildups/{b['id']}").json()
    return out


Written = Callable[[dict[str, Any]], None]


# --- words that choose nothing --------------------------------------------------------------------------


def test_what_answers_nothing_is_kept_and_she_goes_on(client: TestClient, written: Written) -> None:
    written(draft())
    b = started(client)
    assert b["current"] == "goal"
    after = say(client, b, "goal", CONCERT)

    told = {h["what"]: h["value"] for h in after["heard"]}
    assert "5 February" in " ".join(told.values()) and "19 pupils" in " ".join(told.values())
    assert any("Friday" in x for x in told.values())
    assert all(h["question"] == "goal" and h["words"] == CONCERT for h in after["heard"])
    given = answer(after, "goal")  # she goes on with what she proposed, and it is not said to be theirs
    assert (given["values"], given["source"], given["note"]) == (["letter"], "assumed", CONCERT)
    assert after["current"] == "read"
    asked = next(q for q in after["plan"]["questions"] if q["id"] == "read")
    assert [h["value"] for h in asked["heard"]] == list(told.values())  # it stands at the next question
    assert look(client, b)["heard"] == after["heard"]  # and it is there for whoever comes back


def test_a_fact_told_again_takes_the_place_of_the_first(client: TestClient, written: Written) -> None:
    written(draft())
    b = say(client, started(client), "goal", "The concert is on 5 February")
    b = say(client, b, "read", "The concert is on 6 February")
    assert [h["value"] for h in b["heard"]] == ["6 February"]


def test_an_answer_of_hers_nobody_can_read_loses_no_words(
    client: TestClient, written: Written, monkeypatch: pytest.MonkeyPatch
) -> None:
    written(draft())
    b = started(client)
    monkeypatch.setattr("athena.buildup.scripted.words", lambda *_: {"nothing": "here"})
    after = say(client, b, "goal", CONCERT)
    assert answer(after, "goal")["note"] == CONCERT and after["current"] == "read"


def test_words_answer_later_questions_and_may_bring_one(
    client: TestClient, written: Written, monkeypatch: pytest.MonkeyPatch
) -> None:
    written(with_facts(facts()))
    b = started(client)
    read = {
        "values": ["letter"],
        "line": "You want the 800 euros back by letter.",
        "heard": [{"what": "Deposit", "value": 800}, {"what": "", "value": "x"}, "nothing"],
        "answered": {"sums": [], "read": ["you", "nonsense"], "tribunal": ["small"], "unknown": ["x"]},
        "next": {"ask": "Two of you, or four?", "why": "Who signs", "options": ["Two", "Four"]},
    }
    monkeypatch.setattr("athena.buildup.scripted.words", lambda *_: read)
    after = say(client, b, "goal", "A letter, it was 800 euros, moved out 3 May")
    assert after["says"] == "You want the 800 euros back by letter."
    assert [a["question"] for a in after["answers"]] == ["goal", "sums", "read"][0:1] + [
        q["id"] for q in after["plan"]["questions"] if q["id"] in ("sums", "read")
    ]
    assert answer(after, "sums")["note"] == "Deposit: 800"
    assert after["current"] == "more1"  # what does not go together is asked next
    assert [o["label"] for o in after["plan"]["questions"][1]["options"]] == ["Two", "Four"]
    while "current" in after:
        after = say(client, after, str(after["current"]), "again")
        added = sum(q["id"].startswith("more") for q in after["plan"]["questions"])
        assert added == 1 or len(after["plan"]["questions"]) <= behind.TALK_MAX
        assert added <= session.MORE_MAX


def test_a_part_that_was_told_is_not_asked_for_again(
    client: TestClient, written: Written, monkeypatch: pytest.MonkeyPatch
) -> None:
    written(with_facts(facts()))
    b = started(client)
    read = {"values": ["letter"], "rest": {"sums": "On which day did you move out?", "read": "x", "no": "y"}}
    monkeypatch.setattr("athena.buildup.scripted.words", lambda *_: read)
    asks = {q["id"]: q["ask"] for q in say(client, b, "goal", "It was 800 euros")["plan"]["questions"]}
    assert asks["sums"] == "On which day did you move out?"
    assert "x" not in asks.values() and "no" not in asks


def test_a_right_plan_is_not_touched() -> None:
    for plan in (with_facts(facts()), *(golden.draft(p) for p in golden.paths())):
        assert plans.read(mend(plan)) == plans.read(plan)


def test_a_slip_in_the_form_ends_no_talk(client: TestClient, written: Written) -> None:
    plan = with_facts(facts())
    plan["profile"].update(evidence=["what they say"], stakes=7, horizon="some months")
    q = plan["questions"][0]
    q["options"][1].update(adds=["claim", "nowhere"], changes=[{"part": "gone", "label": "x"}])
    q.update(suggest=["neither"], why="w " * 400)
    plan["questions"][-1]["when"] = [{"question": "never", "op": "is", "value": "asked"}]
    plan["questions"].append(
        {"id": "Two Words", "module": "x", "kind": "y", "ask": "And?", "why": "It counts."}
    )
    plan["questions"].append({"id": "empty", "kind": "choice"})
    plan["parts"][0]["when"] = "always"
    written(plan)
    b = started(client)
    asked = [q["id"] for q in b["plan"]["questions"]]
    assert "two-words" in asked and "empty" not in asked and "stopped" not in b
    assert b["plan"]["profile"]["evidence"] == ["text"] and b["plan"]["profile"]["stakes"] == 3


@pytest.mark.parametrize("said", [None, "high", True, -1, float("nan"), [2], 1.2])
def test_what_she_did_not_say_clearly_counts_as_the_highest(said: Any) -> None:
    """Nothing is supposed about health, money or children because a number was missing."""
    for name, (_, high) in plans.SCALES.items():
        plan = draft()
        plan["profile"][name] = said
        assert mend(plan)["profile"][name] == (2 if said == 1.2 else high)
        del plan["profile"][name]
        assert mend(plan)["profile"][name] == high
    assert mend({**draft(), "profile": None})["profile"]["sensitivity"] == 2


def test_what_is_missing_altogether_goes_back_to_her() -> None:
    for plan in (None, {}, {**draft(), "parts": []}, {**draft(), "title": None}):
        assert plans.read(mend(plan)).problems


def test_an_outcome_may_be_told_in_words_alone(client: TestClient, written: Written) -> None:
    written(with_facts(facts("night", "outcome"), facts("two", "quality")))
    b = started(client)
    assert "picture" in say(client, b, "night", "they feed every three hours")


def test_an_engine_that_stops_changes_nothing(
    client: TestClient, written: Written, monkeypatch: pytest.MonkeyPatch
) -> None:
    written(draft())
    b = started(client)

    def fails(*_: Any, **__: Any) -> Any:
        raise EngineError("the engine is not there")

    monkeypatch.setattr(reading, "call_model", fails)
    out = events(client.post(f"/buildups/{b['id']}/say", json={"question": "goal", "text": CONCERT}))
    assert out[-1]["type"] == "error"
    assert look(client, b)["current"] == "goal"


# --- questions for facts --------------------------------------------------------------------------------


def test_a_question_for_facts_is_asked_and_nothing_is_made_up(client: TestClient, written: Written) -> None:
    written(with_facts(facts()))
    b = started(client)
    b = put(client, b, "goal", "letter").json()
    b = put(client, b, "read", "you").json()
    assert b["current"] == "sums"
    left = client.post(f"/buildups/{b['id']}/answers/sums/decide").json()  # "you decide": it stays open
    assert answer(left, "sums")["values"] == []
    line = next(c["line"] for c in left["carry"] if c["question"] == "sums")
    assert line == "The figures: not told yet"
    told = say(client, left, "sums", "The deposit was 800 euros")
    assert answer(told, "sums")["source"] == "note"
    assert next(c["line"] for c in told["carry"] if c["question"] == "sums").endswith("800 euros")


def test_a_quick_answer_is_a_fact_too(client: TestClient, written: Written) -> None:
    written(with_facts(facts(options=[{"value": "one", "label": "One month's rent", "adds": ["nothing"]}])))
    b = started(client)
    options = next(q for q in b["plan"]["questions"] if q["id"] == "sums")["options"]
    assert options == [{"value": "one", "label": "One month's rent"}] or "adds" not in options[0]
    b = put(client, b, "sums", "one").json()
    assert b["heard"] == [
        {"what": "The figures", "value": "One month's rent", "question": "sums", "words": "One month's rent"}
    ]


def test_never_three_for_bare_facts_in_a_row() -> None:
    asked = [facts(f"f{i}", "evidence") for i in range(4)]
    result = plans.read(with_facts(*asked, intake="interview"))
    assert result.plan is not None
    kind = "".join("f" if q["kind"] == "words" else "-" for q in result.plan["questions"])
    assert "fff" not in kind and kind.count("f") == 3
    assert result.dropped == ["f3"]  # the fourth is left out, not decided for them
    assert not set(result.decided) & {"f0", "f1", "f2"}


def test_a_talk_that_asks_for_no_figures_is_sent_back_once(
    client: TestClient, written: Written, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.engine.for_daemon", lambda *_, **__: Live())
    seen: list[str] = []
    real = reading.call_model

    def call(*args: Any, **more: Any) -> str:
        seen.append(json.dumps(args[3]))
        if len(seen) == 2:
            written(with_facts(facts("one"), facts("two")))
        return real(*args, **more)

    monkeypatch.setattr(reading, "call_model", call)
    written(draft())
    b = started(client)
    assert len(seen) == 2 and "of kind `words`" in seen[1]
    assert {"one", "two"} <= {q["id"] for q in b["plan"]["questions"]}


def test_what_the_first_sentence_told_stands_there_at_once(client: TestClient, written: Written) -> None:
    written(draft(heard=[{"what": "Deposit", "value": "800 euros"}]))
    b = started(client, "My landlord kept my deposit of 800 euros.")
    assert b["says"] == "I read this as a deposit to recover."
    assert [(h["what"], h["value"], h["question"]) for h in b["heard"]] == [("Deposit", "800 euros", "")]


# --- the place of the page ------------------------------------------------------------------------------


def test_the_place_is_no_project_and_no_need_until_it_is_signed(
    client: TestClient, daemon: Daemon, written: Written
) -> None:
    written(draft())
    b = started(client)
    place = b["page_space"]
    lifecycle.start(daemon, "Three lamps to compare")

    def listed(path: str, key: str) -> set[str]:
        return {s["id"] for s in client.get(path).json()[key]}

    assert place not in listed("/spaces", "spaces") | listed("/needs", "needs")
    assert len(listed("/needs", "needs")) == 1
    daemon.settings.set("params.need_keep_days", "3")
    lifecycle.sweep(daemon, clock.now() + timedelta(days=4000))
    lifecycle.touch(daemon, place)
    lifecycle.sweep(daemon, clock.now() + timedelta(days=4000))
    assert daemon.spaces.is_talk(place)  # no day takes it, nor does a turn in it make it a need
    assert client.post(f"/needs/{place}/keep", json={"life": "static"}).status_code == 404

    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    signed = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()
    assert signed["space"]["id"] == place and signed["space"]["name"] == "Get the deposit back"
    assert place in listed("/spaces", "spaces")
    [row] = daemon.store.query("SELECT life, expires FROM spaces WHERE id = ?", (place,))
    assert (row["life"], row["expires"]) == (None, None)


def test_a_talk_thrown_away_takes_its_place_with_it(
    client: TestClient, daemon: Daemon, written: Written
) -> None:
    written(draft())
    b = started(client)
    assert client.delete(f"/buildups/{b['id']}").status_code == 200
    assert not daemon.spaces.exists(b["page_space"])


def test_a_talk_begun_before_there_was_a_place_is_signed_as_ever(
    client: TestClient, daemon: Daemon, written: Written
) -> None:
    written(draft())
    b = started(client)
    daemon.store.run("UPDATE buildups SET body = json_remove(body, '$.page_space')")
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    signed = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()
    assert signed["space"]["id"] != b.get("page_space")


def test_a_folder_needs_no_place(client: TestClient, daemon: Daemon) -> None:
    b = started(client, "Build me a small app for my allotment")
    place = client.get(f"/buildups/{b['id']}").json()["page_space"]
    made = client.post(f"/buildups/{b['id']}/folder", json={"how": "make"})
    assert made.status_code == 200 and "page_space" not in made.json()
    assert not daemon.spaces.exists(place)


def test_a_growing_project_works_on_its_own_page(client: TestClient, written: Written) -> None:
    written(draft())
    b = started(client)
    b = client.post(f"/buildups/{b['id']}/decide-rest").json()
    space = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()["space"]["id"]
    grown = client.post("/buildups", json={"sentence": "Now the garage", "grows": space}).json()
    assert grown["page_space"] == space


# --- behind the talk ------------------------------------------------------------------------------------


class Trade(Live):
    """Answers the reading of the trade, and everything else as the scripted engine."""

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        if messages[0]["content"] == trade.told():
            yield TextDelta(json.dumps({"missing": MISSING}))
            yield Usage(100, 20, 0.02)
        else:
            yield from super().complete(messages, tools)


@pytest.fixture
def real(monkeypatch: pytest.MonkeyPatch, written: Written) -> list[str]:
    """A real engine by its answers, with what the page stands on taken from the kept project; every talk
    the reader was told."""
    talks: list[str] = []
    monkeypatch.setattr("athena.engine.for_daemon", lambda *_, **__: Trade())

    def stood(_call: Any, talk: str, _day: str, _missing: Any) -> stand.Stood:
        talks.append(talk)
        case = kept.case()
        return stand.Stood(case["own"], case["promise"])

    monkeypatch.setattr(stand, "stand", stood)
    written(with_facts(facts("one"), facts("two", "quality")))
    return talks


def to_the_end(client: TestClient, b: BuildUp) -> BuildUp:
    while "current" in b:
        q = next(q for q in b["plan"]["questions"] if q["id"] == b["current"])
        if q["kind"] == "words":
            b = say(client, b, q["id"], "It is 800 euros")
        else:
            b = put(client, b, q["id"], *q["suggest"]).json()
    return look(client, b)


def test_the_trade_asks_one_more_and_the_paper_says_the_rest(
    client: TestClient, daemon: Daemon, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(behind, "TALK_MAX", 6)  # this talk has five questions of its own
    b = to_the_end(client, started(client))
    asked = [q["ask"] for q in b["plan"]["questions"]]
    assert asked[-1] == "What did the court ask you to pay?" and len(real) == 1
    assert "What did the court ask you to pay?" in real[0] and "800 euros" in real[0]
    paper = b["signature"]
    assert paper["usual"] == ["Interest on a deposit: 4 % a year (rented flats, Czechia)"]
    assert paper["uncounted"] == ["The landlord's answer. It may be settled without a claim"]
    own = kept.case()["own"]
    assert paper["keeps"] == [k["plural"] for k in own["kinds"]]
    counted = [f["says"] for f in own["figures"] if "none" not in f["rule"]]
    assert paper["counts"] == counted and len(counted) > 5
    assert "page_cost_usd" not in paper  # nothing draws a page yet, so nothing is said of what it takes

    signed = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()
    stands = kinds.of(daemon, signed["space"]["id"])
    assert stands["figures"] and all("signed" in f for f in stands["figures"])
    # nothing that counts is signed without having stood on the paper
    assert {f["says"] for f in stands["figures"] if "none" not in f["rule"]} == set(paper["counts"])


def test_who_must_not_know_stands_on_the_paper_and_is_signed_with_it(
    client: TestClient, daemon: Daemon, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    secret = [{"who": "Grandma", "what": "the book", "until": "2027-05-08"}]
    promise: Any = {**kept.case()["promise"], "kept_from": secret}
    monkeypatch.setattr(stand, "stand", lambda *_: stand.Stood(kept.case()["own"], promise))
    b = to_the_end(client, started(client))
    assert b["signature"]["kept_from"] == secret
    client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]})
    signed = session.store(daemon).get(b["id"])["plan"]["promise"]
    # nothing that is kept from somebody is signed without having stood on the paper
    assert signed["kept_from"] == b["signature"]["kept_from"]


def test_who_goes_away_is_told_once_and_home_shows_it(
    client: TestClient, daemon: Daemon, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    works: list[Callable[[], None]] = []
    heard: list[dict[str, Any]] = []
    monkeypatch.setattr(behind, "RUNNER", works.append)
    monkeypatch.setattr(daemon.events, "publish", lambda e: heard.append(dict(e)))
    b = to_the_end(client, started(client))
    papers = lambda: [w for w in client.get("/home").json()["waits"] if w["kind"] == "paper"]  # noqa: E731
    assert b["drafting"] and not papers()
    while works:
        works.pop(0)()
    b = to_the_end(client, look(client, b))
    while works:
        assert not papers()
        works.pop(0)()
    (paper,) = papers()
    assert paper["ref"] == b["id"] and paper["title"] == b["plan"]["title"] and paper["space_id"] == ""
    told = [e for e in heard if e["type"] == "buildup_changed" and e.get("waits")]
    assert told == [{"type": "buildup_changed", "buildup_id": b["id"], "waits": True}]
    b = look(client, b)
    assert client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).status_code == 200
    assert not papers()


def test_a_talk_that_is_long_already_is_not_made_longer(client: TestClient, real: list[str]) -> None:
    b = to_the_end(client, started(client))
    assert not [q for q in b["plan"]["questions"] if q["id"].startswith("trade")]
    assert any(line.startswith("Court fee") for line in b["signature"]["uncounted"])


PARAGRAPHS = """Anna has paid.

I think Ben paid too, but I am not sure.

Carl comes as well.
Athena asked: has everybody paid?
Answer: yes, all of them (they left it to Athena)"""


class Page(Trade):
    """Writes down everybody as somebody who has paid, whatever was said; the reader finds what is there."""

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        head, asked = messages[0]["content"], messages[1]["content"]
        if not head.startswith(("# What goes", "# Is that")):
            yield from super().complete(messages, tools)
            return
        if head.startswith("# Is that"):
            vouched = [{"record": "person:anna", "field": "paid", "words": "Anna has paid."}]
            yield TextDelta(json.dumps({"claims": [], "relied": vouched}))
        else:
            at = next(x[1 : x.index("]")] for x in asked.splitlines() if "Anna has paid" in x)
            people = [
                {"kind": "person", "key": n.lower(), "fields": {"name": n, "paid": True}, "from": at}
                for n in ("Anna", "Ben", "Carl")
            ]
            yield TextDelta(json.dumps({"values": {}, "records": people}))
        yield Usage(100, 20, 0.02)


def test_an_answer_of_paragraphs_stays_theirs_and_whole(
    client: TestClient, daemon: Daemon, real: list[str]
) -> None:
    b = started(client)
    while b["current"] != "one":
        b = look(client, b)
        q = next(q for q in b["plan"]["questions"] if q["id"] == b["current"])
        b = (
            put(client, b, q["id"], *q["suggest"]).json()
            if q["kind"] != "words"
            else say(client, b, q["id"], "It is 800 euros")
        )
    say(client, b, "one", PARAGRAPHS)
    now = session.store(daemon).get(b["id"])
    for a in now["answers"]:
        if a["question"] == "one":
            a["note"] = PARAGRAPHS  # however it was kept
    told = behind.talk(now)
    (line,) = [x for x in talks.lines(told) if "Anna has paid" in x.text]
    assert line.theirs and line.words == " ".join(PARAGRAPHS.split())
    assert line.asked == facts()["ask"]
    assert not [x for x in talks.lines(told) if x.text.startswith("Athena asked: has everybody")]


def test_what_others_rely_on_is_quoted_or_asked_and_never_lost(
    client: TestClient, daemon: Daemon, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    works: list[Callable[[], None]] = []
    monkeypatch.setattr("athena.engine.for_daemon", lambda *_, **__: Page())
    monkeypatch.setattr("athena.pages.store.open_change", line_of)
    monkeypatch.setattr("athena.fill.run.RUNNER", works.append)
    monkeypatch.setattr(stand, "stand", lambda *_: stand.Stood(workshop(), kept.case()["promise"]))
    b = started(client)
    while b.get("current"):
        q = next(q for q in b["plan"]["questions"] if q["id"] == b["current"])
        if q["kind"] != "words":
            b = put(client, b, q["id"], *q["suggest"]).json()
        else:
            b = say(client, b, q["id"], PARAGRAPHS if q["id"] == "one" else "I do not know")
    b = look(client, b)
    page = b["page_space"]
    before = {r["key"]: r["fields"] for r in kinds.records(daemon, page)}
    assert set(before) == {"anna", "ben", "carl"} and not any(f.get("paid") for f in before.values())
    signed = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).json()["space"]["id"]
    while works:
        works.pop()()
    people = {r["key"]: r["fields"] for r in kinds.records(daemon, signed)}
    assert people["anna"]["paid"] is True
    assert not people["ben"].get("paid") and not people["carl"].get("paid")
    now = client.get(f"/spaces/{signed}/fill").json()
    assert now["state"] == "done"
    assert {s["record"] for s in now["sure"] if s["field"] == "paid"} == {"person:ben", "person:carl"}
    assert any("Anna has paid" in x["words"] for x in now["said"])


def test_a_page_that_could_not_be_filled_yet_still_says_how_it_counts(
    client: TestClient, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    def fails(*_: Any) -> Any:
        raise EngineError("no answer")

    monkeypatch.setattr("athena.fill.run.rows", fails)
    assert to_the_end(client, started(client))["signature"]["keeps"]


def test_a_changed_answer_is_written_down_again(client: TestClient, real: list[str]) -> None:
    b = to_the_end(client, started(client))
    put(client, b, "goal", "claim")
    b = to_the_end(client, look(client, b))
    assert len(real) == 2 and "signature" in b


def test_enough_is_enough(client: TestClient, real: list[str]) -> None:
    b = started(client)
    client.post(f"/buildups/{b['id']}/decide-rest")
    b = look(client, b)
    assert "current" not in b and "signature" in b
    assert not [q for q in b["plan"]["questions"] if q["id"].startswith("trade")]
    assert any(line.startswith("Court fee") for line in b["signature"]["uncounted"])


@pytest.mark.parametrize("said", [{"sensitivity": 2}, {"sensitivity": "very"}, {}])
def test_nothing_is_supposed_about_health(
    client: TestClient, written: Written, real: list[str], said: dict[str, Any]
) -> None:
    """Nor where she did not say, or not clearly, how sensitive it is."""
    profile = {k: v for k, v in draft()["profile"].items() if k != "sensitivity"} | said
    written(with_facts(facts("one"), facts("two", "quality"), profile=profile))
    b = to_the_end(client, started(client))
    assert "usual" not in b["signature"]
    assert any(line.startswith("Interest") for line in b["signature"]["uncounted"])


def test_figures_are_worked_out_with_what_they_told(
    client: TestClient, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    own: Any = {
        "rev": 0,
        "language": "en",
        "kinds": [
            {
                "key": "piece",
                "name": "piece",
                "plural": "pieces",
                "title": "who",
                "fields": [
                    {"key": "who", "label": "for", "type": "words"},
                    {"key": "n", "label": "how many", "type": "number"},
                ],
            }
        ],
        "values": [],
        "figures": [
            {"key": "all", "label": "Pieces", "says": "All pieces", "rule": {"sum": "piece", "of": ["n"]}}
        ],
        "lists": [],
        "readings": [{"word": "glazed", "read": "through the glaze firing", "changes": ["all"]}],
    }
    promise = kept.case()["promise"]
    monkeypatch.setattr(stand, "stand", lambda *_: stand.Stood(own, promise))
    rows: list[PageRow] = [
        {"kind": "piece", "key": k, "fields": {"who": k, "n": n}}
        for k, n in (("cafe", 18), ("a", 12), ("b", 15))
    ]
    monkeypatch.setattr("athena.fill.run.rows", lambda *_: Filled(rows, []))
    b = to_the_end(client, started(client))
    assert b["signature"]["worked"] == ["Pieces: 45 = 18 + 12 + 15"]
    assert b["signature"]["readings"] == ["glazed: through the glaze firing"]


def test_the_paper_waits_and_goes_without_what_fails(
    client: TestClient, daemon: Daemon, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    waiting: list[Callable[[], None]] = []
    monkeypatch.setattr(behind, "RUNNER", waiting.append)

    def fails(*_: Any) -> Any:
        raise EngineError("the engine is not there")

    b = started(client)
    client.post(f"/buildups/{b['id']}/decide-rest")
    b = look(client, b)
    assert b["drafting"] is True and "signature" not in b and len(waiting) == 1  # one of them, not two
    early = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]})
    assert early.status_code == 400
    monkeypatch.setattr(stand, "stand", fails)
    behind._running.clear()  # the app was closed in the middle of it: whoever looks starts it again
    look(client, b)
    assert len(waiting) == 2
    while waiting:
        waiting.pop()()
    b = look(client, b)
    assert "drafting" not in b and "keeps" not in b["signature"]
    assert client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).status_code == 200


def test_a_question_that_cannot_be_asked_is_said_as_open() -> None:
    raw = [
        {"what": "A", "changes": "B", "then": "ask"},
        {"what": "A", "changes": "B", "then": "guess"},
        {},
        1,
    ]
    assert [trade._one(x) for x in raw] == [{"what": "A", "changes": "B", "then": "say"}] * 2 + [None] * 2


def test_what_breaks_behind_the_talk_never_holds_the_paper(
    client: TestClient, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    def breaks(*_: Any) -> Any:
        raise KeyError("nobody thought of this")

    monkeypatch.setattr(trade, "missing", breaks)
    monkeypatch.setattr(stand, "stand", breaks)
    b = to_the_end(client, started(client))
    assert "drafting" not in b and "keeps" not in b["signature"]


def test_what_they_told_is_in_the_brief_whole_and_never_half() -> None:
    plan = plans.read(with_facts(facts())).plan
    assert plan is not None
    told = [{"what": "Price", "value": "32 euros"}, {"what": "Concert", "value": "5 February " + "x" * 2000}]
    brief = brief_of(plan, told)
    assert brief.endswith("Told in the first talk:\n- Price: 32 euros")
    assert brief.startswith(brief_of(plan))


class _Told:
    """A call that answers one text."""

    def __init__(self, said: dict[str, Any]) -> None:
        self.engine = Live()
        self.said = said

    def ask(self, *_: Any) -> Any:
        return type("Said", (), {"text": json.dumps(self.said)})()


def test_what_somebody_forgot_to_say_takes_the_place_of_a_question_and_adds_none(
    client: TestClient, real: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """A notary's hour lay on the table, and nobody asked for it."""
    ask = "Which appointments are fixed already, and what do you have to bring?"
    forgot = {"about": "appointment", "what": "Fixed appointments", "changes": "A day", "ask": ask}
    read = cast(Any, _Told({"forgot": forgot, "missing": MISSING}))
    found = trade.missing(read, "talk", "2026-12-14")
    assert [m["what"] for m in found] == ["Fixed appointments", *(m["what"] for m in MISSING)]
    for wrong in ({**forgot, "about": "hobby"}, {**forgot, "ask": ""}, "a notary", None):
        said = cast(Any, _Told({"forgot": wrong, "missing": MISSING}))
        assert trade.missing(said, "talk", "2026-12-14") == MISSING

    monkeypatch.setattr(behind, "TALK_MAX", 6)  # room for one
    monkeypatch.setattr(trade, "missing", lambda *_: found)
    b = to_the_end(client, started(client))
    more = [q["ask"] for q in b["plan"]["questions"] if q["id"].startswith("trade")]
    assert more == [ask]
    # the question that had to give way is not lost: the paper says that it is not counted
    assert "Court fee. The sum you ask for is too low" in b["signature"]["uncounted"]
