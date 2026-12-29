"""Which days of a page call the person (ADR 0188), over invented projects. The 105 kept ones stand in
`test_own_calls_cases.py`."""

from __future__ import annotations

from typing import Any

from athena.own.calls import answers, calls, drafted

DAY = "2027-01-11"
NEXT = "2027-01-12"


def field(key: str, type_: str = "words", **more: Any) -> dict[str, Any]:
    return {"key": key, "label": key, "type": type_, **more}


def kind(key: str, *fields: dict[str, Any], **more: Any) -> dict[str, Any]:
    return {
        "key": key,
        "name": key,
        "plural": key,
        "title": "name",
        "fields": [field("name"), *fields],
        **more,
    }


def own(*kinds: dict[str, Any], lists: tuple[dict[str, Any], ...] = ()) -> dict[str, Any]:
    named = [{"label": x["key"], **x} for x in lists]
    return {"rev": 1, "language": "en", "kinds": list(kinds), "values": [], "figures": [], "lists": named}


def rec(ref: str, written: str = "2027-01-02", **fields: Any) -> dict[str, Any]:
    kind_, _, key = ref.partition(":")
    return {"kind": kind_, "key": key, "name": key, "source": {"from": "person", "day": written}, **fields}


def told(set_: dict[str, Any], *records: dict[str, Any], day: str = DAY, me: Any = ("me",)) -> dict[str, str]:
    return {c.of: c.how for c in calls(set_, records, day, me)}


TASK = kind("task", field("due", "day"), field("done", "yes_no"))
TODO = {"key": "todo", "kind": "task", "where": [{"field": "done", "is_not": True}], "order": [{"by": "due"}]}
TASKS = own(TASK, lists=(TODO,))


def test_an_open_thing_calls_the_day_before_on_its_day_and_behind_it() -> None:
    one = rec("task:a", due=DAY)
    assert told(TASKS, one, day="2027-01-09") == {}
    assert told(TASKS, one, day="2027-01-10") == {"task:a": "tomorrow"}
    assert told(TASKS, one) == {"task:a": "today"}
    assert told(TASKS, one, day="2027-02-01") == {"task:a": "late"}
    assert told(TASKS, {**one, "done": True}) == {}
    assert told(TASKS, {**one, "done": True}, day="2027-02-01") == {}


def test_what_lay_before_the_page_is_neither_late_nor_missed() -> None:
    def since(record: dict[str, Any], day: str, began: str) -> list[tuple[str, str]]:
        return [(c.how, c.day) for c in calls(set_, [record], day, (), began)]

    set_ = TASKS
    task = rec("task:a", due="2027-01-10")
    assert since(task, "2027-01-13", "2027-01-10") == [("late", "2027-01-10")]
    assert since(task, "2027-01-13", "2027-01-11") == []
    set_ = own(kind("plant", field("often", "rhythm", last="last_done"), field("last_done", "day")))
    fern = rec("plant:fern", often="every 7 days", last_done="2026-12-01")
    # its turns were on the 5th and the 12th of January; the page began between them
    assert since(fern, "2027-01-11", "2027-01-08") == []
    assert since(fern, "2027-01-12", "2027-01-08") == [("today", "2027-01-12")]
    assert since(fern, "2027-01-13", "2027-01-08") == [("late", "2027-01-12")]


def test_what_was_written_down_after_its_day_is_a_note() -> None:
    bikes = own(kind("bike", field("bought_on", "day")))
    assert told(bikes, rec("bike:a", written=DAY, bought_on=DAY)) == {}
    assert told(bikes, rec("bike:a", written=DAY, bought_on="2020-05-01")) == {}
    # what lay behind before the page began was never missed
    assert told(TASKS, rec("task:a", written=DAY, due="2027-01-03")) == {}


def test_a_day_that_was_moved_counts_from_when_it_was_moved() -> None:
    was = [{"day": "2027-01-02", "fields": {"name": "a", "due": "2027-01-05"}}]
    assert told(TASKS, {**rec("task:a", written="2027-01-06", due=DAY), "was": was}) == {"task:a": "today"}


def test_a_day_she_only_drafted_calls_as_hers_and_is_never_late() -> None:
    def hers(set_: dict[str, Any], record: dict[str, Any], *fields: str) -> list[list[tuple[str, bool]]]:
        drafts = {f"{record['kind']}:{record['key']}": fields}
        days = ("2027-01-10", DAY, NEXT, "2027-01-18", "2027-01-19")
        return [[(c.how, c.hers) for c in calls(set_, [record], d, ("me",), "", drafts)] for d in days]

    set_, one = TASKS, rec("task:a", due=DAY)
    assert hers(set_, one, "due") == [[("tomorrow", True)], [("today", True)], [], [], []]
    assert hers(set_, one, "name")[2] == [("late", False)]  # the day itself is the person's
    trips = own(
        kind("trip", field("on", "day"), field("came", "yes_no"), passed={"day": "on", "field": "came"})
    )
    assert hers(trips, rec("trip:a", on=DAY), "on")[2:] == [[], [], []]
    # a turn nobody took is over, and the next one stands on its own day
    often = field("often", "rhythm", last="last_done")
    walks = own(kind("walk", often, field("last_done", "day")))
    walk = rec("walk:a", often="every 7 days", last_done="2027-01-04")
    today, tomorrow = [("today", True)], [("tomorrow", True)]
    assert hers(walks, walk, "often") == [tomorrow, today, [], today, []]
    assert hers(walks, walk)[2] == [("late", False)]


def test_a_name_she_guessed_takes_no_day_from_the_person() -> None:
    who = field("who", "choice", choices=["Me", "Ines"])
    visits = own(kind("visit", field("day", "day"), who))
    mine, other = rec("visit:mine", day=DAY, who="Me"), rec("visit:a", day=DAY, who="Ines")

    def found(*fields: str) -> list[str]:
        return [c.of for c in calls(visits, [mine, other], DAY, ("me",), "", {"visit:a": fields})]

    assert found() == ["visit:mine"]
    assert found("who") == ["visit:mine", "visit:a"]
    assert found("who", "day") == ["visit:mine"]  # a plan of hers for somebody else


def test_what_she_drafted_is_theirs_once_they_did_something_in_its_row() -> None:
    def row(origin: str, was: dict[str, Any], **now: Any) -> dict[str, frozenset[str]]:
        fields = {"name": "a", "due": DAY, **now}
        said: Any = {"origin": origin, "day": DAY}
        one: Any = {
            "kind": "task",
            "key": "a",
            "fields": fields,
            "guessed": ["due"],
            "source": {"origin": "model", "day": DAY},
            "sources": {"done": said, "name": said},
            "changed": DAY,
            "turn": 2,
            "was": [{"day": DAY, "turn": 1, "fields": was}],
        }
        return drafted([one])

    still = {"task:a": frozenset({"due"})}
    before = {"name": "a", "due": DAY}
    assert row("person", before, done=True) == {}
    assert row("model", before, done=True) == still
    # they named it, and the day she drafted came after that
    assert row("person", {"name": "a"}) == still
    # she moved the day after they had ticked it
    assert row("person", {"name": "a", "due": NEXT}, done=True) == still


def test_only_a_day_somebody_signed_a_rule_about_calls_where_there_is_one() -> None:
    exam = kind("exam", field("told_on", "day"), field("on", "day"), field("withdraw_by", "day"))
    soon = {"key": "soon", "kind": "exam", "where": [{"field": "on", "after": "today"}]}
    set_ = own(exam, lists=(soon,))
    assert told(set_, rec("exam:a", told_on=DAY, on="2027-02-01")) == {}
    assert told(set_, rec("exam:a", on=DAY)) == {"exam:a": "today"}
    assert told(set_, rec("exam:a", withdraw_by=DAY, on="2027-02-01")) == {"exam:a": "today"}


def test_what_another_one_does_is_theirs() -> None:
    who = field("who", "choice", choices=["Me", "Ines", "both"])
    visits = own(kind("visit", field("day", "day"), who))
    found = told(
        visits,
        rec("visit:mine", day=DAY, who="Me"),
        rec("visit:hers", day=DAY, who="Ines"),
        rec("visit:ours", day=DAY, who="both"),
        rec("visit:open", day=DAY),
    )
    assert set(found) == {"visit:mine", "visit:ours", "visit:open"}
    # nobody on the page is the person: it does not say whose it is
    assert told(visits, rec("visit:hers", day=DAY, who="Ines"), me=("Tereza",)) == {"visit:hers": "today"}


def test_what_comes_again_calls_where_it_can_be_noted_as_done() -> None:
    often = field("often", "rhythm", last="last_done", next="moved_to")
    set_ = own(kind("walk", often, field("last_done", "day"), field("moved_to", "day")))
    monday = rec("walk:a", often="mon", last_done="2027-01-04")
    assert told(set_, monday) == {"walk:a": "today"}
    assert told(set_, monday, day="2027-01-13") == {}  # the next Monday takes its place
    assert told(set_, monday, day="2027-01-18") == {"walk:a": "today"}
    weekly = rec("walk:b", often="every 7 days", last_done="2027-01-04")
    assert told(set_, weekly, day="2027-01-13") == {"walk:b": "late"}
    assert told(set_, {**monday, "last_done": DAY}) == {}
    # nobody said which day it counts from: it calls by itself once it was noted
    shopping = rec("walk:c", often="every 7 days")
    assert [told(set_, shopping, day=f"2027-01-{d:02}") for d in range(2, 31)] == [{}] * 29
    assert told(set_, {**shopping, "last_done": "2027-01-04"}) == {"walk:c": "today"}
    classes = own(kind("class", field("often", "rhythm")))
    assert told(classes, rec("class:a", often="mon")) == {}


def test_a_passed_day_asks_once() -> None:
    came = field("came", "choice", choices=["went", "did not go"])
    set_ = own(
        kind("trip", field("on", "day"), came, passed={"day": "on", "asks": "{title}?", "field": "came"})
    )
    one = rec("trip:a", on="2027-01-10")
    assert told(set_, one) == {"trip:a": "asks"}
    assert told(set_, {**one, "came": "went"}) == {}


def test_a_run_up_is_told_when_it_begins() -> None:
    ending = {
        "key": "ending",
        "kind": "order",
        "where": [{"any": [{"field": "ends", "before": "today"}, {"field": "ends", "within_days": 14}]}],
    }
    set_ = own(kind("order", field("ends", "day")), lists=(ending,))
    one = rec("order:a", written="2026-12-01", ends="2027-01-24")
    assert told(set_, one, day="2027-01-10") == {}
    assert told(set_, one, day=DAY) == {"order:a": "near"}
    assert told(set_, one, day="2027-01-20") == {}
    assert told(set_, one, day="2027-01-30") == {"order:a": "late"}


def _answers(set_: dict[str, Any], record: dict[str, Any], day: str = DAY) -> list[Any]:
    [call] = calls(set_, [record], day, ("me",))
    return answers(set_, record, call, day, NEXT)


def test_one_press_answers_only_what_needs_no_guess() -> None:
    assert _answers(TASKS, rec("task:a", due=DAY)) == [("done", "done", True)]
    assert _answers(TASKS, rec("task:a", due=NEXT)) == []  # not before its day
    often = field("often", "rhythm", last="last_done", next="moved_to")
    walks = own(kind("walk", often, field("last_done", "day"), field("moved_to", "day")))
    walk = rec("walk:a", often="mon", last_done="2027-01-04")
    assert _answers(walks, walk) == [("done", "last_done", DAY), ("later", "moved_to", NEXT)]
    state = field("state", "choice", choices=["ahead", "passed", "failed"])
    ahead = {
        "key": "ahead",
        "kind": "exam",
        "where": [{"field": "state", "is": "ahead"}],
        "order": [{"by": "on"}],
    }
    assert _answers(own(kind("exam", field("on", "day"), state), lists=(ahead,)), rec("exam:a", on=DAY)) == []


def test_a_field_that_keeps_somebody_safe_is_never_answered() -> None:
    given = kind("dose", field("due", "day"), field("given", "yes_no", careful=True))
    open_ = {"key": "open", "kind": "dose", "where": [{"field": "given", "is_not": True}]}
    set_ = own(given, lists=(open_,))
    assert told(set_, rec("dose:a", due=DAY)) == {"dose:a": "today"}
    assert _answers(set_, rec("dose:a", due=DAY)) == []


def test_the_same_day_noted_in_several_kinds_belongs_to_something_else() -> None:
    set_ = own(kind("ride", field("for_op", "day")), kind("question", field("for_op", "day")))
    assert told(set_, rec("ride:a", for_op=DAY), rec("question:a", for_op=DAY)) == {}


def test_a_habit_is_not_told_the_evening_before_and_the_rare_thing_stands_first() -> None:
    often = field("often", "rhythm", last="last_done")
    walk = kind("walk", often, field("last_done", "day"))
    exam = kind("exam", field("on", "day"))
    set_ = own(walk, TASK, exam, lists=(TODO,))
    habit = rec("walk:a", often="mon, wed, fri", last_done="2027-01-08")
    weekly = rec("walk:b", often="mon", last_done="2027-01-04")
    assert told(set_, habit, weekly, day="2027-01-10") == {"walk:b": "tomorrow"}
    some = [habit, rec("task:a", due=DAY), rec("task:b", due=DAY), rec("exam:a", on=DAY)]
    assert list(told(set_, *some)) == ["exam:a", "task:a", "task:b", "walk:a"]
    # what she only had in mind stands behind all of it
    drafts = {"exam:a": ["on"]}
    assert [c.of for c in calls(set_, some, DAY, ("me",), "", drafts)][-1] == "exam:a"


def test_a_habit_she_drafted_is_quiet_after_three_turns_nobody_touched() -> None:
    walks = own(kind("walk", field("often", "rhythm", last="done"), field("done", "day")))
    one = rec("walk:a", written="2027-01-04", often="mon")  # a Monday

    def said(record: dict[str, Any], *fields: str, began: str = "") -> list[str]:
        """The Mondays of six weeks on which it calls, in January and February."""
        drafts = {"walk:a": fields}
        days = ("2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01", "2027-02-08", "2027-02-15")
        found = {d: calls(walks, [record], d, ("me",), began, drafts) for d in days}
        return [d[5:] for d, cs in found.items() if any(c.how == "today" for c in cs)]

    assert said(one, "often") == ["01-11", "01-18", "01-25"]
    assert len(said(one)) == 6  # theirs goes on
    assert said({**one, "often": "every day"}, "often") == []
    # it counts from the day there was a page to see it on
    assert said(one, "often", began="2027-01-20")[-1] == "02-08"
    fortnight = {**one, "often": "every 2 weeks", "done": "2027-01-04"}
    assert said(fortnight, "often") == ["01-18", "02-01", "02-15"]


def test_the_set_says_which_yes_means_done() -> None:
    fields = (field("due", "day"), field("spare", "yes_no"), field("paid", "yes_no"), field("on", "day"))
    one = rec("task:a", due=DAY, spare=True, source={"from": "person", "day": "2027-01-02"})
    silent = own(kind("task", *fields))
    paid = own(kind("task", *fields, done="paid"))
    noted = own(kind("task", *fields, done="on"))
    was = [{"day": "2027-01-02", "turn": 1, "fields": {"due": DAY}}]
    today = {**one, "source": {"from": "person", "day": DAY}, "was": was}
    assert told(silent, today) == {}  # any yes of today may be its answer
    assert told(paid, today) == {"task:a": "today"}  # that it is a spare one says nothing of the bill
    assert told(paid, {**one, "paid": True}) == told(noted, {**one, "on": DAY}) == {}
    # what is not done stays open behind its day, without a list that says so
    assert told(silent, one, day="2027-01-20") == {}
    assert told(paid, one, day="2027-01-20") == {"task:a": "late"}
    assert told(noted, {**one, "on": "2027-01-15"}, day="2027-01-20") == {}
    assert _answers(silent, one) == []
    assert _answers(paid, one) == [("done", "paid", True)]
    assert _answers(noted, one) == [("done", "on", DAY)]
    # what comes again is not over with one day: its rhythm says when it was done
    often = field("often", "rhythm", last="on")
    walk = own(kind("walk", often, field("on", "day"), done="on"))
    assert told(walk, rec("walk:dog", often="mon", on="2027-01-04")) == {"walk:dog": "today"}


def test_what_is_counted_from_a_day_calls_though_nobody_can_note_it() -> None:
    often = field("often", "rhythm", begins="first")
    bins = own(kind("bin", often, field("first", "day")))
    paper = rec("bin:paper", often="every 4 weeks", first="2027-01-12")
    assert told(bins, paper) == {"bin:paper": "tomorrow"}
    assert told(bins, paper, day=NEXT) == {"bin:paper": "today"}
    assert told(bins, paper, day="2027-01-13") == {}  # it was collected, or not: nobody is told off
    assert told(bins, paper, day="2027-02-09") == {"bin:paper": "today"}
    assert told(bins, rec("bin:rest", often="tue", first="2027-01-12"), day=NEXT) == {}  # a timetable
    assert told(bins, rec("bin:glass", often="every 6 weeks"), day=NEXT) == {}  # no day, no guess
